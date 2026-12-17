"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, setToken } from "@/lib/api";
import { btnCls, inputCls } from "@/components/Shell";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ token: string }>("/auth/login", { method: "POST", body: { email, password } });
      setToken(r.token);
      router.replace("/inbox");
    } catch (err) {
      setError(err instanceof Error ? err.message : "লগইন হয়নি");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <div>
          <h1 className="text-2xl font-semibold text-brand">Bindaz Chat</h1>
          <p className="mt-1 text-sm text-slate-500">আপনার অ্যাকাউন্টে লগইন করুন</p>
        </div>
        <label className="block text-sm font-medium">
          ইমেইল
          <input className={`${inputCls} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium">
          পাসওয়ার্ড
          <input className={`${inputCls} mt-1`} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className={`${btnCls} w-full`} disabled={busy}>{busy ? "অপেক্ষা করুন..." : "লগইন"}</button>
      </form>
    </div>
  );
}
