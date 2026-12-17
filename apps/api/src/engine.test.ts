import { describe, expect, it, vi } from "vitest";
import type { InboundMessage } from "@bindaz/channels";
import type { BotReply } from "@bindaz/ai";
import { handleInbound, toClaudeHistory, type EngineDeps, type Store } from "./engine.js";

const msg = (id = "m1"): InboundMessage => ({
  channelType: "MESSENGER", recipientExternalId: "PAGE1", senderExternalId: "U1", externalMessageId: id,
  text: "Dubai visa koto?", attachments: [], timestamp: new Date(),
});

function setup(opts: { status?: "BOT" | "HUMAN"; duplicate?: boolean; reply?: Partial<BotReply>; overLimit?: boolean } = {}) {
  const store: Store = {
    findChannel: vi.fn(async () => ({ id: "c1", workspaceId: "w1", type: "MESSENGER" as const, externalId: "PAGE1", accessToken: "tok" })),
    saveInbound: vi.fn(async () => ({ duplicate: !!opts.duplicate, conversationId: "conv1", contactId: "ct1", messageId: "msg1", status: opts.status ?? "BOT" })),
    loadContext: vi.fn(async () => ({ settings: { businessName: "B", botName: "Bot", persona: "", forbiddenTopics: [] }, knowledge: "", history: [], contactExternalId: "U1" })),
    saveOutbound: vi.fn(async () => ({ id: "out1" })),
    setStatus: vi.fn(async () => {}),
    saveLead: vi.fn(async () => {}),
    recordUsage: vi.fn(async () => {}),
    overMonthlyLimit: vi.fn(async () => !!opts.overLimit),
  };
  const send = vi.fn(async () => ({ externalMessageId: "x1" }));
  const deps: EngineDeps = {
    store,
    adapterFor: () => ({ type: "MESSENGER", parseWebhook: () => [], send }),
    generateReply: vi.fn(async () => ({ text: "7 din lagbe.", actions: [], usage: { model: "m", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0 }, ...opts.reply })),
    notify: vi.fn(),
  };
  return { store, send, deps };
}

describe("handleInbound", () => {
  it("bot replies and stores the answer", async () => {
    const { deps, send, store } = setup();
    expect(await handleInbound(deps, msg())).toBe("replied");
    expect(send).toHaveBeenCalledWith({ externalId: "PAGE1", accessToken: "tok" }, { recipientExternalId: "U1", text: "7 din lagbe." });
    expect(store.saveOutbound).toHaveBeenCalledWith("w1", "conv1", "BOT", "7 din lagbe.", "x1");
  });

  it("stays silent when a human owns the chat", async () => {
    const { deps, send } = setup({ status: "HUMAN" });
    expect(await handleInbound(deps, msg())).toBe("human");
    expect(send).not.toHaveBeenCalled();
  });

  it("ignores duplicate webhooks", async () => {
    const { deps, send } = setup({ duplicate: true });
    expect(await handleInbound(deps, msg())).toBe("duplicate");
    expect(send).not.toHaveBeenCalled();
  });

  it("hands off to a human and saves leads", async () => {
    const { deps, send, store } = setup({
      reply: { text: "", actions: [{ type: "save_lead", name: "Rahim", phone: "017", interest: "Dubai visa" }, { type: "request_human", reason: "wants a call" }] },
    });
    await handleInbound(deps, msg());
    expect(send).toHaveBeenCalledOnce();
    expect(store.saveLead).toHaveBeenCalledWith("w1", "ct1", expect.objectContaining({ phone: "017" }));
    expect(store.setStatus).toHaveBeenCalledWith("w1", "conv1", "HUMAN");
  });

  it("moves to the human inbox when the plan limit is reached", async () => {
    const { deps, send, store } = setup({ overLimit: true });
    expect(await handleInbound(deps, msg())).toBe("limit");
    expect(send).not.toHaveBeenCalled();
    expect(store.setStatus).toHaveBeenCalledWith("w1", "conv1", "HUMAN");
  });
});

describe("toClaudeHistory", () => {
  it("merges same-role turns and starts with the customer", () => {
    const h = toClaudeHistory([
      { senderType: "BOT", text: "welcome" },
      { senderType: "CONTACT", text: "hi" },
      { senderType: "CONTACT", text: "price?" },
      { senderType: "AGENT", text: "500" },
    ]);
    expect(h).toEqual([{ role: "user", content: "hi\nprice?" }, { role: "assistant", content: "500" }]);
  });
});
