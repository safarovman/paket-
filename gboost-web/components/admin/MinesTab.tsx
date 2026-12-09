"use client";
import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { supabase, errText } from "@/lib/supabase";
import { num } from "@/lib/uzdrop";
import { uploadImage } from "@/lib/upload";

interface Dyn { enabled: boolean; low_players: number; low_edge: number; high_players: number; high_edge: number; window: number }
interface Cfg { enabled: boolean; rtp: number; min: number; max: number; max_win: number; min_bombs?: number; max_bombs?: number; dynamic?: Dyn }
interface Stats {
  games: number; active: number; players: number; bet: number; paid: number; wins: number; today_bet: number; today_paid: number;
  recent: { created_at: string; username: string | null; bet: number; bombs: number; status: string; payout: number; opened: number }[];
}

/** Admin: Bombalar o'yini — foyda statistikasi va sozlamalar */
export default function MinesTab() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const load = useCallback(async () => {
    const [s, c] = await Promise.all([
      supabase.rpc("admin_mines_stats"),
      supabase.from("site_settings").select("value").eq("key", "mines").maybeSingle(),
    ]);
    if (s.error) setMsg({ ok: false, t: errText(s.error) }); else setStats(s.data as Stats);
    if (c.data) setCfg(c.data.value as Cfg);
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!cfg) return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("admin_set_mines", {
      p_enabled: cfg.enabled, p_rtp: cfg.rtp, p_min: cfg.min, p_max: cfg.max, p_max_win: cfg.max_win, p_min_bombs: cfg.min_bombs ?? 3, p_max_bombs: cfg.max_bombs ?? 16,
    });
    setBusy(false);
    setMsg(error ? { ok: false, t: errText(error) } : { ok: true, t: "Saqlandi" });
    if (!error) load();
  };

  const profit = stats ? stats.bet - stats.paid : 0;
  const todayProfit = stats ? stats.today_bet - stats.today_paid : 0;
  const real = stats && stats.bet > 0 ? (stats.paid / stats.bet) * 100 : null;
  const set = (k: keyof Cfg, v: number | boolean) => setCfg(c => c && { ...c, [k]: v });
  const field = (label: string, k: keyof Cfg, hint?: string) => (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input font-black" inputMode="numeric" value={String(cfg?.[k] ?? "")}
        onChange={e => set(k, Number(e.target.value.replace(/\D/g, "")) || 0)} />
      {hint && <span className="text-[11px] text-muted">{hint}</span>}
    </label>
  );

  return (
    <div className="space-y-5">
      <HubImages />
      <p className="font-black uppercase pt-2">💣 Bombalar o&apos;yini</p>
      {cfg && <DynamicPanel cfg={cfg} onSaved={load} />}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { l: "Sof foyda (jeton)", v: profit, c: profit >= 0 ? "text-win" : "text-lose" },
          { l: "Bugungi foyda", v: todayProfit, c: todayProfit >= 0 ? "text-win" : "text-lose" },
          { l: "Tikilgan / to'langan", v: null, s: stats ? `${num(stats.bet)} / ${num(stats.paid)}` : "…" },
          { l: "O'yinlar · o'yinchilar", v: null, s: stats ? `${num(stats.games)} · ${num(stats.players)}` : "…" },
        ].map((x, i) => (
          <div key={i} className="panel p-4">
            <p className="text-[11px] text-muted uppercase font-bold">{x.l}</p>
            <p className={clsx("text-xl font-black mt-1", x.c)}>{x.v !== null ? `${x.v >= 0 ? "+" : ""}${num(x.v)}` : x.s}</p>
          </div>
        ))}
      </div>
      {real !== null && (
        <p className="text-xs text-muted">Haqiqiy qaytish: <b className="text-white">{real.toFixed(1)}%</b> (sozlangan: {Math.round((cfg?.rtp ?? 0) * 100)}%).
          Kam o&apos;yinda tasodif tufayli farq qiladi, o&apos;yinlar ko&apos;paygan sari sozlanganga yaqinlashadi. 1 jeton ≈ 3 olmos (almashtirish kursi).</p>
      )}

      {cfg && (
        <div className="panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <p className="font-black uppercase">Sozlamalar</p>
            <label className="flex items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={cfg.enabled} onChange={e => set("enabled", e.target.checked)} /> O&apos;yin yoqilgan
            </label>
          </div>
          <label className="block">
            <span className="label">{cfg.dynamic?.enabled ? "Qat'iy qaytish (faqat o'zgaruvchan foyda o'chirilganda ishlaydi)" : "Foydalanuvchiga qaytish"}: <b className="text-white">{Math.round(cfg.rtp * 100)}%</b> · bizning foyda: <b className="text-win">{100 - Math.round(cfg.rtp * 100)}%</b></span>
            <input type="range" min={70} max={98} value={Math.round(cfg.rtp * 100)} onChange={e => set("rtp", Number(e.target.value) / 100)} className="w-full accent-[#FFC83D]" />
            <span className="text-[11px] text-muted">Har tikilgan 100 jetondan o&apos;rtacha {Math.round(cfg.rtp * 100)} tasi qaytadi. Tavsiya: 88–92%. Juda past qilinsa koeffitsiyentlar kichrayib, o&apos;yinchilar qiziqmay qoladi.</span>
          </label>
          <div className="grid sm:grid-cols-5 gap-3">
            {field("Eng kam tikish", "min")}
            {field("Eng ko'p tikish", "max")}
            {field("Eng ko'p yutuq", "max_win", "Bir o'yinda, jeton")}
            {field("Eng kam bomba", "min_bombs", "3 dan kam bo'lsa birinchi katak tikishdan kam to'laydi")}
            {field("Eng ko'p bomba", "max_bombs", "Ko'p bomba = juda katta koeffitsient va katta tavakkal. Tavsiya: 15–16")}
          </div>
          <button onClick={save} disabled={busy} className="btn-accent">{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
          {msg && <p className={clsx("text-sm font-bold", msg.ok ? "text-win" : "text-lose")}>{msg.t}</p>}
        </div>
      )}

      <div className="panel p-5">
        <div className="flex items-center justify-between mb-3">
          <p className="font-black uppercase">Oxirgi o&apos;yinlar</p>
          <button onClick={load} className="btn-ghost !py-1.5 !px-3 text-xs">Yangilash</button>
        </div>
        {!stats?.recent.length ? <p className="text-sm text-muted">Hali o&apos;yinlar yo&apos;q.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] text-muted uppercase">
                <th className="py-1.5">Vaqt</th><th>O&apos;yinchi</th><th>Tikish</th><th>Bomba</th><th>Ochdi</th><th>Natija</th>
              </tr></thead>
              <tbody>
                {stats.recent.map((r, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="py-1.5 text-muted text-xs">{new Date(r.created_at).toLocaleString("uz-UZ", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="font-bold">{r.username || "—"}</td>
                    <td>{num(r.bet)}</td><td>{r.bombs}</td><td>{r.opened}</td>
                    <td className={clsx("font-black", r.status === "won" ? "text-lose" : r.status === "lost" ? "text-win" : "text-muted")}>
                      {r.status === "won" ? `−${num(r.payout - r.bet)} (yutdi)` : r.status === "lost" ? `+${num(r.bet)}` : "o'ynamoqda"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/** "O'yinlar" bo'limidagi kartalar rasmlari */
function HubImages() {
  const [hub, setHub] = useState<{ case_img: string | null; mines_img: string | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  useEffect(() => {
    supabase.from("site_settings").select("value").eq("key", "games_hub").maybeSingle()
      .then(({ data }) => setHub((data?.value as typeof hub) ?? { case_img: null, mines_img: null }));
  }, []);

  const save = async (next: NonNullable<typeof hub>) => {
    const { error } = await supabase.rpc("admin_set_games_hub", { p_case_img: next.case_img ?? "", p_mines_img: next.mines_img ?? "" });
    setMsg(error ? { ok: false, t: errText(error) } : { ok: true, t: "Rasm saqlandi" });
    if (!error) setHub(next);
  };
  const upload = async (k: "case_img" | "mines_img", f?: File | null) => {
    if (!f || !f.type.startsWith("image/") || !hub) return;
    setBusy(k); setMsg(null);
    try { await save({ ...hub, [k]: await uploadImage(f) }); } catch (e) { setMsg({ ok: false, t: errText(e) }); }
    setBusy(null);
  };

  if (!hub) return null;
  const slot = (k: "case_img" | "mines_img", title: string, def: string | null) => (
    <div className="rounded-xl bg-bg border border-line p-3 flex items-center gap-3">
      <div className="w-24 h-24 rounded-lg bg-panel border border-line flex items-center justify-center overflow-hidden shrink-0">
        {hub[k] || def ? <img src={(hub[k] || def)!} alt="" className="max-w-full max-h-full object-contain" /> : <span className="text-3xl">💣</span>}
      </div>
      <div className="space-y-1.5 min-w-0">
        <p className="font-black">{title}</p>
        <p className="text-[11px] text-muted">{hub[k] ? "O'z rasmingiz" : "Standart rasm"} · shaffof PNG tavsiya qilinadi</p>
        <div className="flex gap-2">
          <label className="btn-ghost !py-1.5 !px-3 text-xs cursor-pointer">
            {busy === k ? "Yuklanmoqda…" : "Rasm yuklash"}
            <input type="file" accept="image/*" className="hidden" onChange={e => upload(k, e.target.files?.[0])} />
          </label>
          {hub[k] && <button className="btn-ghost !py-1.5 !px-3 text-xs text-lose" onClick={() => save({ ...hub, [k]: null })}>Olib tashlash</button>}
        </div>
      </div>
    </div>
  );
  return (
    <div className="panel p-5 space-y-3">
      <p className="font-black uppercase">O&apos;yinlar bo&apos;limi — kartalar rasmi</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {slot("case_img", "Keyslar", "/mascot/spin.webp")}
        {slot("mines_img", "Bombalar", "/games/mines.webp")}
      </div>
      {msg && <p className={clsx("text-sm font-bold", msg.ok ? "text-win" : "text-lose")}>{msg.t}</p>}
    </div>
  );
}

/** O'yinchilar soniga qarab o'zgaruvchan foyda */
function DynamicPanel({ cfg, onSaved }: { cfg: Cfg; onSaved: () => void }) {
  const [d, setD] = useState<Dyn>(cfg.dynamic ?? { enabled: true, low_players: 3, low_edge: 10, high_players: 50, high_edge: 30, window: 10 });
  const [now, setNow] = useState<{ rtp: number; players: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const loadNow = useCallback(() => { supabase.rpc("mines_rtp").then(({ data }) => setNow(data as typeof now)); }, []);
  useEffect(() => { loadNow(); const t = setInterval(loadNow, 15000); return () => clearInterval(t); }, [loadNow]);

  const save = async () => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc("admin_set_mines_dynamic", {
      p_enabled: d.enabled, p_low_players: d.low_players, p_low_edge: d.low_edge,
      p_high_players: d.high_players, p_high_edge: d.high_edge, p_window: d.window,
    });
    setBusy(false);
    setMsg(error ? { ok: false, t: errText(error) } : { ok: true, t: "Saqlandi" });
    if (!error) { onSaved(); loadNow(); }
  };
  const n = (k: keyof Dyn, label: string, hint?: string) => (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input font-black" inputMode="numeric" value={String(d[k])}
        onChange={e => setD(x => ({ ...x, [k]: Number(e.target.value.replace(/[^\d]/g, "")) || 0 }))} />
      {hint && <span className="text-[11px] text-muted">{hint}</span>}
    </label>
  );
  // Misol jadvali
  const edgeAt = (p: number) => {
    const t = Math.min(1, Math.max(0, (p - d.low_players) / Math.max(1, d.high_players - d.low_players)));
    return d.low_edge + (d.high_edge - d.low_edge) * t;
  };
  const samples = Array.from(new Set([1, d.low_players, Math.round((d.low_players + d.high_players) / 2), d.high_players, d.high_players + 20])).sort((a, b) => a - b);
  const curEdge = now ? Math.round((1 - Number(now.rtp)) * 1000) / 10 : null;

  return (
    <div className="panel p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-black uppercase">O&apos;yinchilar soniga qarab foyda</p>
          <p className="text-xs text-muted">Ko&apos;p kishi o&apos;ynasa — foydamiz oshadi, kam kishi o&apos;ynasa — o&apos;yinchilarga ko&apos;proq qaytadi.</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-bold shrink-0">
          <input type="checkbox" checked={d.enabled} onChange={e => setD(x => ({ ...x, enabled: e.target.checked }))} /> Yoqilgan
        </label>
      </div>

      {now && (
        <div className="rounded-xl bg-bg border border-line px-4 py-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>Hozir o&apos;ynayapti: <b className="text-white">{now.players ?? "—"} kishi</b> <span className="text-muted text-xs">(so&apos;nggi {cfg.dynamic?.window ?? d.window} daqiqa)</span></span>
          <span>Joriy foydamiz: <b className="text-win">{curEdge}%</b></span>
          <span>O&apos;yinchilarga qaytish: <b className="text-white">{Math.round(Number(now.rtp) * 1000) / 10}%</b></span>
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {n("low_players", "Kam o'yinchi (kishi)", "shu va undan kam")}
        {n("low_edge", "Bunda foyda %")}
        {n("high_players", "Ko'p o'yinchi (kishi)", "shu va undan ko'p")}
        {n("high_edge", "Bunda foyda %")}
        {n("window", "Hisoblash oralig'i (daqiqa)", "shu vaqt ichida o'ynaganlar")}
      </div>

      <div className="flex flex-wrap gap-2">
        {samples.map(p => (
          <span key={p} className="chip bg-bg border border-line text-xs">{p} kishi → foyda <b className="text-win ml-1">{Math.round(edgeAt(p) * 10) / 10}%</b></span>
        ))}
      </div>
      {d.high_edge > 20 && (
        <p className="text-xs text-accent">Diqqat: foyda {d.high_edge}% bo&apos;lganda kam bombali o&apos;yinda birinchi kataklar tikilgan jetondan kam to&apos;laydi
          (masalan 3 bombada ×{(Math.round((1 - d.high_edge / 100) * 25 / 22 * 100) / 100).toFixed(2)}). Saytda bunday koeffitsiyentlar qizil rangda ko&apos;rinadi.</p>
      )}
      <p className="text-[11px] text-muted">Foiz har o&apos;yin boshlanganda belgilanadi va o&apos;sha o&apos;yin oxirigacha o&apos;zgarmaydi. O&apos;yinchi koeffitsiyentlarni boshlashdan oldin ko&apos;radi.</p>
      <button onClick={save} disabled={busy} className="btn-accent">{busy ? "Saqlanmoqda…" : "Saqlash"}</button>
      {msg && <p className={clsx("text-sm font-bold", msg.ok ? "text-win" : "text-lose")}>{msg.t}</p>}
    </div>
  );
}
