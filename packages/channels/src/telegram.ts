import type { ChannelAdapter, ChannelCredentials, InboundMessage, OutboundMessage } from "./types.js";

type Json = Record<string, any>;

/** Telegram has no bot id in the update, so the webhook URL carries it: /webhooks/telegram/:botId */
export function telegramAdapterFor(botExternalId: string): ChannelAdapter {
  return {
    type: "TELEGRAM",
    parseWebhook(body) {
      const m = (body as Json).message;
      if (!m) return [];
      const photo = m.photo?.at(-1);
      const msg: InboundMessage = {
        channelType: "TELEGRAM",
        recipientExternalId: botExternalId,
        senderExternalId: String(m.chat.id),
        senderName: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ") || undefined,
        externalMessageId: `${m.chat.id}:${m.message_id}`,
        text: m.text ?? m.caption,
        attachments: photo ? [{ kind: "image", mediaId: photo.file_id }] : m.voice ? [{ kind: "audio", mediaId: m.voice.file_id }] : [],
        timestamp: new Date(m.date * 1000),
      };
      return [msg];
    },
    async send(creds: ChannelCredentials, msg: OutboundMessage) {
      const res = await fetch(`https://api.telegram.org/bot${creds.accessToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: msg.recipientExternalId, text: msg.text }),
      });
      const data = (await res.json()) as Json;
      if (!data.ok) throw new Error(`Telegram: ${data.description}`);
      return { externalMessageId: `${msg.recipientExternalId}:${data.result.message_id}` };
    },
  };
}
