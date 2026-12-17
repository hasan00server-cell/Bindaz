export type ChannelType = "MESSENGER" | "INSTAGRAM" | "WHATSAPP" | "TELEGRAM" | "WEBCHAT";

/** One inbound message, normalized from any channel. */
export interface InboundMessage {
  channelType: ChannelType;
  /** Our side's id on the platform: page id, IG account id, WA phone number id, bot id. Routes to a workspace. */
  recipientExternalId: string;
  /** The customer's id on the platform (PSID, IGSID, WhatsApp number, Telegram chat id). */
  senderExternalId: string;
  senderName?: string;
  /** Platform message id, used for idempotency. */
  externalMessageId: string;
  text?: string;
  attachments: Array<{ kind: "image" | "audio" | "video" | "file"; url?: string; mediaId?: string }>;
  timestamp: Date;
}

export interface OutboundMessage {
  recipientExternalId: string;
  text: string;
}

export interface ChannelCredentials {
  /** Our account id on the platform (page id / phone number id / bot id). */
  externalId: string;
  accessToken: string;
}

export interface ChannelAdapter {
  type: ChannelType;
  /** Parse a raw webhook body into zero or more normalized inbound messages. */
  parseWebhook(body: unknown): InboundMessage[];
  send(creds: ChannelCredentials, msg: OutboundMessage): Promise<{ externalMessageId?: string }>;
}
