"use client";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const TOKEN_KEY = "bindaz_token";

export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY));
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: { ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 401 && path !== "/auth/login") {
    setToken(null);
    window.location.href = "/login";
  }
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

export type ChannelType = "MESSENGER" | "INSTAGRAM" | "WHATSAPP" | "TELEGRAM" | "WEBCHAT";
export type Status = "BOT" | "HUMAN" | "CLOSED";

export interface ConversationRow {
  id: string;
  status: Status;
  updatedAt: string;
  contact: { id: string; name: string | null; phone: string | null; leadStatus: string | null };
  channel: { type: ChannelType; name: string };
  messages: Array<{ text: string | null; senderType: string; createdAt: string }>;
}

export interface MessageRow {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  senderType: "CONTACT" | "BOT" | "AGENT" | "SYSTEM";
  text: string | null;
  createdAt: string;
}

export interface CatalogItem {
  id: string;
  kind: "PRODUCT" | "SERVICE";
  name: string;
  price: string | null;
  currency: string;
  description: string;
  imageUrl: string | null;
  available: boolean;
}
