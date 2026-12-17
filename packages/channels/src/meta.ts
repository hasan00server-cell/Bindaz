import type { ChannelAdapter, ChannelCredentials, InboundMessage, OutboundMessage } from "./types.js";

const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? "v24.0"}`;

type Json = Record<string, any>;

function mapAttachments(list: Json[] | undefined): InboundMessage["attachments"] {
  return (list ?? []).map((a) => ({
    kind: (["image", "audio", "video"].includes(a.type) ? a.type : "file") as InboundMessage["attachments"][number]["kind"],
    url: a.payload?.url,
  }));
}

/** Messenger and Instagram share the same webhook shape (object = "page" | "instagram"). */
function parseMessaging(body: Json, channelType: "MESSENGER" | "INSTAGRAM"): InboundMessage[] {
  const out: InboundMessage[] = [];
  for (const entry of body.entry ?? []) {
    for (const ev of entry.messaging ?? []) {
      const m = ev.message;
      if (!m || m.is_echo) continue; // skip our own sent messages
      out.push({
        channelType,
        recipientExternalId: String(ev.recipient?.id ?? entry.id),
        senderExternalId: String(ev.sender?.id),
        externalMessageId: String(m.mid),
        text: m.text,
        attachments: mapAttachments(m.attachments),
        timestamp: new Date(ev.timestamp ?? Date.now()),
      });
    }
  }
  return out;
}

async function graphPost(path: string, token: string, payload: Json): Promise<Json> {
  const res = await fetch(`${GRAPH()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as Json;
  if (!res.ok) throw new Error(`Graph API ${res.status}: ${JSON.stringify(data.error ?? data)}`);
  return data;
}

export const messengerAdapter: ChannelAdapter = {
  type: "MESSENGER",
  parseWebhook: (body) => ((body as Json).object === "page" ? parseMessaging(body as Json, "MESSENGER") : []),
  async send(creds: ChannelCredentials, msg: OutboundMessage) {
    const r = await graphPost(`/${creds.externalId}/messages`, creds.accessToken, {
      recipient: { id: msg.recipientExternalId },
      messaging_type: "RESPONSE",
      message: { text: msg.text },
    });
    return { externalMessageId: r.message_id };
  },
};

export const instagramAdapter: ChannelAdapter = {
  type: "INSTAGRAM",
  parseWebhook: (body) => ((body as Json).object === "instagram" ? parseMessaging(body as Json, "INSTAGRAM") : []),
  async send(creds: ChannelCredentials, msg: OutboundMessage) {
    const r = await graphPost(`/${creds.externalId}/messages`, creds.accessToken, {
      recipient: { id: msg.recipientExternalId },
      message: { text: msg.text },
    });
    return { externalMessageId: r.message_id };
  },
};

export const whatsappAdapter: ChannelAdapter = {
  type: "WHATSAPP",
  parseWebhook(body) {
    const b = body as Json;
    if (b.object !== "whatsapp_business_account") return [];
    const out: InboundMessage[] = [];
    for (const entry of b.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const v = change.value ?? {};
        const phoneNumberId = String(v.metadata?.phone_number_id);
        const names = new Map<string, string>((v.contacts ?? []).map((c: Json) => [c.wa_id, c.profile?.name]));
        for (const m of v.messages ?? []) {
          const media = m[m.type];
          out.push({
            channelType: "WHATSAPP",
            recipientExternalId: phoneNumberId,
            senderExternalId: String(m.from),
            senderName: names.get(m.from),
            externalMessageId: String(m.id),
            text: m.type === "text" ? m.text?.body : media?.caption,
            attachments:
              ["image", "audio", "video", "document"].includes(m.type) && media?.id
                ? [{ kind: m.type === "document" ? "file" : m.type, mediaId: media.id }]
                : [],
            timestamp: new Date(Number(m.timestamp) * 1000),
          });
        }
      }
    }
    return out;
  },
  async send(creds: ChannelCredentials, msg: OutboundMessage) {
    // Free-form text is only allowed inside the 24h customer service window; outside it, send a template.
    const r = await graphPost(`/${creds.externalId}/messages`, creds.accessToken, {
      messaging_product: "whatsapp",
      to: msg.recipientExternalId,
      type: "text",
      text: { body: msg.text },
    });
    return { externalMessageId: r.messages?.[0]?.id };
  },
};
