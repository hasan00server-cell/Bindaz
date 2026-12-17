import type Anthropic from "@anthropic-ai/sdk";
import type { BotReply, BotSettings, ReplyInput } from "@bindaz/ai";
import type { ChannelAdapter, ChannelType, InboundMessage } from "@bindaz/channels";

export type ConversationStatus = "BOT" | "HUMAN" | "CLOSED";

export interface RoutedChannel {
  id: string;
  workspaceId: string;
  type: ChannelType;
  externalId: string;
  accessToken: string;
}

export interface StoredInbound {
  duplicate: boolean;
  conversationId: string;
  contactId: string;
  messageId: string;
  status: ConversationStatus;
}

export interface ConversationContext {
  settings: BotSettings;
  knowledge: string;
  history: Anthropic.MessageParam[];
  contactExternalId: string;
}

/** Everything the engine needs from storage. Prisma implements it in prisma-store.ts; tests use a fake. */
export interface Store {
  findChannel(type: ChannelType, externalId: string): Promise<RoutedChannel | null>;
  saveInbound(channel: RoutedChannel, msg: InboundMessage): Promise<StoredInbound>;
  loadContext(workspaceId: string, conversationId: string): Promise<ConversationContext>;
  saveOutbound(workspaceId: string, conversationId: string, sender: "BOT" | "AGENT", text: string, externalId?: string): Promise<{ id: string }>;
  setStatus(workspaceId: string, conversationId: string, status: ConversationStatus): Promise<void>;
  saveLead(workspaceId: string, contactId: string, lead: { name: string; phone: string; interest: string }): Promise<void>;
  recordUsage(workspaceId: string, usage: BotReply["usage"]): Promise<void>;
  overMonthlyLimit(workspaceId: string): Promise<boolean>;
}

export interface EngineDeps {
  store: Store;
  adapterFor(channel: RoutedChannel): ChannelAdapter;
  generateReply(input: ReplyInput): Promise<BotReply>;
  /** Push an event to the workspace's open dashboards. */
  notify(workspaceId: string, event: string, payload: unknown): void;
  log?: (msg: string, extra?: unknown) => void;
}

const HANDOFF_TEXT = "ধন্যবাদ! আমাদের টিমের একজন শিগগিরই আপনার সাথে যোগাযোগ করবেন।";

/** Handle one normalized inbound message end to end: store, notify, and let the bot answer if it owns the chat. */
export async function handleInbound(deps: EngineDeps, msg: InboundMessage): Promise<"unknown_channel" | "duplicate" | "human" | "replied" | "limit"> {
  const { store } = deps;
  const channel = await store.findChannel(msg.channelType, msg.recipientExternalId);
  if (!channel) {
    deps.log?.("webhook for unknown channel", { type: msg.channelType, id: msg.recipientExternalId });
    return "unknown_channel";
  }

  const saved = await store.saveInbound(channel, msg);
  if (saved.duplicate) return "duplicate";
  deps.notify(channel.workspaceId, "message:new", { conversationId: saved.conversationId, messageId: saved.messageId });

  if (saved.status !== "BOT") return "human";

  if (await store.overMonthlyLimit(channel.workspaceId)) {
    await store.setStatus(channel.workspaceId, saved.conversationId, "HUMAN");
    deps.notify(channel.workspaceId, "conversation:handoff", { conversationId: saved.conversationId, reason: "plan limit reached" });
    return "limit";
  }

  const ctx = await store.loadContext(channel.workspaceId, saved.conversationId);
  const reply = await deps.generateReply({ settings: ctx.settings, knowledge: ctx.knowledge, history: ctx.history });
  await store.recordUsage(channel.workspaceId, reply.usage);

  const handoff = reply.actions.find((a) => a.type === "request_human");
  const text = reply.text || (handoff ? HANDOFF_TEXT : "");
  if (text) {
    const sent = await deps.adapterFor(channel).send(
      { externalId: channel.externalId, accessToken: channel.accessToken },
      { recipientExternalId: ctx.contactExternalId, text },
    );
    const out = await store.saveOutbound(channel.workspaceId, saved.conversationId, "BOT", text, sent.externalMessageId);
    deps.notify(channel.workspaceId, "message:new", { conversationId: saved.conversationId, messageId: out.id });
  }

  for (const action of reply.actions) {
    if (action.type === "save_lead") {
      await store.saveLead(channel.workspaceId, saved.contactId, action);
      deps.notify(channel.workspaceId, "lead:new", { conversationId: saved.conversationId, ...action });
    }
  }
  if (handoff && handoff.type === "request_human") {
    await store.setStatus(channel.workspaceId, saved.conversationId, "HUMAN");
    deps.notify(channel.workspaceId, "conversation:handoff", { conversationId: saved.conversationId, reason: handoff.reason });
  }
  return "replied";
}

/** Turn stored messages into Claude history: user/assistant turns, merged, starting with the customer. */
export function toClaudeHistory(rows: Array<{ senderType: string; text: string | null }>): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const r of rows) {
    if (!r.text || r.senderType === "SYSTEM") continue;
    const role = r.senderType === "CONTACT" ? "user" : "assistant";
    const last = out.at(-1);
    if (last && last.role === role) last.content = `${last.content}\n${r.text}`;
    else out.push({ role, content: r.text });
  }
  while (out.length > 0 && out[0].role !== "user") out.shift();
  return out;
}
