"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PageHeader, Shell, btnCls, inputCls } from "@/components/Shell";

interface BotConfig { botName: string; persona: string; forbiddenTopics: string[] }
interface Doc { id: string; title: string; createdAt: string }

export default function Settings() {
  const [cfg, setCfg] = useState<BotConfig | null>(null);
  const [topics, setTopics] = useState("");
  const [saved, setSaved] = useState(false);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [doc, setDoc] = useState({ title: "", content: "" });

  const loadDocs = async () => setDocs(await api<Doc[]>("/knowledge"));
  useEffect(() => {
    void api<BotConfig>("/settings/bot").then((c) => {
      setCfg(c);
      setTopics(c.forbiddenTopics.join(", "));
    });
    void loadDocs();
  }, []);

  async function saveCfg(e: React.FormEvent) {
    e.preventDefault();
    if (!cfg) return;
    await api("/settings/bot", {
      method: "PUT",
      body: { botName: cfg.botName, persona: cfg.persona, forbiddenTopics: topics.split(",").map((t) => t.trim()).filter(Boolean) },
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function addDoc(e: React.FormEvent) {
    e.preventDefault();
    await api("/knowledge", { method: "POST", body: doc });
    setDoc({ title: "", content: "" });
    await loadDocs();
  }

  async function removeDoc(id: string) {
    if (!confirm("এই তথ্য মুছে ফেলবেন?")) return;
    await api(`/knowledge/${id}`, { method: "DELETE" });
    await loadDocs();
  }

  return (
    <Shell>
      <div className="flex h-full flex-col overflow-y-auto">
        <PageHeader title="বট সেটিংস" subtitle="বটের নাম, কথার ধরন আর আপনার ব্যবসার তথ্য।" />
        <div className="grid gap-6 p-8 xl:grid-cols-2">
          {cfg && (
            <form onSubmit={saveCfg} className="space-y-4 self-start rounded-2xl bg-white p-6 ring-1 ring-slate-200">
              <h2 className="font-medium">বটের পরিচয়</h2>
              <label className="block text-sm">
                বটের নাম
                <input className={`${inputCls} mt-1`} value={cfg.botName} onChange={(e) => setCfg({ ...cfg, botName: e.target.value })} />
              </label>
              <label className="block text-sm">
                ব্যবসার পরিচয় ও কথার ধরন
                <textarea className={`${inputCls} mt-1 h-36`} placeholder="যেমন: আমরা ঢাকার একটি ভিসা ও ট্রাভেল এজেন্সি। ভদ্র, আন্তরিকভাবে কথা বলবে, 'আপনি' সম্বোধন করবে। অফিস সময়: সকাল ১০টা থেকে সন্ধ্যা ৭টা।" value={cfg.persona} onChange={(e) => setCfg({ ...cfg, persona: e.target.value })} />
              </label>
              <label className="block text-sm">
                যেসব বিষয়ে বট কথা বলবে না (কমা দিয়ে)
                <input className={`${inputCls} mt-1`} placeholder="রাজনীতি, প্রতিযোগীদের দাম" value={topics} onChange={(e) => setTopics(e.target.value)} />
              </label>
              <button className={btnCls}>{saved ? "✓ সেভ হয়েছে" : "সেভ করুন"}</button>
            </form>
          )}

          <div className="space-y-4">
            <form onSubmit={addDoc} className="space-y-3 rounded-2xl bg-white p-6 ring-1 ring-slate-200">
              <h2 className="font-medium">ব্যবসার তথ্য (নলেজ বেস)</h2>
              <p className="text-xs text-slate-500">FAQ, নিয়মকানুন, ডেলিভারি, রিফান্ড পলিসি — যা কাস্টমাররা প্রায়ই জিজ্ঞেস করে, লিখে বা কপি করে দিন।</p>
              <input className={inputCls} placeholder="শিরোনাম (যেমন: ডেলিভারি ও পেমেন্ট)" value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} required />
              <textarea className={`${inputCls} h-40`} placeholder="তথ্য লিখুন..." value={doc.content} onChange={(e) => setDoc({ ...doc, content: e.target.value })} required />
              <button className={btnCls}>যোগ করুন</button>
            </form>
            <ul className="divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
              {docs.length === 0 && <li className="p-4 text-sm text-slate-400">এখনও কোনো তথ্য যোগ হয়নি</li>}
              {docs.map((d) => (
                <li key={d.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <span>📄 {d.title}</span>
                  <button className="text-xs text-red-600 hover:underline" onClick={() => removeDoc(d.id)}>মুছুন</button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Shell>
  );
}
