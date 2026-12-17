"use client";

import { useEffect, useState } from "react";
import { API_URL, api, type ChannelType } from "@/lib/api";
import { PageHeader, Shell, btnCls, inputCls } from "@/components/Shell";

interface Channel { id: string; type: ChannelType; externalId: string; name: string; active: boolean }

const LABEL: Record<ChannelType, string> = { MESSENGER: "Facebook Messenger", INSTAGRAM: "Instagram", WHATSAPP: "WhatsApp", TELEGRAM: "Telegram", WEBCHAT: "ওয়েবসাইট চ্যাট" };
const ID_HINT: Partial<Record<ChannelType, string>> = {
  MESSENGER: "Facebook পেজ ID",
  INSTAGRAM: "Instagram অ্যাকাউন্ট ID",
  WHATSAPP: "WhatsApp Phone Number ID",
  TELEGRAM: "বট ID (টোকেনের প্রথম অংশ, ':' এর আগে)",
};

export default function Channels() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [form, setForm] = useState({ type: "MESSENGER" as ChannelType, name: "", externalId: "", accessToken: "" });
  const [error, setError] = useState("");
  const load = async () => setChannels(await api<Channel[]>("/channels"));
  useEffect(() => {
    void load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/channels", { method: "POST", body: form.type === "WEBCHAT" ? { type: form.type, name: form.name } : form });
      setForm({ ...form, name: "", externalId: "", accessToken: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "যুক্ত হয়নি");
    }
  }

  return (
    <Shell>
      <div className="flex h-full flex-col overflow-y-auto">
        <PageHeader title="চ্যানেল" subtitle="যেসব জায়গা থেকে কাস্টমার মেসেজ করে, সেগুলো এখানে যুক্ত করুন।" />
        <div className="grid gap-6 p-8 xl:grid-cols-2">
          <div className="space-y-4">
            {channels.map((c) => (
              <div key={c.id} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">{c.name}</div>
                    <div className="text-xs text-slate-500">{LABEL[c.type]}</div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${c.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{c.active ? "চালু" : "বন্ধ"}</span>
                </div>
                {c.type === "WEBCHAT" && (
                  <div className="mt-3">
                    <p className="mb-1 text-xs text-slate-500">এই কোডটা আপনার ওয়েবসাইটের &lt;/body&gt; এর আগে বসান:</p>
                    <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{`<script src="${API_URL}/widget.js" data-key="${c.externalId}" defer></script>`}</pre>
                  </div>
                )}
              </div>
            ))}
            {channels.length === 0 && <p className="text-sm text-slate-400">এখনও কোনো চ্যানেল যুক্ত হয়নি</p>}
          </div>

          <form onSubmit={add} className="space-y-3 self-start rounded-2xl bg-white p-6 ring-1 ring-slate-200">
            <h2 className="font-medium">নতুন চ্যানেল যুক্ত করুন</h2>
            <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              Meta-র রিভিউ পাস হলে এখানে এক ক্লিকের &quot;Facebook দিয়ে যুক্ত করুন&quot; বাটন আসবে। ততদিন পেজ ID আর টোকেন দিয়ে যুক্ত করুন।
            </p>
            <select className={inputCls} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ChannelType })}>
              {(Object.keys(LABEL) as ChannelType[]).map((t) => <option key={t} value={t}>{LABEL[t]}</option>)}
            </select>
            <input className={inputCls} placeholder="নাম (যেমন: Bindaz Life পেজ)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            {form.type !== "WEBCHAT" && (
              <>
                <input className={inputCls} placeholder={ID_HINT[form.type]} value={form.externalId} onChange={(e) => setForm({ ...form, externalId: e.target.value })} required />
                <input className={inputCls} type="password" placeholder="Access token" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} required />
              </>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button className={btnCls}>যুক্ত করুন</button>
          </form>
        </div>
      </div>
    </Shell>
  );
}
