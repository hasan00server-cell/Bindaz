"use client";

import { useEffect, useState } from "react";
import { api, type CatalogItem } from "@/lib/api";
import { PageHeader, Shell, btnCls, btnGhostCls, inputCls } from "@/components/Shell";

const empty = { kind: "PRODUCT" as "PRODUCT" | "SERVICE", name: "", price: "", description: "", imageUrl: "", available: true };

export default function Catalog() {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = async () => setItems(await api<CatalogItem[]>("/catalog"));
  useEffect(() => {
    void load();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const body = {
      kind: form.kind,
      name: form.name.trim(),
      price: form.price === "" ? null : Number(form.price),
      description: form.description.trim(),
      imageUrl: form.imageUrl.trim() || null,
      available: form.available,
    };
    try {
      if (editing) await api(`/catalog/${editing}`, { method: "PUT", body });
      else await api("/catalog", { method: "POST", body });
      setForm(empty);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "সেভ হয়নি");
    }
  }

  function edit(i: CatalogItem) {
    setEditing(i.id);
    setForm({ kind: i.kind, name: i.name, price: i.price ?? "", description: i.description, imageUrl: i.imageUrl ?? "", available: i.available });
  }

  async function remove(id: string) {
    if (!confirm("এটা মুছে ফেলবেন?")) return;
    await api(`/catalog/${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <Shell>
      <div className="flex h-full flex-col">
        <PageHeader title="প্রোডাক্ট ও সার্ভিস" subtitle="এখানে যা যোগ করবেন, বট সেখান থেকেই দাম ও তথ্য বলবে।" />
        <div className="grid flex-1 grid-cols-[380px_1fr] gap-6 overflow-hidden p-8">
          <form onSubmit={save} className="space-y-3 self-start rounded-2xl bg-white p-6 ring-1 ring-slate-200">
            <h2 className="font-medium">{editing ? "এডিট করুন" : "নতুন যোগ করুন"}</h2>
            <div className="flex gap-2">
              {(["PRODUCT", "SERVICE"] as const).map((k) => (
                <button type="button" key={k} onClick={() => setForm({ ...form, kind: k })}
                  className={`flex-1 rounded-lg border px-3 py-2 text-sm ${form.kind === k ? "border-brand bg-brand-soft text-brand" : "border-slate-300"}`}>
                  {k === "PRODUCT" ? "প্রোডাক্ট" : "সার্ভিস"}
                </button>
              ))}
            </div>
            <input className={inputCls} placeholder="নাম (যেমন: দুবাই টুরিস্ট ভিসা)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <input className={inputCls} placeholder="দাম (টাকা) — খালি রাখলে 'দাম জানতে যোগাযোগ করুন'" type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            <textarea className={`${inputCls} h-28`} placeholder="বিবরণ: কী কী পাবে, কত দিন লাগে, কী কাগজ লাগবে..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <input className={inputCls} placeholder="ছবির লিংক (ঐচ্ছিক)" value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.available} onChange={(e) => setForm({ ...form, available: e.target.checked })} /> এখন পাওয়া যাচ্ছে
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button className={btnCls}>{editing ? "আপডেট" : "যোগ করুন"}</button>
              {editing && <button type="button" className={btnGhostCls} onClick={() => { setEditing(null); setForm(empty); }}>বাতিল</button>}
            </div>
          </form>

          <div className="overflow-y-auto">
            {items.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
                এখনও কিছু যোগ করা হয়নি। বাঁ দিকের ফর্ম থেকে প্রথম প্রোডাক্ট বা সার্ভিস যোগ করুন।
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {items.map((i) => (
                  <div key={i.id} className="flex gap-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                    {i.imageUrl ? <img src={i.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" /> : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-2xl">{i.kind === "PRODUCT" ? "📦" : "🧾"}</div>}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate font-medium">{i.name}</h3>
                        <span className="shrink-0 text-sm font-semibold text-brand">{i.price ? `৳${Number(i.price).toLocaleString("bn-BD")}` : "—"}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-500">{i.description}</p>
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        {!i.available && <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-700">স্টক নেই</span>}
                        <button className="text-brand hover:underline" onClick={() => edit(i)}>এডিট</button>
                        <button className="text-red-600 hover:underline" onClick={() => remove(i.id)}>মুছুন</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </Shell>
  );
}
