import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import { Server as IOServer } from "socket.io";
import { randomUUID, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma, withWorkspace } from "@bindaz/db";
import { generateReply } from "@bindaz/ai";
import {
  instagramAdapter, messengerAdapter, whatsappAdapter, telegramAdapterFor,
  metaVerifyChallenge, verifyMetaSignature, type ChannelAdapter, type InboundMessage,
} from "@bindaz/channels";
import { handleInbound, type EngineDeps, type RoutedChannel } from "./engine.js";
import { prismaStore } from "./prisma-store.js";
import { createInboundQueue } from "./queue.js";
import { webchatAdapter, visitorRoom, workspaceRoom } from "./webchat.js";
import { bearer, signSession, verifySession, type Session } from "./auth.js";
import { decryptToken, encryptToken } from "./crypto.js";

declare module "fastify" {
  interface FastifyRequest {
    rawBody?: Buffer;
    session?: Session;
  }
}

const CHUNK_CHARS = 2000;

export async function buildServer(): Promise<{ app: FastifyInstance; io: IOServer; close: () => Promise<void> }> {
  const app = Fastify({ logger: true, bodyLimit: 2 * 1024 * 1024 });
  await app.register(cors, { origin: true });

  // Keep the raw body: Meta signs the exact bytes it sent.
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (req, body, done) => {
    req.rawBody = body as Buffer;
    try {
      done(null, body.length ? JSON.parse(body.toString("utf8")) : {});
    } catch (e) {
      done(e as Error, undefined);
    }
  });

  const io = new IOServer(app.server, { cors: { origin: true } });

  const adapterFor = (ch: RoutedChannel): ChannelAdapter => {
    switch (ch.type) {
      case "MESSENGER": return messengerAdapter;
      case "INSTAGRAM": return instagramAdapter;
      case "WHATSAPP": return whatsappAdapter;
      case "TELEGRAM": return telegramAdapterFor(ch.externalId);
      case "WEBCHAT": return webchatAdapter(io, ch.externalId);
    }
  };

  const deps: EngineDeps = {
    store: prismaStore,
    adapterFor,
    generateReply,
    notify: (ws, event, payload) => io.to(workspaceRoom(ws)).emit(event, payload),
    log: (m, x) => app.log.warn({ x }, m),
  };
  const queue = createInboundQueue((msg) => handleInbound(deps, msg), (e) => app.log.error(e));

  // ---------- Realtime ----------
  io.on("connection", async (socket) => {
    const a = socket.handshake.auth as Record<string, string | undefined>;
    if (a.token) {
      const s = await verifySession(a.token);
      if (!s) return socket.disconnect(true);
      socket.join(workspaceRoom(s.workspaceId));
    } else if (a.channelKey && a.visitorId) {
      socket.join(visitorRoom(a.channelKey, a.visitorId));
    } else {
      socket.disconnect(true);
    }
  });

  // ---------- Health ----------
  app.get("/health", async () => ({ ok: true }));

  // ---------- Meta webhooks (Messenger, Instagram, WhatsApp) ----------
  app.get("/webhooks/meta", async (req, reply) => {
    const challenge = metaVerifyChallenge(req.query as Record<string, string>, process.env.META_WEBHOOK_VERIFY_TOKEN ?? "");
    return challenge === null ? reply.code(403).send() : reply.type("text/plain").send(challenge);
  });

  app.post("/webhooks/meta", async (req, reply) => {
    const ok = verifyMetaSignature(req.rawBody ?? "", req.headers["x-hub-signature-256"] as string | undefined, process.env.META_APP_SECRET ?? "");
    if (!ok) return reply.code(401).send();
    const msgs = [messengerAdapter, instagramAdapter, whatsappAdapter].flatMap((a) => a.parseWebhook(req.body));
    msgs.forEach(queue.add);
    return reply.code(200).send("EVENT_RECEIVED");
  });

  // ---------- Telegram ----------
  app.post<{ Params: { botId: string } }>("/webhooks/telegram/:botId", async (req, reply) => {
    if (req.headers["x-telegram-bot-api-secret-token"] !== process.env.TELEGRAM_WEBHOOK_SECRET) return reply.code(401).send();
    telegramAdapterFor(req.params.botId).parseWebhook(req.body).forEach(queue.add);
    return { ok: true };
  });

  // ---------- Website widget ----------
  const widgetJs = readFileSync(new URL("../public/widget.js", import.meta.url), "utf8");
  app.get("/widget.js", async (_req, reply) => reply.type("application/javascript").header("Cache-Control", "public, max-age=300").send(widgetJs));

  const widgetMsg = z.object({ visitorId: z.string().min(8).max(64), text: z.string().min(1).max(4000), name: z.string().max(100).optional() });
  app.post<{ Params: { channelKey: string } }>("/widget/:channelKey/messages", async (req, reply) => {
    const body = widgetMsg.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid message" });
    const msg: InboundMessage = {
      channelType: "WEBCHAT",
      recipientExternalId: req.params.channelKey,
      senderExternalId: body.data.visitorId,
      senderName: body.data.name,
      externalMessageId: randomUUID(),
      text: body.data.text,
      attachments: [],
      timestamp: new Date(),
    };
    queue.add(msg);
    return { ok: true };
  });

  // ---------- Auth ----------
  app.post("/auth/login", async (req, reply) => {
    const body = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    const user = await prisma.user.findUnique({ where: { email: body.data.email.toLowerCase() }, include: { memberships: true } });
    if (!user || !(await bcrypt.compare(body.data.password, user.passwordHash))) return reply.code(401).send({ error: "wrong email or password" });
    const m = user.memberships[0];
    if (!m) return reply.code(403).send({ error: "no workspace" });
    return { token: await signSession({ userId: user.id, workspaceId: m.workspaceId, role: m.role }), workspaceId: m.workspaceId };
  });

  // Everything below needs a signed-in agent.
  const auth = async (req: FastifyRequest, reply: FastifyReply) => {
    const s = await verifySession(bearer(req));
    if (!s) return reply.code(401).send({ error: "sign in" });
    req.session = s;
  };
  const admin = async (req: FastifyRequest, reply: FastifyReply) => {
    await auth(req, reply);
    if (req.session && !["OWNER", "ADMIN"].includes(req.session.role)) return reply.code(403).send({ error: "admins only" });
  };

  // ---------- Inbox ----------
  app.get<{ Querystring: { status?: string } }>("/inbox/conversations", { preHandler: auth }, async (req) => {
    const ws = req.session!.workspaceId;
    const status = ["BOT", "HUMAN", "CLOSED"].includes(req.query.status ?? "") ? (req.query.status as "BOT" | "HUMAN" | "CLOSED") : undefined;
    return withWorkspace(ws, (tx) =>
      tx.conversation.findMany({
        where: { workspaceId: ws, ...(status ? { status } : {}) },
        orderBy: { updatedAt: "desc" },
        take: 100,
        include: {
          contact: { select: { id: true, name: true, phone: true, leadStatus: true } },
          channel: { select: { type: true, name: true } },
          messages: { orderBy: { createdAt: "desc" }, take: 1, select: { text: true, senderType: true, createdAt: true } },
        },
      }),
    );
  });

  app.get<{ Params: { id: string } }>("/inbox/conversations/:id/messages", { preHandler: auth }, async (req) => {
    const ws = req.session!.workspaceId;
    return withWorkspace(ws, (tx) => tx.message.findMany({ where: { workspaceId: ws, conversationId: req.params.id }, orderBy: { createdAt: "asc" }, take: 500 }));
  });

  app.post<{ Params: { id: string } }>("/inbox/conversations/:id/reply", { preHandler: auth }, async (req, reply) => {
    const ws = req.session!.workspaceId;
    const body = z.object({ text: z.string().min(1).max(4000) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    const conv = await withWorkspace(ws, (tx) =>
      tx.conversation.findFirst({ where: { id: req.params.id, workspaceId: ws }, include: { channel: true } }),
    );
    if (!conv) return reply.code(404).send();
    const identity = await withWorkspace(ws, (tx) =>
      tx.contactIdentity.findFirstOrThrow({ where: { workspaceId: ws, contactId: conv.contactId, channelType: conv.channel.type } }),
    );
    const ch: RoutedChannel = {
      id: conv.channel.id, workspaceId: ws, type: conv.channel.type, externalId: conv.channel.externalId,
      accessToken: conv.channel.encryptedToken ? decryptToken(conv.channel.encryptedToken) : "",
    };
    const sent = await adapterFor(ch).send({ externalId: ch.externalId, accessToken: ch.accessToken }, { recipientExternalId: identity.externalId, text: body.data.text });
    const out = await prismaStore.saveOutbound(ws, conv.id, "AGENT", body.data.text, sent.externalMessageId);
    // An agent reply takes the chat over from the bot.
    if (conv.status === "BOT") await prismaStore.setStatus(ws, conv.id, "HUMAN");
    deps.notify(ws, "message:new", { conversationId: conv.id, messageId: out.id });
    return out;
  });

  app.post<{ Params: { id: string } }>("/inbox/conversations/:id/status", { preHandler: auth }, async (req, reply) => {
    const ws = req.session!.workspaceId;
    const body = z.object({ status: z.enum(["BOT", "HUMAN", "CLOSED"]) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    const n = await withWorkspace(ws, (tx) => tx.conversation.updateMany({ where: { id: req.params.id, workspaceId: ws }, data: { status: body.data.status } }));
    if (n.count === 0) return reply.code(404).send();
    deps.notify(ws, "conversation:status", { conversationId: req.params.id, status: body.data.status });
    return { ok: true };
  });

  app.get("/inbox/leads", { preHandler: auth }, async (req) => {
    const ws = req.session!.workspaceId;
    return withWorkspace(ws, (tx) => tx.contact.findMany({ where: { workspaceId: ws, leadStatus: { not: null } }, orderBy: { createdAt: "desc" }, take: 200 }));
  });

  // ---------- Bot settings & knowledge ----------
  app.get("/settings/bot", { preHandler: auth }, async (req) => {
    const ws = req.session!.workspaceId;
    return withWorkspace(ws, (tx) => tx.botConfig.upsert({ where: { workspaceId: ws }, create: { workspaceId: ws }, update: {} }));
  });

  const botSettings = z.object({
    botName: z.string().min(1).max(60),
    persona: z.string().max(4000),
    forbiddenTopics: z.array(z.string().max(100)).max(50),
  }).partial();
  app.put("/settings/bot", { preHandler: admin }, async (req, reply) => {
    const ws = req.session!.workspaceId;
    const body = botSettings.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    return withWorkspace(ws, (tx) => tx.botConfig.upsert({ where: { workspaceId: ws }, create: { workspaceId: ws, ...body.data }, update: body.data }));
  });

  app.get("/knowledge", { preHandler: auth }, async (req) => {
    const ws = req.session!.workspaceId;
    return withWorkspace(ws, (tx) => tx.knowledgeDoc.findMany({ where: { workspaceId: ws }, orderBy: { createdAt: "desc" } }));
  });

  app.post("/knowledge", { preHandler: admin }, async (req, reply) => {
    const ws = req.session!.workspaceId;
    const body = z.object({ title: z.string().min(1).max(200), content: z.string().min(1).max(500_000) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    return withWorkspace(ws, async (tx) => {
      const doc = await tx.knowledgeDoc.create({ data: { workspaceId: ws, title: body.data.title, source: "manual" } });
      await tx.knowledgeChunk.createMany({ data: chunk(`# ${body.data.title}\n${body.data.content}`).map((content) => ({ workspaceId: ws, docId: doc.id, content })) });
      return doc;
    });
  });

  app.delete<{ Params: { id: string } }>("/knowledge/:id", { preHandler: admin }, async (req) => {
    const ws = req.session!.workspaceId;
    await withWorkspace(ws, (tx) => tx.knowledgeDoc.deleteMany({ where: { id: req.params.id, workspaceId: ws } }));
    return { ok: true };
  });

  // ---------- Products & services ----------
  const item = z.object({
    kind: z.enum(["PRODUCT", "SERVICE"]).default("PRODUCT"),
    name: z.string().min(1).max(200),
    price: z.number().nonnegative().nullable().optional(),
    currency: z.string().length(3).default("BDT"),
    description: z.string().max(4000).default(""),
    imageUrl: z.string().url().nullable().optional(),
    available: z.boolean().default(true),
  });
  app.get("/catalog", { preHandler: auth }, async (req) => {
    const ws = req.session!.workspaceId;
    return withWorkspace(ws, (tx) => tx.catalogItem.findMany({ where: { workspaceId: ws }, orderBy: { name: "asc" } }));
  });
  app.post("/catalog", { preHandler: admin }, async (req, reply) => {
    const ws = req.session!.workspaceId;
    const body = item.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid", issues: body.error.issues });
    return withWorkspace(ws, (tx) => tx.catalogItem.create({ data: { workspaceId: ws, ...body.data } }));
  });
  app.put<{ Params: { id: string } }>("/catalog/:id", { preHandler: admin }, async (req, reply) => {
    const ws = req.session!.workspaceId;
    const body = item.partial().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid", issues: body.error.issues });
    const n = await withWorkspace(ws, (tx) => tx.catalogItem.updateMany({ where: { id: req.params.id, workspaceId: ws }, data: body.data }));
    return n.count ? { ok: true } : reply.code(404).send();
  });
  app.delete<{ Params: { id: string } }>("/catalog/:id", { preHandler: admin }, async (req) => {
    const ws = req.session!.workspaceId;
    await withWorkspace(ws, (tx) => tx.catalogItem.deleteMany({ where: { id: req.params.id, workspaceId: ws } }));
    return { ok: true };
  });

  // ---------- Channels ----------
  app.get("/channels", { preHandler: auth }, async (req) => {
    const ws = req.session!.workspaceId;
    return prisma.channel.findMany({ where: { workspaceId: ws }, select: { id: true, type: true, externalId: true, name: true, active: true, createdAt: true } });
  });

  // MVP: connect by pasting the page / number id and token. Facebook Login for Business comes with App Review.
  const newChannel = z.object({
    type: z.enum(["MESSENGER", "INSTAGRAM", "WHATSAPP", "TELEGRAM", "WEBCHAT"]),
    name: z.string().min(1).max(100),
    externalId: z.string().min(1).max(100).optional(),
    accessToken: z.string().max(2000).optional(),
  });
  app.post("/channels", { preHandler: admin }, async (req, reply) => {
    const ws = req.session!.workspaceId;
    const body = newChannel.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    const { type, name } = body.data;
    const externalId = type === "WEBCHAT" ? randomBytes(12).toString("base64url") : body.data.externalId;
    if (!externalId) return reply.code(400).send({ error: "externalId required" });
    if (type !== "WEBCHAT" && !body.data.accessToken) return reply.code(400).send({ error: "accessToken required" });
    const ch = await prisma.channel.create({
      data: { workspaceId: ws, type, name, externalId, encryptedToken: body.data.accessToken ? encryptToken(body.data.accessToken) : "" },
      select: { id: true, type: true, externalId: true, name: true },
    });
    return ch;
  });

  return {
    app,
    io,
    close: async () => {
      await queue.close();
      io.close();
      await app.close();
    },
  };
}

export function chunk(text: string, size = CHUNK_CHARS): string[] {
  const out: string[] = [];
  let cur = "";
  for (const para of text.split(/\n{2,}/)) {
    if (cur && cur.length + para.length + 2 > size) {
      out.push(cur);
      cur = "";
    }
    if (para.length > size) {
      for (let i = 0; i < para.length; i += size) out.push(para.slice(i, i + size));
    } else {
      cur = cur ? `${cur}\n\n${para}` : para;
    }
  }
  if (cur) out.push(cur);
  return out;
}
