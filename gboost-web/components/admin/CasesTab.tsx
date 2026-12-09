"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase, errText } from "@/lib/supabase";
import { uploadImage } from "@/lib/upload";
import { ART_GAMES, MIN_CASE_ITEMS, casePreset } from "@/lib/casePresets";
import { GAMES, JETON_RATE, RISKS, casePrizes, game, som, type Case, type CasePrize, type Risk } from "@/lib/uzdrop";
import { Empty, num, type AdminOpt, type PoolRow, type Rpc } from "./shared";
import AddAccountTab from "./AddAccountTab";

/** Akkaunt qo'shish formasi uchun kerakli narsalar (admin sahifasidan) */
export interface AddProps { admins: AdminOpt[]; me: string; myTelegram: string | null; rpc: Rpc; after: (ok: boolean, text: string) => Promise<void> }

const emptyCase = { id: "", name: "", game: GAMES[0].id, price: "", image_url: "", color: "#7C5CFF", sort: "0", active: true };

const DEFAULT_PRIZES: CasePrize[] = [
  { k: "olmos", n: 3, w: 15 }, { k: "jeton", n: 2, w: 30 }, { k: "jeton", n: 3, w: 30 }, { k: "jeton", n: 4, w: 20 }, { k: "jeton", n: 6, w: 5 },
];

/** Sovrin jadvalining o'rtacha qaytishi (olmosda, 1 jeton ≈ JETON_RATE olmos) */
export function prizeEv(prizes: CasePrize[], price: number) {
  const scale = price / 30;
  const W = prizes.reduce((s, p) => s + p.w, 0) || 1;
  // ×1.1 — buyum n…n×1.4 oraliqda tushadi, o'rtachasi n×1.1 (open_case: 1 + 0.4·u³)
  return 1.1 * prizes.reduce((s, p) => s + p.w * (p.k === "jeton" ? Math.max(0.1, Math.round(p.n * scale * 10) / 10) * JETON_RATE : Math.max(1, Math.round(p.n * scale))), 0) / W;
}

/** Keysning taxminiy iqtisodi (har daraja uchun) */
export function caseEconomy(c: Case, poolPrices: number[]) {
  const avg = poolPrices.length ? poolPrices.reduce((a, b) => a + b, 0) / poolPrices.length : 0;
  // Akkaunt faqat maqsad bajarilganda tushadi
  // (maqsad sof foyda bo'yicha: har spinda o'rtacha narx − sovrin qiymati qo'shiladi)
  let pAcc = 0;
  const levels = RISKS.map(r => {
    const pr = r.id === "low" ? (c.prizes?.length ? c.prizes : DEFAULT_PRIZES) : casePrizes(c, r.id);
    if (!pr.length) return null;
    const pe = prizeEv(pr, c.price);
    const p = !avg || !c.goal || pe >= c.price ? 0 : Math.min(1, (c.price - pe) / c.goal);
    if (r.id === "low") pAcc = p;
    const ev = (1 - p) * pe + p * avg;
    return { id: r.id, name: r.name, rtp: c.price ? ev / c.price : 0 };
  }).filter(Boolean) as { id: Risk; name: string; rtp: number }[];
  const rtp = levels.reduce((s, l) => s + l.rtp, 0) / (levels.length || 1);
  return { rtp, levels, pAcc, avg };
}

export default function CasesTab({ cases, pool, busy, onSave, onSettings, onGoal, onRefresh, add }: {
  cases: Case[]; pool: PoolRow[]; busy: boolean; onSave: (args: Record<string, unknown>) => Promise<boolean>; add: AddProps;
  onSettings: (args: Record<string, unknown>) => Promise<boolean>;
  onGoal: (args: Record<string, unknown>) => Promise<boolean>; onRefresh: () => Promise<void>;
}) {
  const [edit, setEdit] = useState<string | null>(null);
  const [adding, setAdding] = useState<Case | null>(null);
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
        <ExchangeSettings />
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
                  <span>{c.goal ? <>Akkaunt: <b>har {som(c.goal)} sof foydada</b></> : <span className="text-lose">Maqsad yo&apos;q — akkaunt tushmaydi</span>}</span>
                  <span>Qaytish: {s.e.levels.map(l => <b key={l.id} className="mr-1.5">{l.name} {(l.rtp * 100).toFixed(0)}%</b>)}</span>
                  <span className={edge >= 0 ? "text-win" : "text-lose"}>
                    Sayt foydasi ≈ <b>{edge.toFixed(0)}%</b>{edge < 0 && " ⚠️ zarar!"}
                  </span>
                  {c.daily_limit ? <span>Kunlik limit: <b>{c.daily_limit}</b></span> : null}
                </div>
              </div>
              <button className="btn-accent !py-2" onClick={() => setAdding(c)}>+ Akkaunt qo&apos;shish</button>
              <button className="btn-ghost !py-2" onClick={() => setEdit(edit === c.id ? null : c.id)}>{edit === c.id ? "Yopish" : "Sovrinlar va foizlar"}</button>
              <button className="btn-ghost !py-2" onClick={() => setF({
                id: c.id, name: c.name, game: c.game, price: String(c.price), image_url: c.image_url ?? "",
                color: c.color, sort: String(c.sort), active: c.active,
              })}>Tahrirlash</button>
            </div>
            <CaseAccounts items={pool.filter(p => p.case_id === c.id)} onAdd={() => setAdding(c)} />
            <MoneyRow m={money[c.id]} />
            <GoalBox c={c} m={money[c.id]} pool={pool.filter(p => p.case_id === c.id)} busy={busy} onDone={onRefresh}
              onGoal={async v => { const ok = await onGoal({ p_case: c.id, p_goal: v }); if (ok) loadMoney(); return ok; }} />
            {edit === c.id && <SettingsEditor c={c} busy={busy} onSave={async a => { const ok = await onSettings(a); if (ok) setEdit(null); return ok; }} />}
            </div>
          );
        })}
      </div>

      {adding && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm overflow-y-auto p-3 sm:p-6" onClick={() => setAdding(null)}>
          <div className="max-w-3xl mx-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <p className="font-black uppercase">🎰 {adding.name} — akkaunt qo&apos;shish</p>
              <button className="btn-ghost !py-2" onClick={() => setAdding(null)}>Yopish ✕</button>
            </div>
            <p className="text-xs text-muted mb-3">Akkaunt to&apos;g&apos;ridan-to&apos;g&apos;ri shu keysga (saytning o&apos;z akkaunti sifatida) qo&apos;shiladi. Bir nechtasini ketma-ket qo&apos;shishingiz mumkin.</p>
            <AddAccountTab key={adding.id} cases={cases} fixedCase={adding.id} busy={busy} {...add} />
          </div>
        </div>
      )}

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
        {!f.id && <p className="text-[11px] text-muted">Saqlagandan keyin keys chap tomonda chiqadi: u yerdan akkaunt qo&apos;shasiz, sovrinlar/foizlarni va maqsadni sozlaysiz.</p>}
      </div>
    </div>
  );
}


type Row = { k: CasePrize["k"]; amt: string; pct: string; name: string; img: string; r?: number };
const toRows = (pr: CasePrize[], price: number): Row[] => {
  const W = pr.reduce((t, p) => t + p.w, 0) || 1;
  return pr.map(p => ({ k: p.k, amt: String(p.k === "jeton" ? Math.max(0.1, Math.round(p.n * price / 30 * 10) / 10) : Math.max(1, Math.round(p.n * price / 30))), pct: String(+(p.w / W * 100).toFixed(2)), name: p.name ?? "", img: p.img ?? "", r: p.r }));
};
const fromRows = (rows: Row[], price: number): CasePrize[] =>
  rows.map(r => ({ k: r.k, n: +(Number(r.amt) * 30 / price).toFixed(4), w: Number(r.pct),
    ...(r.name.trim() ? { name: r.name.trim() } : {}), ...(r.img ? { img: r.img } : {}), ...(r.r !== undefined ? { r: r.r } : {}) }))
      .filter(p => p.n > 0 && p.w > 0);

function SettingsEditor({ c, busy, onSave }: { c: Case; busy: boolean; onSave: (a: Record<string, unknown>) => Promise<boolean> }) {
  const [lvl, setLvl] = useState<Risk>("low");
  const [rows, setRows] = useState<Record<Risk, Row[]>>(() => ({
    low: toRows(c.prizes?.length ? c.prizes : DEFAULT_PRIZES, c.price),
    mid: toRows(casePrizes(c, "mid"), c.price),
    high: toRows(casePrizes(c, "high"), c.price),
  }));
  const [min, setMin] = useState(String(c.min_accounts ?? 1));
  const [limit, setLimit] = useState(c.daily_limit ? String(c.daily_limit) : "");
  const cur = rows[lvl];
  const sum = cur.reduce((t, r) => t + (Number(r.pct) || 0), 0);
  const set = (i: number, k: keyof Row, v: string) => setRows({ ...rows, [lvl]: cur.map((r, j) => j === i ? { ...r, [k]: v } : r) });
  const rtpOf = (l: Risk) => { const pr = fromRows(rows[l], c.price); return pr.length ? prizeEv(pr, c.price) / c.price : null; };
  const sums = (l: Risk) => rows[l].reduce((t, r) => t + (Number(r.pct) || 0), 0);
  const loss = (["low", "mid", "high"] as Risk[]).filter(l => (rtpOf(l) ?? 0) > 1);
  const bad = (["low", "mid", "high"] as Risk[]).filter(l => rows[l].length && Math.abs(sums(l) - 100) > 0.05);
  // Keysdagi har xil buyumlar soni (uchala daraja birgalikda) — kamida MIN_CASE_ITEMS
  const distinct = new Set((["low", "mid", "high"] as Risk[]).flatMap(l => rows[l].map(r => r.img || r.name.trim() || `${r.k}:${r.amt}`))).size;
  const few = distinct < MIN_CASE_ITEMS;
  const [presetGame, setPresetGame] = useState<string>((ART_GAMES as readonly string[]).includes(c.game) ? c.game : "pubg");
  const fillPreset = () => {
    if (!confirm("Barcha darajalardagi sovrinlar o'yin buyumlari (14 ta, rasm va nom bilan) bilan almashtiriladi. Davom etasizmi?")) return;
    const pr = casePreset(presetGame);
    setRows({ low: toRows(pr.low, c.price), mid: toRows(pr.mid, c.price), high: toRows(pr.high, c.price) });
  };

  return (
    <div className="mt-4 pt-4 border-t border-line space-y-3">
      <p className="text-xs text-muted">Har bir xavf darajasining o&apos;z sovrinlari bor. Foydalanuvchi keys sahifasida darajani tanlaydi.
        Miqdor — aynan shu keysda tushadigan son (olmos butun, kamida 1). Foizlar yig&apos;indisi 100% bo&apos;lishi kerak.</p>
      <div className="rounded-xl border border-accent/40 bg-accent/5 p-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold">🎨 Tayyor o&apos;yin buyumlari (14 ta, rasm bilan, qaytish ≈46%):</span>
        <select className="input !py-1.5 !w-auto text-xs" value={presetGame} onChange={e => setPresetGame(e.target.value)}>
          {ART_GAMES.map(g => <option key={g} value={g}>{g === "pubg" ? "PUBG" : g === "freefire" ? "Free Fire" : g === "cs2" ? "CS2" : "Standoff 2"}</option>)}
        </select>
        <button type="button" className="btn-accent !py-1.5 !px-3 text-xs" onClick={fillPreset}>To&apos;ldirish</button>
      </div>
      <div className="flex gap-2">
        {RISKS.map(r => {
          const rt = rtpOf(r.id);
          return (
            <button key={r.id} onClick={() => setLvl(r.id)}
              className={`flex-1 rounded-xl border px-3 py-2 text-left ${lvl === r.id ? "border-accent bg-accent/10" : "border-line"}`}>
              <p className="font-extrabold text-sm">{r.name}</p>
              <p className="text-[11px] text-muted">{rt === null ? "o'chiq" : `qaytish ${(rt * 100).toFixed(0)}% • foyda ${((1 - rt) * 100).toFixed(0)}%`}</p>
            </button>
          );
        })}
      </div>
      {lvl !== "low" && cur.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-4 text-center text-sm">
          <p className="text-muted mb-2">Bu daraja o&apos;chiq — saytda ko&apos;rinmaydi.</p>
          <button className="btn-ghost !py-2" onClick={() => setRows({ ...rows, [lvl]: toRows(rows.low.length ? fromRows(rows.low, c.price) : DEFAULT_PRIZES, c.price) })}>
            Yoqish (Past darajadan nusxa)</button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-[100px_1fr_1fr_auto] gap-2 text-[11px] text-muted px-1"><span>Tur</span><span>Miqdor</span><span>Tushish foizi, %</span><span /></div>
          {cur.map((r, i) => (
            <div key={i} className="rounded-xl border border-line p-2 space-y-2">
            <div className="grid grid-cols-[100px_1fr_1fr_auto] gap-2 items-center text-sm">
              <select className="input !py-2" value={r.k} onChange={e => set(i, "k", e.target.value)}>
                <option value="olmos">Olmos</option><option value="jeton">Jeton</option>
              </select>
              <input className="input !py-2" inputMode="decimal" value={r.amt} onChange={e => set(i, "amt", (e.target.value.replace(",", ".").replace(/[^\d.]/g, "").match(/^\d*(\.\d?)?/) ?? [""])[0])} placeholder="Miqdor" />
              <input className="input !py-2" inputMode="decimal" value={r.pct} onChange={e => set(i, "pct", e.target.value.replace(",", "."))} placeholder="%" />
              <button className="btn-ghost !py-2 !px-3" onClick={() => setRows({ ...rows, [lvl]: cur.filter((_, j) => j !== i) })}>×</button>
            </div>
            <div className="grid grid-cols-[auto_1fr] gap-2 items-center">
              <PrizeImage value={r.img} onChange={v => setRows(x => ({ ...x, [lvl]: x[lvl].map((q, j) => j === i ? { ...q, img: v } : q) }))} />
              <input className="input !py-2 text-sm" value={r.name} onChange={e => set(i, "name", e.target.value)} placeholder="Ko'rinish nomi (ixtiyoriy), masalan: Oltin pichoq" />
            </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-ghost !py-1.5 text-xs" onClick={() => setRows({ ...rows, [lvl]: [...cur, { k: "jeton", amt: "1", pct: "0", name: "", img: "" }] })}>+ Sovrin qo&apos;shish</button>
            {lvl !== "low" && <button className="btn-ghost !py-1.5 text-xs text-lose" onClick={() => setRows({ ...rows, [lvl]: [] })}>Darajani o&apos;chirish</button>}
            <span className={`ml-auto text-xs font-bold ${Math.abs(sum - 100) > 0.05 ? "text-lose" : "text-win"}`}>Jami: {+sum.toFixed(2)}% · {cur.length} ta</span>
          </div>
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <div><label className="label">Kamida akkaunt (qulf)</label><input className="input" inputMode="numeric" value={min} onChange={e => setMin(e.target.value)} /></div>
        <div><label className="label">Kunlik limit (bo&apos;sh = yo&apos;q)</label><input className="input" inputMode="numeric" value={limit} onChange={e => setLimit(e.target.value)} /></div>
      </div>
      <p className="text-xs text-muted">Akkaunt faqat 🎯 Maqsad bajarilganda tushadi (barcha darajalarda bir xil). Qaytish hisobida 1 jeton = {JETON_RATE} olmos.</p>
      {few && <p className="text-xs text-lose font-bold">Keysda kamida {MIN_CASE_ITEMS} ta har xil buyum bo&apos;lishi kerak (uchala daraja birgalikda), hozir {distinct} ta.</p>}
      {bad.length > 0 && <p className="text-xs text-lose font-bold">Foizlar yig&apos;indisi 100% emas: {bad.map(l => RISKS.find(r => r.id === l)!.name).join(", ")}</p>}
      {loss.length > 0 && <p className="text-xs text-lose font-bold">⚠️ Zarar: {loss.map(l => RISKS.find(r => r.id === l)!.name).join(", ")} darajada o&apos;yinchiga keys narxidan ko&apos;p qaytadi — sayt pul yo&apos;qotadi!</p>}
      <button disabled={busy || !rows.low.length || bad.length > 0 || few} className="btn-accent w-full" onClick={() => (!loss.length || confirm("Diqqat: bu sozlamada sayt zarar ko'radi (o'yinchiga keys narxidan ko'p qaytadi). Baribir saqlaysizmi?")) && onSave({
        p_case: c.id, p_prizes: fromRows(rows.low, c.price), p_min_accounts: Number(min) || 1,
        p_account_share: c.account_share ?? 0.15, p_daily_limit: Number(limit) || 0,
        p_risk_prizes: { mid: fromRows(rows.mid, c.price), high: fromRows(rows.high, c.price) },
      })}>Sovrinlarni saqlash</button>
    </div>
  );
}

function CaseAccounts({ items, onAdd }: { items: PoolRow[]; onAdd: () => void }) {
  return (
    <div className="mt-3">
      <p className="text-xs text-muted mb-1.5">Keys ichidagi akkauntlar ({items.length})</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {items.map(a => (
          <div key={a.id} className="shrink-0 w-28 rounded-lg bg-white/5 border border-line overflow-hidden">
            <div className="h-16 bg-black/40">{a.image_url ? <img src={a.image_url} alt="" className="w-full h-full object-cover" /> : null}</div>
            <p className="text-[11px] font-bold px-1.5 pt-1 truncate">{a.title}</p>
            <p className="text-[11px] text-accent px-1.5 pb-1">{som(a.price)}</p>
          </div>
        ))}
        <button onClick={onAdd} className="shrink-0 w-28 h-[98px] rounded-lg border border-dashed border-line text-xs text-muted hover:text-white hover:border-accent">+ Akkaunt</button>
      </div>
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
        <p className="text-xs text-muted">Keysning SOF FOYDASI (tushgan olmos minus berilgan olmos/jeton, 1 jeton = 1 olmos) shu songa yetganda akkaunt o&apos;sha spinni qilgan odamga tushadi (faqat bittasiga). Katta sovrin tushsa progress kamayadi.
          Maqsad qo&apos;yilmasa akkaunt umuman tushmaydi (faqat olmos/jeton).</p>
        <div className="flex gap-2">
          <input className="input !py-2" inputMode="numeric" placeholder="masalan 1000" value={goal} onChange={e => setGoal(e.target.value.replace(/\D/g, ""))} />
          <button disabled={busy} className="btn-accent !py-2 whitespace-nowrap" onClick={() => onGoal(g)}>{g ? "Qo'yish" : "O'chirish"}</button>
        </div>
        {g > 0 && <p className="text-xs text-muted">Akkaunt tushishidan oldin sayt kamida {som(g)} foyda qiladi</p>}
        {c.goal ? (
          <div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-accent" style={{ width: `${Math.max(0, pct)}%` }} /></div>
            <p className="text-xs mt-1">{progress < 0 ? <b className="text-lose">{som(progress)} (katta sovrinlar berilgan)</b> : som(progress)} / {som(c.goal)} • qoldi {som(Math.max(0, c.goal - progress))}</p>
          </div>
        ) : <p className="text-xs">Maqsad qo&apos;yilmagan • oxirgi akkauntdan beri sof foyda {som(progress)}</p>}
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

function ExchangeSettings() {
  const [rate, setRate] = useState(""); const [min, setMin] = useState(""); const [on, setOn] = useState(true);
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from("site_settings").select("value").eq("key", "jeton_exchange").maybeSingle().then(({ data }) => {
      const v = data?.value as { rate: number; min: number; enabled: boolean } | undefined;
      if (v) { setRate(String(v.rate)); setMin(String(v.min)); setOn(v.enabled); }
    });
  }, []);
  const save = async () => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("admin_set_jeton_exchange", { p_rate: Number(rate), p_min: Number(min) || 0.1, p_enabled: on });
    setBusy(false); setMsg(error ? "❌ " + errText(error) : "✅ Saqlandi");
  };
  const r = Number(rate) || 0;
  return (
    <div className="panel p-4 space-y-2">
      <p className="font-extrabold text-sm">💱 Jetonni olmosga almashtirish</p>
      <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_auto_auto] gap-2 items-end">
        <div><label className="label">1 jeton = ? olmos</label><input className="input !py-2" inputMode="decimal" value={rate} onChange={e => setRate(e.target.value.replace(",", "."))} /></div>
        <div><label className="label">Kamida, jeton</label><input className="input !py-2" inputMode="decimal" value={min} onChange={e => setMin(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} /></div>
        <label className="flex items-center gap-2 text-sm h-10"><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> Yoqilgan</label>
        <button disabled={busy || !r} className="btn-accent !py-2" onClick={save}>Saqlash</button>
      </div>
      <p className="text-[11px] text-muted">Sovrinlar foydasi 1 jeton = {JETON_RATE} olmos deb hisoblangan.
        {r > JETON_RATE ? <b className="text-lose"> Kurs {JETON_RATE} dan yuqori — keyslar zararga ishlashi mumkin!</b>
          : r < JETON_RATE ? " Kurs pastroq bo'lsa, o'yinchilar jetonni ko'proq akkauntga almashtiradi — bu sayt uchun foydaliroq." : ""}
        {msg && <b className="ml-2">{msg}</b>}</p>
    </div>
  );
}

function PrizeImage({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [up, setUp] = useState(false);
  return (
    <label title="Sovrin rasmi (shaffof PNG)" className={`relative w-12 h-12 rounded-lg border border-dashed border-line bg-white/5 grid place-items-center cursor-pointer overflow-hidden ${up ? "opacity-50" : ""}`}>
      {value ? <img src={value} alt="" className="w-full h-full object-contain" /> : <span className="text-[10px] text-muted text-center leading-tight">{up ? "…" : "+ rasm"}</span>}
      <input type="file" accept="image/*" className="hidden" onChange={async e => {
        const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
        setUp(true); try { onChange(await uploadImage(f)); } catch (err) { alert(errText(err)); } setUp(false);
      }} />
      {value && <button type="button" className="absolute top-0 right-0 bg-black/70 text-[10px] px-1" onClick={e => { e.preventDefault(); onChange(""); }}>×</button>}
    </label>
  );
}
