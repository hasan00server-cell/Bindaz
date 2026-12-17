import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { messengerAdapter, whatsappAdapter, instagramAdapter } from "./meta.js";
import { telegramAdapterFor } from "./telegram.js";
import { verifyMetaSignature, metaVerifyChallenge } from "./signature.js";

describe("signature", () => {
  it("accepts a valid X-Hub-Signature-256 and rejects a wrong one", () => {
    const body = '{"a":1}';
    const sig = "sha256=" + createHmac("sha256", "secret").update(body).digest("hex");
    expect(verifyMetaSignature(body, sig, "secret")).toBe(true);
    expect(verifyMetaSignature(body, sig, "other")).toBe(false);
    expect(verifyMetaSignature(body, undefined, "secret")).toBe(false);
  });
  it("answers the verify challenge only with the right token", () => {
    const q = { "hub.mode": "subscribe", "hub.verify_token": "t", "hub.challenge": "42" };
    expect(metaVerifyChallenge(q, "t")).toBe("42");
    expect(metaVerifyChallenge(q, "x")).toBeNull();
  });
});

describe("messenger", () => {
  it("parses text and skips echoes", () => {
    const body = {
      object: "page",
      entry: [{ id: "PAGE1", messaging: [
        { sender: { id: "U1" }, recipient: { id: "PAGE1" }, timestamp: 1, message: { mid: "m1", text: "দাম কত?" } },
        { sender: { id: "PAGE1" }, recipient: { id: "U1" }, timestamp: 2, message: { mid: "m2", text: "x", is_echo: true } },
      ] }],
    };
    const out = messengerAdapter.parseWebhook(body);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ recipientExternalId: "PAGE1", senderExternalId: "U1", text: "দাম কত?" });
    expect(instagramAdapter.parseWebhook(body)).toHaveLength(0);
  });
});

describe("whatsapp", () => {
  it("parses text and image messages with contact name", () => {
    const body = {
      object: "whatsapp_business_account",
      entry: [{ changes: [{ value: {
        metadata: { phone_number_id: "PN1" },
        contacts: [{ wa_id: "8801700000000", profile: { name: "Rahim" } }],
        messages: [
          { from: "8801700000000", id: "w1", timestamp: "1700000000", type: "text", text: { body: "hi" } },
          { from: "8801700000000", id: "w2", timestamp: "1700000001", type: "image", image: { id: "MEDIA1", caption: "এটা আছে?" } },
        ],
      } }] }],
    };
    const out = whatsappAdapter.parseWebhook(body);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ recipientExternalId: "PN1", senderName: "Rahim", text: "hi" });
    expect(out[1].attachments[0]).toEqual({ kind: "image", mediaId: "MEDIA1" });
    expect(out[1].text).toBe("এটা আছে?");
  });
});

describe("telegram", () => {
  it("parses a text message", () => {
    const out = telegramAdapterFor("BOT1").parseWebhook({ message: { message_id: 5, date: 1, chat: { id: 99 }, from: { first_name: "Karim" }, text: "hello" } });
    expect(out[0]).toMatchObject({ recipientExternalId: "BOT1", senderExternalId: "99", externalMessageId: "99:5", senderName: "Karim" });
  });
});
