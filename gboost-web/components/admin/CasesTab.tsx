"use client";
import { useMemo, useState } from "react";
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
  const pAcc = avg ? Math.min(0.05, (c.account_share ?? 0.15) * c.price / avg) : 0;
  const ev = (1 - pAcc) * prizeEv + pAcc * avg;
  return { ev, rtp: c.price ? ev / c.price : 0, pAcc, avg };
}

export default function CasesTab({ cases, pool, busy, onSave, onSettings }: {
  cases: Case[]; pool: PoolRow[]; busy: boolean; onSave: (args: Record<string, unknown>) => Promise<boolean>;
  onSettings: (args: Record<string, unknown>) => Promise<boolean>;
}) {
  const [edit, setEdit] = useState<string | null>(null);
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
        {cases.length === 0 && <Empty text="Hali keys yo'q — o'ngdagi forma orqali yarating" />}
        {cases.map(c => {
          const s = stats[c.id] ?? { n: 0, total: 0, e: caseEconomy(c, []) };
          const edge = (1 - s.e.rtp) * 100;
          const min = c.min_accounts ?? 3;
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
                  <span>Akkaunt tushish ehtimoli: <b>{(s.e.pAcc * 100).toFixed(2)}%</b></span>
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
        <div><label className="label">Rasm URL</label><input className="input" value={f.image_url} onChange={e => setF({ ...f, image_url: e.target.value })} placeholder="https://…" /></div>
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
  const [min, setMin] = useState(String(c.min_accounts ?? 3));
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
      <div className="grid sm:grid-cols-3 gap-3">
        <div><label className="label">Kamida akkaunt (qulf)</label><input className="input" inputMode="numeric" value={min} onChange={e => setMin(e.target.value)} /></div>
        <div><label className="label">Akkauntlar ulushi, %</label><input className="input" inputMode="decimal" value={share} onChange={e => setShare(e.target.value)} /></div>
        <div><label className="label">Kunlik limit (bo&apos;sh = yo&apos;q)</label><input className="input" inputMode="numeric" value={limit} onChange={e => setLimit(e.target.value)} /></div>
      </div>
      <p className="text-xs text-muted">Akkauntlar ulushi — keys narxining qancha qismi akkaunt yutuqlariga ketadi (ehtimol 5% dan oshmaydi).
        Taxminiy qaytish: <b>{(preview.rtp * 100).toFixed(0)}%</b> • sayt foydasi ≈ <b className={preview.rtp <= 1 ? "text-win" : "text-lose"}>{((1 - preview.rtp) * 100).toFixed(0)}%</b></p>
      <button disabled={busy || prizes.length === 0} className="btn-accent w-full" onClick={() => onSave({
        p_case: c.id, p_prizes: prizes, p_min_accounts: Number(min) || 3,
        p_account_share: (Number(share) || 0) / 100, p_daily_limit: Number(limit) || 0,
      })}>Sovrinlarni saqlash</button>
    </div>
  );
}
