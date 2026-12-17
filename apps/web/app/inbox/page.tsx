"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { API_URL, api, getToken, type ChannelType, type ConversationRow, type MessageRow, type Status } from "@/lib/api";
import { Shell, btnCls, btnGhostCls, inputCls } from "@/components/Shell";

const CHANNEL_BADGE: Record<ChannelType, { label: string; cls: string }> = {
  MESSENGER: { label: "Messenger", cls: "bg-blue-100 text-blue-700" },
  INSTAGRAM: { label: "Instagram", cls: "bg-pink-100 text-pink-700" },
  WHATSAPP: { label: "WhatsApp", cls: "bg-green-100 text-green-700" },
  TELEGRAM: { label: "Telegram", cls: "bg-sky-100 text-sky-700" },
  WEBCHAT: { label: "ওয়েবসাইট", cls: "bg-slate-200 text-slate-700" },
};
const STATUS_LABEL: Record<Status, string> = { BOT: "বট উত্তর দিচ্ছে", HUMAN: "এজেন্ট", CLOSED: "বন্ধ" };
const FILTERS: Array<{ key: Status | "ALL"; label: string }> = [
  { key: "ALL", label: "সব" },
  { key: "HUMAN", label: "এজেন্ট লাগবে" },
  { key: "BOT", label: "বট" },
  { key: "CLOSED", label: "বন্ধ" },
];

const time = (iso: string) => new Date(iso).toLocaleTimeString("bn-BD", { hour: "2-digit", minute: "2-digit" });

export default function Inbox() {
  const [filter, setFilter] = useState<Status | "ALL">("ALL");
  const [convs, setConvs] = useState<ConversationRow[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const activeRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  activeRef.current = activeId;

  const loadConvs = useCallback(async () => {
    const q = filter === "ALL" ? "" : `?status=${filter}`;
    setConvs(await api<ConversationRow[]>(`/inbox/conversations${q}`));
  }, [filter]);

  const loadMessages = useCallback(async (id: string) => {
    setMessages(await api<MessageRow[]>(`/inbox/conversations/${id}/messages`));
  }, []);

  useEffect(() => {
    void loadConvs();
  }, [loadConvs]);

  useEffect(() => {
    if (activeId) void loadMessages(activeId);
  }, [activeId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Live updates from the API.
  useEffect(() => {
    const socket = io(API_URL, { auth: { token: getToken() } });
    const refresh = (p: { conversationId: string }) => {
      void loadConvs();
      if (p.conversationId === activeRef.current) void loadMessages(p.conversationId);
    };
    socket.on("message:new", refresh);
    socket.on("conversation:status", refresh);
    socket.on("conversation:handoff", (p) => {
      refresh(p);
      if (Notification?.permission === "granted") new Notification("Bindaz Chat", { body: "একজন কাস্টমারের এজেন্ট লাগবে" });
    });
    if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
    return () => {
      socket.disconnect();
    };
  }, [loadConvs, loadMessages]);

  const active = convs.find((c) => c.id === activeId);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    setSending(true);
    try {
      await api(`/inbox/conversations/${activeId}/reply`, { method: "POST", body: { text: draft.trim() } });
      setDraft("");
      await loadMessages(activeId);
      await loadConvs();
    } finally {
      setSending(false);
    }
  }

  async function setStatus(status: Status) {
    if (!activeId) return;
    await api(`/inbox/conversations/${activeId}/status`, { method: "POST", body: { status } });
    await loadConvs();
  }

  return (
    <Shell>
      <div className="flex h-full">
        {/* Conversation list */}
        <section className="flex w-80 shrink-0 flex-col border-r border-slate-200 bg-white">
          <div className="flex gap-1 border-b border-slate-200 p-3">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${filter === f.key ? "bg-brand text-white" : "bg-slate-100 text-slate-600"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <ul className="flex-1 overflow-y-auto">
            {convs.length === 0 && <li className="p-6 text-center text-sm text-slate-400">এখনও কোনো কথোপকথন নেই</li>}
            {convs.map((c) => {
              const last = c.messages[0];
              const badge = CHANNEL_BADGE[c.channel.type];
              return (
                <li key={c.id}>
                  <button
                    onClick={() => setActiveId(c.id)}
                    className={`w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50 ${c.id === activeId ? "bg-brand-soft" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{c.contact.name ?? "নাম জানা নেই"}</span>
                      {last && <span className="shrink-0 text-xs text-slate-400">{time(last.createdAt)}</span>}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{last?.text ?? "…"}</p>
                    <div className="mt-1.5 flex gap-1.5">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] ${badge.cls}`}>{badge.label}</span>
                      {c.status === "HUMAN" && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800">এজেন্ট</span>}
                      {c.contact.leadStatus && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] text-emerald-800">লিড</span>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Conversation */}
        <section className="flex flex-1 flex-col">
          {!active ? (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-400">বাঁ দিক থেকে একটা কথোপকথন বেছে নিন</div>
          ) : (
            <>
              <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
                <div>
                  <div className="font-medium">{active.contact.name ?? "নাম জানা নেই"}</div>
                  <div className="text-xs text-slate-500">
                    {CHANNEL_BADGE[active.channel.type].label} · {STATUS_LABEL[active.status]}
                    {active.contact.phone && ` · ${active.contact.phone}`}
                  </div>
                </div>
                <div className="flex gap-2">
                  {active.status !== "BOT" && <button className={btnGhostCls} onClick={() => setStatus("BOT")}>🤖 বটকে দিন</button>}
                  {active.status === "BOT" && <button className={btnGhostCls} onClick={() => setStatus("HUMAN")}>🙋 আমি নেব</button>}
                  {active.status !== "CLOSED" && <button className={btnGhostCls} onClick={() => setStatus("CLOSED")}>✓ বন্ধ করুন</button>}
                </div>
              </header>
              <div className="flex-1 space-y-2 overflow-y-auto p-6">
                {messages.map((m) => {
                  const mine = m.direction === "OUTBOUND";
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[70%] rounded-2xl px-4 py-2 text-sm ${mine ? (m.senderType === "BOT" ? "bg-indigo-600 text-white" : "bg-brand text-white") : "bg-white ring-1 ring-slate-200"}`}>
                        <p className="whitespace-pre-wrap">{m.text ?? "[ছবি/ফাইল]"}</p>
                        <p className={`mt-1 text-[11px] ${mine ? "text-white/70" : "text-slate-400"}`}>
                          {m.senderType === "BOT" ? "🤖 বট · " : m.senderType === "AGENT" ? "এজেন্ট · " : ""}
                          {time(m.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              <form onSubmit={send} className="flex gap-2 border-t border-slate-200 bg-white p-4">
                <input className={inputCls} placeholder="উত্তর লিখুন... (পাঠালে বট এই চ্যাট থেকে সরে যাবে)" value={draft} onChange={(e) => setDraft(e.target.value)} />
                <button className={btnCls} disabled={sending || !draft.trim()}>পাঠান</button>
              </form>
            </>
          )}
        </section>
      </div>
    </Shell>
  );
}
