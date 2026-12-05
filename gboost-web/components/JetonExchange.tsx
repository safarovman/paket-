"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase, errText } from "@/lib/supabase";
import { useUser } from "@/components/UserProvider";
import { num } from "@/lib/uzdrop";
import Olmos, { Jeton, JetonIcon } from "@/components/Olmos";

export interface ExchangeCfg { rate: number; min: number; enabled: boolean }

export function useExchangeCfg() {
  const [cfg, setCfg] = useState<ExchangeCfg | null>(null);
  useEffect(() => {
    supabase.from("site_settings").select("value").eq("key", "jeton_exchange").maybeSingle()
      .then(({ data }) => setCfg((data?.value as ExchangeCfg) ?? null));
  }, []);
  return cfg;
}

/** Jetonni olmosga almashtirish kartasi */
export default function JetonExchange() {
  const { user, profile, refresh } = useUser();
  const cfg = useExchangeCfg();
  const have = profile?.jetons ?? 0;
  const [amt, setAmt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  useEffect(() => { setAmt(have); }, [have]);

  if (!user || !cfg) return null;
  const get = Math.floor(amt * cfg.rate);
  const can = cfg.enabled && amt >= cfg.min && amt <= have && get >= 1;

  const go = async () => {
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc("exchange_jetons", { p_amount: amt });
    setBusy(false);
    if (error) { setMsg({ ok: false, t: errText(error) }); return; }
    setMsg({ ok: true, t: `+${num((data as { olmos: number }).olmos)} olmos balansingizga tushdi` });
    refresh();
  };

  return (
    <div id="jeton" className="panel p-5 space-y-3 scroll-mt-24">
      <div className="flex items-center justify-between gap-3">
        <p className="label !mb-0">Jetonlarni almashtirish</p>
        <span className="font-black text-[#F5D58A]"><Jeton n={have} icon="w-5 h-5" /></span>
      </div>
      {!cfg.enabled ? (
        <p className="text-sm text-muted">Olmosga almashtirish vaqtincha o&apos;chirilgan. Jetonlarni <Link href="/market" className="text-accent font-bold">bozordagi akkauntlarga</Link> almashtirishingiz mumkin.</p>
      ) : (
        <>
          <p className="text-xs text-muted">Kurs: <b className="text-white">1 jeton = {num(cfg.rate)} olmos</b> · kamida {num(cfg.min)} jeton.
            Yoki jetonlarni <Link href="/market" className="text-accent font-bold">akkauntlarga</Link> almashtiring (1 jeton ≈ 5 olmoslik akkaunt qiymati).</p>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <JetonIcon className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2" />
              <input className="input !pl-10 font-black" inputMode="numeric" value={amt || ""}
                onChange={e => setAmt(Math.min(have, Number(e.target.value.replace(/\D/g, "")) || 0))} placeholder="0" />
            </div>
            <button type="button" className="btn-ghost !py-2.5 !px-3 text-xs" onClick={() => setAmt(have)}>Hammasi</button>
          </div>
          <div className="rounded-xl bg-bg border border-line px-4 py-3 flex items-center justify-between">
            <span className="text-sm text-muted">Olasiz:</span>
            <span className="text-xl font-black text-accent"><Olmos n={get} icon="w-5 h-5" /></span>
          </div>
          <button disabled={busy || !can} onClick={go} className="btn-accent w-full">
            {busy ? "Almashtirilmoqda…" : have < cfg.min ? `Kamida ${num(cfg.min)} jeton kerak` : "Olmosga almashtirish"}
          </button>
        </>
      )}
      {msg && <p className={`text-sm font-bold ${msg.ok ? "text-win" : "text-lose"}`}>{msg.t}</p>}
    </div>
  );
}
