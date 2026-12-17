import type { Server } from "socket.io";
import type { ChannelAdapter } from "@bindaz/channels";

/** Website widget: inbound arrives over HTTP, replies go back to the visitor's socket room. */
export function webchatAdapter(io: Server, channelExternalId: string): ChannelAdapter {
  return {
    type: "WEBCHAT",
    parseWebhook: () => [],
    async send(_creds, msg) {
      io.to(visitorRoom(channelExternalId, msg.recipientExternalId)).emit("reply", { text: msg.text, at: new Date().toISOString() });
      return {};
    },
  };
}

export const visitorRoom = (channelExternalId: string, visitorId: string) => `visitor:${channelExternalId}:${visitorId}`;
export const workspaceRoom = (workspaceId: string) => `ws:${workspaceId}`;
