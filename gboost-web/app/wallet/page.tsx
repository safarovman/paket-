"use client";
import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { supabase, errText } from "@/lib/supabase";
import { useUser } from "@/components/UserProvider";
import { som, ago, num, toSom, OLMOS_RATE, PAY_METHODS, TELEGRAM_ADMIN, telegramLink } from "@/lib/uzdrop";
import { useDepositSettings, useTelegramBot } from "@/lib/useDeposit";
import LoginCta from "@/components/profile/LoginCta";
import CodeCard from "@/components/CodeCard";
import Icon from "@/components/Icon";
import PageHero from "@/components/PageHero";
import Olmos, { OlmosIcon } from "@/components/Olmos";

const PRESETS = [12, 30, 60, 120, 300]; // olmos

interface Dep { id: string; code: string | null; amount: number; method: string; status: string; created_at: string; }
interface Wd  { id: string; amount: number; card: string; status: string; created_at: string; }

const ST: Record<string, { t: string; c: string }> = {
  pending:  { t: "Kutilmoqda",   c: "bg-accent/15 text-accent" },
  approved: { t: "Tasdiqlandi",  c: "bg-win/15 text-win" },
  paid:     { t: "To'landi",     c: "bg-win/15 text-win" },
  rejected: { t: "Rad etildi",   c: "bg-lose/15 text-lose" },
};

const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;
const fmtInput = (n: number) => (n ? n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ") : "");

export default function WalletPage() {
  const { user, profile, loading, refresh } = useUser();
  const [tab, setTab] = useState<"in" | "out">("in");
  const [method, setMethod] = useState(PAY_METHODS[0].id);
  const [amount, setAmount] = useState(60);
  const [note, setNote] = useState("");
  const [wAmount, setWAmount] = useState(0);
  const [card, setCard] = useState("");
  const [deps, setDeps] = useState<Dep[]>([]);
  const [wds, setWds] = useState<Wd[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const bot = useTelegramBot();

  // Telegram bot orqali: so'rov yaratiladi va bot shu so'rov kodi bilan ochiladi
  const viaBot = async () => {
    setMsg(null);
    if (!bot) return;
    if (amount < 1) return setMsg({ ok: false, t: "Minimal summa 1 olmos" });
    setBusy(true);
    const { data, error } = await supabase.rpc("request_deposit", { p_amount: amount, p_method: "telegram", p_note: null });
    setBusy(false);
    if (error) return setMsg({ ok: false, t: errText(error) });
    load();
    const link = `https://t.me/${bot}?start=${encodeURIComponent(String(data))}`;
    setMsg({ ok: true, t: `So'rov ${data} yaratildi. Telegram ochilmasa, @${bot} botiga kiring va START bosing.` });
    window.location.href = link;
  };
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { settings: dep } = useDepositSettings();
  const DEPOSIT_CARD = dep?.card ?? "…";
  const DEPOSIT_CARD_OWNER = dep?.owner ?? "";
  const [payCode, setPayCode] = useState<{ code: string; amount: number } | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const [d, w] = await Promise.all([
      supabase.from("deposits").select("id,code,amount,method,status,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
      supabase.from("withdrawals").select("id,amount,card,status,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
    ]);
    setDeps((d.data as Dep[]) || []);
    setWds((w.data as Wd[]) || []);
  }, [user]);
  useEffect(() => { load(); }, [load]);

  const deposit = async () => {
    setMsg(null);
    if (amount < 1) return setMsg({ ok: false, t: "Minimal summa 1 olmos" });
    setBusy(true);
    const { data, error } = await supabase.rpc("request_deposit", { p_amount: amount, p_method: method, p_note: note || null });
    setBusy(false);
    if (error) return setMsg({ ok: false, t: errText(error) });
    setNote("");
    setPayCode({ code: data as string, amount });
    load();
  };

  const withdraw = async () => {
    setMsg(null);
    if (wAmount < 12) return setMsg({ ok: false, t: "Minimal yechish 12 olmos" });
    if (card.replace(/\D/g, "").length < 16) return setMsg({ ok: false, t: "Karta raqamini to'liq kiriting (16 raqam)" });
    setBusy(true);
    const { error } = await supabase.rpc("request_withdraw", { p_amount: wAmount, p_card: card.trim() });
    setBusy(false);
    if (error) return setMsg({ ok: false, t: errText(error) });
    setWAmount(0); setCard("");
    setMsg({ ok: true, t: "Yechish so'rovi qabul qilindi. Pul kartangizga tez orada o'tkaziladi." });
    await Promise.all([refresh(), load()]);
  };

  if (loading) return <div className="wrap py-20 text-center text-muted">Yuklanmoqda...</div>;
  if (!user) return <LoginCta text="Balansni to'ldirish uchun hisobingizga kiring." />;

  const cardFmt = (v: string) => v.replace(/\D/g, "").slice(0, 16).replace(/(.{4})/g, "$1 ").trim();

  return (
    <div className="wrap py-8 max-w-4xl animate-fade-in">
      {/* Balans — avatar olmos kartalarini ushlab turadi */}
      <PageHero pose="wallet" tone="gold" tag="Sizning balansingiz"
        title={<span className="text-accent text-3xl sm:text-5xl normal-case"><Olmos n={profile?.balance} icon="w-[.85em] h-[.85em]" /></span>}
        text={<>1 olmos = {num(OLMOS_RATE)} so&apos;m · olmoslar bilan akkaunt sotib olasiz va auksionda qatnashasiz</>} />
      <div className="mt-6" />

      {msg && (
        <div className={clsx("mb-4 rounded-xl px-4 py-3 text-sm font-bold animate-fade-in",
          msg.ok ? "bg-win/15 text-win" : "bg-lose/15 text-lose")}>{msg.t}</div>
      )}

      {(
        <div className="grid md:grid-cols-2 gap-4">
          <div className="panel p-5 space-y-4">
            <p className="label">Balansni to&apos;ldirish</p>
            <div>
              <label className="label">Necha olmos kerak?</label>
              <input className="input text-lg font-black" inputMode="numeric" value={fmtInput(amount)}
                onChange={e => setAmount(digits(e.target.value))} placeholder="60" />
              <p className="text-xs text-muted mt-1.5">
                To&apos;lov: <b className="text-accent">{toSom(amount)}</b> <span className="text-muted">· 1 olmos = {num(OLMOS_RATE)} so&apos;m</span>
              </p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {PRESETS.map(p => (
                  <button key={p} onClick={() => setAmount(p)}
                    className={clsx("chip !text-xs !py-1.5 !px-2.5 border gap-1",
                      amount === p ? "border-accent text-accent bg-accent/10" : "border-line text-muted hover:text-white")}>
                    <OlmosIcon className="w-3.5 h-3.5" />{fmtInput(p)}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-xl bg-bg border border-line p-4 text-center">
              <p className="text-xs text-muted">Sizning ID raqamingiz</p>
              <p className="text-3xl font-black text-accent">{profile?.public_id ?? "—"}</p>
            </div>
            {bot ? (
              <>
                <ol className="text-xs text-muted space-y-1.5 list-decimal pl-5">
                  <li>Tugmani bosing — <b className="text-white">@{bot}</b> boti ochiladi va karta raqamini beradi.</li>
                  <li>Aynan <b className="text-accent">{toSom(amount)}</b> o&apos;tkazing va chekni botga yuboring.</li>
                  <li>Admin chekni tekshirib tasdiqlagach, olmoslar balansingizga tushadi (bot o&apos;zi tasdiqlamaydi).</li>
                </ol>
                <button onClick={viaBot} disabled={busy || amount < 1} className="btn-accent w-full gap-2">
                  <Icon name="send" />{busy ? "…" : "Telegram bot orqali to'ldirish"}
                </button>
                <a href={telegramLink(`Balans to'ldirmoqchiman\nMening UzzDrop ID: ${profile?.public_id ?? ""}\nOlmos: ${som(amount)} (${toSom(amount)})`)}
                  target="_blank" rel="noopener noreferrer" className="block text-center text-xs text-muted hover:text-white">
                  Bot ishlamasa — <b>@{TELEGRAM_ADMIN}</b> ga yozing
                </a>
              </>
            ) : (
              <>
                <ol className="text-xs text-muted space-y-1.5 list-decimal pl-5">
                  <li>Tugmani bosing — Telegramda <b className="text-white">@{TELEGRAM_ADMIN}</b> ga ID va summa bilan xabar ochiladi.</li>
                  <li>Admin to&apos;lov uchun karta raqamini beradi. To&apos;lab, chekni yuboring.</li>
                  <li>Admin tasdiqlashi bilan olmoslar balansingizda ko&apos;rinadi.</li>
                </ol>
                <a href={telegramLink(`Balans to'ldirmoqchiman\nMening UzzDrop ID: ${profile?.public_id ?? ""}\nOlmos: ${som(amount)} (${toSom(amount)})`)}
                  target="_blank" rel="noopener noreferrer" className="btn-accent w-full">Telegramda adminga yozish</a>
              </>
            )}
            <p className="text-[11px] text-muted"><Icon name="alert" className="w-3.5 h-3.5 mr-1 text-accent" />Faqat UzzDrop boti yoki <b className="text-white">@{TELEGRAM_ADMIN}</b> bilan ishlang. Boshqa &quot;admin&quot;larga ishonmang — admin sizga birinchi yozmaydi.</p>
          </div>

          <div className="panel p-5 space-y-3">
            <p className="label">Avtomatik to&apos;lov</p>
            {PAY_METHODS.map(m => (
              <div key={m.id} className="flex items-center justify-between rounded-xl border border-line bg-bg px-4 py-3 opacity-70">
                <span className="font-extrabold">{m.name}</span>
                <span className="chip bg-accent/15 text-accent">Tez kunda</span>
              </div>
            ))}
            <p className="text-xs text-muted">Kartadan avtomatik to&apos;ldirish tez orada qo&apos;shiladi — to&apos;lov qilishingiz bilan olmoslar darhol balansga tushadi.</p>
          </div>

          <History title="To'ldirishlar tarixi" rows={deps.map(d => ({ id: d.id, a: d.amount, s: d.status, sub: `${d.method === "telegram" ? "Telegram (admin)" : PAY_METHODS.find(m => m.id === d.method)?.name ?? d.method} • ${ago(d.created_at)} oldin` }))} />
        </div>
      )}
      {payCode && (
        <div className="fixed inset-0 z-[60] bg-black/70 grid place-items-center p-4" onClick={() => setPayCode(null)}>
          <div className="panel p-6 max-w-sm w-full animate-fade-in max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <p className="font-black text-center mb-3">To&apos;ldirish so&apos;rovi: {som(payCode.amount)}</p>
            <CodeCard code={payCode.code} kind="deposit" amount={payCode.amount} />
            <button onClick={() => setPayCode(null)} className="btn-ghost w-full mt-3">Yopish</button>
          </div>
        </div>
      )}
    </div>
  );
}

function History({ title, rows }: { title: string; rows: { id: string; a: number; s: string; sub: string }[] }) {
  return (
    <div className="panel p-5 md:col-span-2">
      <p className="label mb-3">{title}</p>
      {rows.length === 0 ? <p className="text-sm text-muted">Hali so&apos;rovlar yo&apos;q.</p> : (
        <div className="divide-y divide-line">
          {rows.map(r => {
            const st = ST[r.s] ?? ST.pending;
            return (
              <div key={r.id} className="flex items-center gap-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <p className="font-black text-sm">{som(r.a)}</p>
                  <p className="text-xs text-muted truncate">{r.sub}</p>
                </div>
                <span className={clsx("chip", st.c)}>{st.t}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
