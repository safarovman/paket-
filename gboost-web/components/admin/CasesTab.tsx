"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase, errText } from "@/lib/supabase";
import { uploadImage } from "@/lib/upload";
import { GAMES, JETON_RATE, game, som, type Case, type CasePrize } from "@/lib/uzdrop";
import { Empty, num, type PoolRow } from "./shared";

const emptyCase = { id: "", name: "", game: GAMES[0].id, price: "", image_url: "", color: "#7C5CFF", sort: "0", active: true };

const DEFAULT_PRIZES: CasePrize[] = [
  { k: "olmos", n: 1, w: 25 }, { k: "olmos", n: 3, w: 12 }, { k: "jeton", n: 1, w: 18 }, { k: "jeton", n: 2, w: 16 },
  { k: "jeton", n: 4, w: 14 }, { k: "jeton", n: 7, w: 9 }, { k: "jeton", n: 12, w: 4.5 }, { k: "jeton", n: 30, w: 1.5 },
];

/** Keysning taxminiy iqtisodi: o'yinchiga qaytish (olmosda, 1 jeton ≈ JETON_RATE olmos) */
export function caseEconomy(c: Case, poolPrices: number[]) {
  const prizes = c.prizes?.length ? c.prizes : DEFAULT_PRIZES;
  const scale = c.price / 30;
  const W = prizes.reduce((s, p) => s + p.w, 0) || 1;
  const prizeEv = prizes.reduce((s, p) => s + p.w * Math.max(1, Math.round(p.n * scale)) * (p.k === "jeton" ? JETON_RATE : 1), 0) / W;
  const avg = poolPrices.length ? poolPrices.reduce((a, b) => a + b, 0) / poolPrices.length : 0;
  // Akkaunt faqat maqsad bajarilganda tushadi
  const pAcc = !avg || !c.goal ? 0 : Math.min(1, c.price / c.goal);
  const ev = (1 - pAcc) * prizeEv + pAcc * avg;
  return { ev, rtp: c.price ? ev / c.price : 0, pAcc, avg };
}

export default function CasesTab({ cases, pool, busy, onSave, onSettings, onGoal, onRefresh }: {
  cases: Case[]; pool: PoolRow[]; busy: boolean; onSave: (args: Record<string, unknown>) => Promise<boolean>;
  onSettings: (args: Record<string, unknown>) => Promise<boolean>;
  onGoal: (args: Record<string, unknown>) => Promise<boolean>; onRefresh: () => Promise<void>;
}) {
  const [edit, setEdit] = useState<string | null>(null);
  const [money, setMoney] = useState<Record<string, CaseStats>>({});
  const loadMoney = useCallback(async () => {
    const { data } = await supabase.rpc("admin_case_stats");
    setMoney((data ?? {}) as Record<string, CaseStats>);
  }, []);
  useEffect(() => { loadMoney(); }, [loadMoney, pool]);
  const totals = Object.values(money).reduce((t, m) => {
    const x = profitOf(m); return { spent: t.spent + m.spent, profit: t.profit + x.profit, spins: t.spins + m.spins };
  }, { spent: 0, profit: 0, spins: 0 });
  const [f, setF] = useState(emptyCase);
  const stats = useMemo(() => {
    const m: Record<string, { n: number; total: number; e: ReturnType<typeof caseEconomy> }> = {};
    for (const c of cases) {
      const prices = pool.filter(p => p.case_id === c.id).map(p => p.price);
      m[c.id] = { n: prices.length, total: prices.reduce((s, i) => s + i, 0), e: caseEconomy(c, prices) };
    }
    return m;
  }, [cases, pool]);

  const save = async () => {
    const ok = await onSave({
      p_id: f.id || null, p_name: f.name, p_game: f.game, p_price: num(f.price), p_image_url: f.image_url,
      p_color: f.color, p_sort: num(f.sort) ?? 0, p_active: f.active,
    });
    if (ok) setF(emptyCase);
  };

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-6">
      <div className="space-y-3">
        {cases.length > 0 && (
          <div className="panel p-4 grid grid-cols-3 gap-3 text-center">
            <div><p className="text-xs text-muted">Jami spinlar</p><p className="font-black text-lg">{totals.spins}</p></div>
            <div><p className="text-xs text-muted">Keyslar oqizdi</p><p className="font-black text-lg">{som(totals.spent)}</p></div>
            <div><p className="text-xs text-muted">Sof foyda</p>
              <p className={`font-black text-lg ${totals.profit >= 0 ? "text-win" : "text-lose"}`}>{som(Math.round(totals.profit))}</p></div>
          </div>
        )}
        {cases.length === 0 && <Empty text="Hali keys yo'q — o'ngdagi forma orqali yarating" />}
        {cases.map(c => {
          const s = stats[c.id] ?? { n: 0, total: 0, e: caseEconomy(c, []) };
          const edge = (1 - s.e.rtp) * 100;
          const min = c.min_accounts ?? 1;
          return (
            <div key={c.id} className="panel p-4" style={{ boxShadow: `inset 4px 0 0 ${c.color}` }}>
            <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-extrabold">{c.name}</p>
                  {!c.active && <span className="chip bg-lose/15 text-lose">O&apos;chiq</span>}
                  {s.n < min
                    ? <span className="chip bg-lose/15 text-lose">Qulf: {s.n}/{min} akkaunt</span>
                    : <span className="chip bg-win/15 text-win">Ochiq: {s.n}/{min}</span>}
                </div>
                <p className="text-xs text-muted">{game(c.game).icon} {game(c.game).name} • narx <b className="text-accent">{som(c.price)}</b></p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs mt-2">
                  <span>Akkauntlar qiymati: <b>{som(s.total)}</b></span>
                  <span>{c.goal ? <>Akkaunt: <b>har {Math.ceil(c.goal / c.price)}-spinda</b></> : <span className="text-lose">Maqsad yo&apos;q — akkaunt tushmaydi</span>}</span>
                  <span>O&apos;rtacha qaytish: <b>{(s.e.rtp * 100).toFixed(0)}%</b></span>
                  <span className={edge >= 0 ? "text-win" : "text-lose"}>
                    Sayt foydasi ≈ <b>{edge.toFixed(0)}%</b>{edge < 0 && " ⚠️ zarar!"}
                  </span>
                  {c.daily_limit ? <span>Kunlik limit: <b>{c.daily_limit}</b></span> : null}
                </div>
              </div>
              <button className="btn-ghost !py-2" onClick={() => setEdit(edit === c.id ? null : c.id)}>Sovrinlar</button>
              <button className="btn-ghost !py-2" onClick={() => setF({
                id: c.id, name: c.name, game: c.game, price: String(c.price), image_url: c.image_url ?? "",
                color: c.color, sort: String(c.sort), active: c.active,
              })}>Tahrirlash</button>
            </div>
            <MoneyRow m={money[c.id]} />
            <GoalBox c={c} m={money[c.id]} pool={pool.filter(p => p.case_id === c.id)} busy={busy} onDone={onRefresh}
              onGoal={async v => { const ok = await onGoal({ p_case: c.id, p_goal: v }); if (ok) loadMoney(); return ok; }} />
            {edit === c.id && <SettingsEditor c={c} busy={busy} onSave={async a => { const ok = await onSettings(a); if (ok) setEdit(null); return ok; }} />}
            </div>
          );
        })}
      </div>

      <div className="panel p-5 space-y-3 h-fit lg:sticky lg:top-24">
        <p className="font-extrabold uppercase text-sm">{f.id ? "Keysni tahrirlash" : "Yangi keys"}</p>
        <div><label className="label">Nomi</label><input className="input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div><label className="label">O&apos;yin</label>
          <select className="input" value={f.game} onChange={e => setF({ ...f, game: e.target.value })}>
            {GAMES.map(g => <option key={g.id} value={g.id}>{g.icon} {g.name}</option>)}
          </select></div>
        <div><label className="label">Narxi (olmos)</label><input className="input" inputMode="numeric" value={f.price} onChange={e => setF({ ...f, price: e.target.value })} /></div>
        <CaseImage value={f.image_url} onChange={v => setF(x => ({ ...x, image_url: v }))} />
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Rang</label><input type="color" className="input !p-1 h-11" value={f.color} onChange={e => setF({ ...f, color: e.target.value })} /></div>
          <div><label className="label">Tartib</label><input className="input" inputMode="numeric" value={f.sort} onChange={e => setF({ ...f, sort: e.target.value })} /></div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} /> Faol</label>
        <div className="flex gap-2">
          <button disabled={busy || !f.name || !num(f.price)} className="btn-accent flex-1" onClick={save}>Saqlash</button>
          {f.id && <button className="btn-ghost" onClick={() => setF(emptyCase)}>Bekor</button>}
        </div>
      </div>
    </div>
  );
}


function SettingsEditor({ c, busy, onSave }: { c: Case; busy: boolean; onSave: (a: Record<string, unknown>) => Promise<boolean> }) {
  const [rows, setRows] = useState<{ k: CasePrize["k"]; n: string; w: string }[]>(
    (c.prizes?.length ? c.prizes : DEFAULT_PRIZES).map(p => ({ k: p.k, n: String(p.n), w: String(p.w) })));
  const [min, setMin] = useState(String(c.min_accounts ?? 1));
  const [share, setShare] = useState(String(Math.round((c.account_share ?? 0.15) * 100)));
  const [limit, setLimit] = useState(c.daily_limit ? String(c.daily_limit) : "");
  const prizes = rows.map(r => ({ k: r.k, n: Number(r.n), w: Number(r.w) })).filter(p => p.n > 0 && p.w > 0);
  const W = prizes.reduce((s, p) => s + p.w, 0) || 1;
  const scale = c.price / 30;
  const preview = caseEconomy({ ...c, prizes, account_share: Number(share) / 100 }, []);
  const set = (i: number, k: "k" | "n" | "w", v: string) => setRows(rows.map((r, j) => j === i ? { ...r, [k]: v } : r));

  return (
    <div className="mt-4 pt-4 border-t border-line space-y-3">
      <p className="text-xs text-muted">Miqdor 30 olmoslik keys uchun yoziladi, keys narxiga qarab avtomatik ko&apos;paytiriladi (bu keysda ×{scale.toFixed(2)}).
        Olmos sovrini kamida 1 — butun son.</p>
      <div className="space-y-2">
        {rows.map((r, i) => {
          const amt = Math.max(1, Math.round(Number(r.n) * scale));
          return (
            <div key={i} className="grid grid-cols-[110px_1fr_1fr_auto] gap-2 items-center text-sm">
              <select className="input !py-2" value={r.k} onChange={e => set(i, "k", e.target.value)}>
                <option value="olmos">Olmos</option><option value="jeton">Jeton</option>
              </select>
              <input className="input !py-2" inputMode="decimal" value={r.n} onChange={e => set(i, "n", e.target.value)} placeholder="Miqdor" />
              <div className="flex items-center gap-2">
                <input className="input !py-2" inputMode="decimal" value={r.w} onChange={e => set(i, "w", e.target.value)} placeholder="Og'irlik" />
                <span className="text-xs text-muted whitespace-nowrap w-28">{amt} {r.k} • {((Number(r.w) || 0) / W * 100).toFixed(1)}%</span>
              </div>
              <button className="btn-ghost !py-2 !px-3" onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
            </div>
          );
        })}
        <button className="btn-ghost !py-1.5 text-xs" onClick={() => setRows([...rows, { k: "jeton", n: "1", w: "5" }])}>+ Sovrin qo&apos;shish</button>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div><label className="label">Kamida akkaunt (qulf)</label><input className="input" inputMode="numeric" value={min} onChange={e => setMin(e.target.value)} /></div>
        <div><label className="label">Kunlik limit (bo&apos;sh = yo&apos;q)</label><input className="input" inputMode="numeric" value={limit} onChange={e => setLimit(e.target.value)} /></div>
      </div>
      <p className="text-xs text-muted">Akkaunt faqat 🎯 Maqsad bajarilganda tushadi.
        Taxminiy qaytish: <b>{(preview.rtp * 100).toFixed(0)}%</b> • sayt foydasi ≈ <b className={preview.rtp <= 1 ? "text-win" : "text-lose"}>{((1 - preview.rtp) * 100).toFixed(0)}%</b></p>
      <button disabled={busy || prizes.length === 0} className="btn-accent w-full" onClick={() => onSave({
        p_case: c.id, p_prizes: prizes, p_min_accounts: Number(min) || 1,
        p_account_share: (Number(share) || 0) / 100, p_daily_limit: Number(limit) || 0,
      })}>Sovrinlarni saqlash</button>
    </div>
  );
}

interface CaseStats {
  spins: number; spent: number; olmos_out: number; jetons_out: number; accounts_out: number; accounts_n: number;
  round_spins: number; round_players: number; progress: number; goal: number | null;
}
const profitOf = (m: CaseStats) => {
  const out = m.olmos_out + m.jetons_out * JETON_RATE + m.accounts_out;
  return { out, profit: m.spent - out };
};

function MoneyRow({ m }: { m?: CaseStats }) {
  if (!m) return null;
  const { profit } = profitOf(m);
  return (
    <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
      <Stat k="Spinlar" v={String(m.spins)} />
      <Stat k="Oqizdi (tushum)" v={som(m.spent)} />
      <Stat k="Olmos berildi" v={som(m.olmos_out)} />
      <Stat k="Jeton / akkaunt" v={`${m.jetons_out} jeton • ${m.accounts_n} ta (${som(m.accounts_out)})`} />
      <Stat k="Sof foyda" v={som(Math.round(profit))} cls={profit >= 0 ? "text-win" : "text-lose"} />
    </div>
  );
}
function Stat({ k, v, cls = "" }: { k: string; v: string; cls?: string }) {
  return <div className="rounded-lg bg-white/5 px-3 py-2"><p className="text-muted">{k}</p><p className={`font-extrabold ${cls}`}>{v}</p></div>;
}

function GoalBox({ c, m, pool, busy, onGoal, onDone }: {
  c: Case; m?: CaseStats; pool: PoolRow[]; busy: boolean; onGoal: (v: number) => Promise<boolean>; onDone: () => Promise<void>;
}) {
  const [goal, setGoal] = useState(c.goal ? String(c.goal) : "");
  const [acc, setAcc] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const progress = m?.progress ?? c.goal_progress ?? 0;
  const g = Number(goal) || 0;
  const pct = c.goal ? Math.min(100, progress / c.goal * 100) : 0;

  const give = async () => {
    const a = pool.find(p => p.id === acc);
    if (!a || !confirm(`"${a.title}" akkaunti shu raundda spin qilganlardan tasodifiy bittasiga beriladi. Davom etasizmi?`)) return;
    setWorking(true);
    const { data, error } = await supabase.rpc("admin_case_giveaway", { p_case: c.id, p_account: acc });
    setWorking(false);
    if (error) { setMsg("❌ " + errText(error)); return; }
    const w = data as { username: string | null; public_id: number };
    setMsg(`✅ G'olib: ${w.username ?? "foydalanuvchi"} (ID ${w.public_id})`);
    setAcc("");
    await onDone();
  };

  return (
    <div className="mt-3 grid md:grid-cols-2 gap-3">
      <div className="rounded-xl border border-line p-3 space-y-2">
        <p className="font-extrabold text-sm">🎯 Maqsad</p>
        <p className="text-xs text-muted">Keys shuncha olmos oqizganda akkaunt o&apos;sha spinni qilgan odamga tushadi (faqat bittasiga).
          Maqsad qo&apos;yilmasa akkaunt umuman tushmaydi (faqat olmos/jeton).</p>
        <div className="flex gap-2">
          <input className="input !py-2" inputMode="numeric" placeholder="masalan 1000" value={goal} onChange={e => setGoal(e.target.value.replace(/\D/g, ""))} />
          <button disabled={busy} className="btn-accent !py-2 whitespace-nowrap" onClick={() => onGoal(g)}>{g ? "Qo'yish" : "O'chirish"}</button>
        </div>
        {g > 0 && <p className="text-xs text-muted">≈ har {Math.ceil(g / c.price)}-spinda akkaunt tushadi</p>}
        {c.goal ? (
          <div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-accent" style={{ width: `${pct}%` }} /></div>
            <p className="text-xs mt-1">{som(progress)} / {som(c.goal)} • qoldi {som(Math.max(0, c.goal - progress))}</p>
          </div>
        ) : <p className="text-xs">Maqsad qo&apos;yilmagan • oxirgi akkauntdan beri {som(progress)} oqdi</p>}
      </div>
      <div className="rounded-xl border border-line p-3 space-y-2">
        <p className="font-extrabold text-sm">🎁 Tasodifiy o&apos;yinchiga berish</p>
        <p className="text-xs text-muted">Shu raundda {m?.round_spins ?? 0} ta spin, {m?.round_players ?? 0} ta o&apos;yinchi.
          Har bir spin — 1 imkoniyat. Bosilganda faqat bitta odam yutadi.</p>
        <select className="input !py-2" value={acc} onChange={e => setAcc(e.target.value)}>
          <option value="">Akkauntni tanlang…</option>
          {pool.map(p => <option key={p.id} value={p.id}>{p.title} — {som(p.price)}</option>)}
        </select>
        <button disabled={busy || working || !acc || !(m?.round_spins)} className="btn-accent w-full !py-2" onClick={give}>
          Tasodifiy o&apos;yinchiga berish</button>
        {msg && <p className="text-xs">{msg}</p>}
      </div>
    </div>
  );
}

function CaseImage({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [up, setUp] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const send = async (file?: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    setUp(true); setErr(null);
    try { onChange(await uploadImage(file)); } catch (e) { setErr(errText(e)); }
    setUp(false);
  };
  // Ctrl+V — buferdagi rasmni yuklash
  useEffect(() => {
    const h = (e: ClipboardEvent) => {
      const it = Array.from(e.clipboardData?.items ?? []).find(i => i.type.startsWith("image/"));
      if (it) { e.preventDefault(); send(it.getAsFile()); }
    };
    window.addEventListener("paste", h);
    return () => window.removeEventListener("paste", h);
  });
  return (
    <div>
      <label className="label">Rasm</label>
      <div className="flex items-center gap-3">
        <div className="w-20 h-20 rounded-xl bg-white/5 border border-line flex items-center justify-center overflow-hidden shrink-0">
          {value ? <img src={value} alt="" className="w-full h-full object-contain" /> : <span className="text-[10px] text-muted text-center px-1">rasm yo&apos;q</span>}
        </div>
        <div className="flex-1 space-y-2">
          <label className={`btn-ghost !py-2 w-full text-center cursor-pointer block ${up ? "opacity-60 pointer-events-none" : ""}`}>
            {up ? "Yuklanmoqda…" : value ? "Rasmni almashtirish" : "Rasm yuklash"}
            <input type="file" accept="image/*" className="hidden" onChange={e => { send(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {value && <button type="button" className="text-xs text-lose" onClick={() => onChange("")}>Rasmni olib tashlash</button>}
        </div>
      </div>
      <p className="text-[11px] text-muted mt-1">Yoki Ctrl+V bilan rasmni joylang. Shaffof fonli PNG eng chiroyli chiqadi.</p>
      {err && <p className="text-xs text-lose mt-1">{err}</p>}
    </div>
  );
}
