import { prisma, withWorkspace } from "@bindaz/db";
import type { InboundMessage } from "@bindaz/channels";
import { decryptToken } from "./crypto.js";
import { toClaudeHistory, type ConversationStatus, type RoutedChannel, type Store } from "./engine.js";

const HISTORY_LIMIT = 30;
const KNOWLEDGE_CHAR_LIMIT = 200_000;

export const prismaStore: Store = {
  async findChannel(type, externalId) {
    // Routing lookup runs before the workspace is known; Channel is outside RLS for this reason.
    const ch = await prisma.channel.findUnique({ where: { type_externalId: { type, externalId } } });
    if (!ch || !ch.active) return null;
    return { id: ch.id, workspaceId: ch.workspaceId, type: ch.type, externalId: ch.externalId, accessToken: ch.encryptedToken ? decryptToken(ch.encryptedToken) : "" };
  },

  async saveInbound(channel: RoutedChannel, msg: InboundMessage) {
    return withWorkspace(channel.workspaceId, async (tx) => {
      const ws = channel.workspaceId;
      const existing = await tx.message.findUnique({ where: { workspaceId_externalId: { workspaceId: ws, externalId: `${msg.channelType}:${msg.externalMessageId}` } } });
      if (existing) {
        const conv = await tx.conversation.findUniqueOrThrow({ where: { id: existing.conversationId } });
        return { duplicate: true, conversationId: conv.id, contactId: conv.contactId, messageId: existing.id, status: conv.status as ConversationStatus };
      }

      let identity = await tx.contactIdentity.findUnique({
        where: { workspaceId_channelType_externalId: { workspaceId: ws, channelType: msg.channelType, externalId: msg.senderExternalId } },
      });
      if (!identity) {
        const contact = await tx.contact.create({ data: { workspaceId: ws, name: msg.senderName } });
        identity = await tx.contactIdentity.create({
          data: { workspaceId: ws, contactId: contact.id, channelType: msg.channelType, externalId: msg.senderExternalId },
        });
      }

      let conv = await tx.conversation.findFirst({
        where: { workspaceId: ws, channelId: channel.id, contactId: identity.contactId, status: { not: "CLOSED" } },
        orderBy: { updatedAt: "desc" },
      });
      if (!conv) conv = await tx.conversation.create({ data: { workspaceId: ws, channelId: channel.id, contactId: identity.contactId } });
      await tx.conversation.update({ where: { id: conv.id }, data: { lastInboundAt: msg.timestamp } });

      const m = await tx.message.create({
        data: {
          workspaceId: ws,
          conversationId: conv.id,
          direction: "INBOUND",
          senderType: "CONTACT",
          text: msg.text,
          attachments: msg.attachments.length ? msg.attachments : undefined,
          externalId: `${msg.channelType}:${msg.externalMessageId}`,
        },
      });
      return { duplicate: false, conversationId: conv.id, contactId: identity.contactId, messageId: m.id, status: conv.status as ConversationStatus };
    });
  },

  async loadContext(workspaceId, conversationId) {
    return withWorkspace(workspaceId, async (tx) => {
      const ws = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
      const cfg = await tx.botConfig.findUnique({ where: { workspaceId } });
      const conv = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId } });
      const identity = await tx.contactIdentity.findFirstOrThrow({
        where: { workspaceId, contactId: conv.contactId, channelType: (await tx.channel.findUniqueOrThrow({ where: { id: conv.channelId } })).type },
      });
      const rows = await tx.message.findMany({ where: { conversationId }, orderBy: { createdAt: "desc" }, take: HISTORY_LIMIT });
      const chunks = await tx.knowledgeChunk.findMany({ where: { workspaceId }, orderBy: { id: "asc" }, select: { content: true } });
      const items = await tx.catalogItem.findMany({ where: { workspaceId }, orderBy: { name: "asc" } });
      let knowledge = items.length ? "## Products and services\n" + items.map(formatItem).join("\n") + "\n\n" : "";
      for (const c of chunks) {
        if (knowledge.length + c.content.length > KNOWLEDGE_CHAR_LIMIT) break;
        knowledge += c.content + "\n\n";
      }
      return {
        settings: { businessName: ws.name, botName: cfg?.botName ?? "Assistant", persona: cfg?.persona ?? "", forbiddenTopics: cfg?.forbiddenTopics ?? [] },
        knowledge: knowledge.trim(),
        history: toClaudeHistory(rows.reverse()),
        contactExternalId: identity.externalId,
      };
    });
  },

  async saveOutbound(workspaceId, conversationId, sender, text, externalId) {
    return withWorkspace(workspaceId, async (tx) => {
      const ch = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { channel: true } });
      const m = await tx.message.create({
        data: {
          workspaceId,
          conversationId,
          direction: "OUTBOUND",
          senderType: sender,
          text,
          externalId: externalId ? `${ch.channel.type}:${externalId}` : undefined,
        },
      });
      await tx.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
      return { id: m.id };
    });
  },

  async setStatus(workspaceId, conversationId, status) {
    await withWorkspace(workspaceId, (tx) => tx.conversation.update({ where: { id: conversationId }, data: { status } }));
  },

  async saveLead(workspaceId, contactId, lead) {
    await withWorkspace(workspaceId, (tx) =>
      tx.contact.update({ where: { id: contactId }, data: { name: lead.name, phone: lead.phone, leadStatus: "NEW", tags: { push: lead.interest } } }),
    );
  },

  async recordUsage(workspaceId, usage) {
    await withWorkspace(workspaceId, (tx) =>
      tx.usageRecord.create({ data: { workspaceId, model: usage.model, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens } }),
    );
  },

  async overMonthlyLimit(workspaceId) {
    return withWorkspace(workspaceId, async (tx) => {
      const cfg = await tx.botConfig.findUnique({ where: { workspaceId } });
      const start = new Date();
      start.setUTCDate(1);
      start.setUTCHours(0, 0, 0, 0);
      const used = await tx.usageRecord.count({ where: { workspaceId, createdAt: { gte: start } } });
      return used >= (cfg?.monthlyReplyLimit ?? 2000);
    });
  },
};

function formatItem(i: { kind: string; name: string; price: unknown; currency: string; description: string; available: boolean }): string {
  const price = i.price != null ? `${String(i.price)} ${i.currency}` : "price on request";
  return `- ${i.name} (${i.kind.toLowerCase()}): ${price}${i.available ? "" : ", currently unavailable"}${i.description ? `. ${i.description}` : ""}`;
}
