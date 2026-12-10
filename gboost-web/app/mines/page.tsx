"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { supabase, errText } from "@/lib/supabase";
import { useUser } from "@/components/UserProvider";
import { floor1, num } from "@/lib/uzdrop";
import DecInput from "@/components/DecInput";
import PageHero from "@/components/PageHero";
import { Jeton, JetonIcon } from "@/components/Olmos";
import { setSoundOn, sfxBoom, sfxCash, sfxGem, soundOn, unlockAudio } from "@/lib/caseSound";

interface Cfg { enabled: boolean; rtp: number; min: number; max: number; max_win: number; min_bombs?: number; max_bombs?: number }
interface Game {
  id: string; bet: number; bombs: number; opened: number[]; status: "active" | "won" | "lost"; payout: number;
  rtp?: number; mult: number; next_mult: number | null; mines: number[] | null; jetons: number; boom?: number;
}
interface Recent { username: string | null; bet: number; bombs: number; status: string; payout: number; mult: number }

/** Server bilan bir xil formula (faqat ko'rsatish uchun; hisob serverda) */
function mult(bombs: number, k: number, rtp: number) {
  if (k <= 0) return 0;
  let m = rtp;
  for (let i = 0; i < k; i++) m *= (25 - i) / (25 - bombs - i);
  m = Math.max(m, 1 + 0.01 * (k - 1)); // 1 dan kichik x yo'q (serverdagi mines_mult bilan bir xil)
  return Math.round(m * 10000) / 10000;
}
const fx = (m: number) => (m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2));

/** Xavfsiz katak — saytimiz jetoni */
function Gem({ dim }: { dim?: boolean }) {
  return (
    <img src="/olmos/jeton-96.webp" alt="" draggable={false}
      className={clsx("w-[66%] h-[66%] object-contain select-none transition-all",
        dim ? "opacity-30 grayscale-[.4]" : "drop-shadow-[0_0_14px_rgba(255,200,61,.75)] animate-pop")} />
  );
}
function Bomb({ dim, hot }: { dim?: boolean; hot?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={clsx("w-[62%] h-[62%]", dim ? "opacity-45" : "drop-shadow-[0_0_16px_rgba(255,77,106,.9)]", hot && "animate-pop")}>
      <circle cx="21" cy="28" r="14" fill="#1A1414" stroke="#FF4D6A" strokeWidth="2" />
      <circle cx="16" cy="23" r="4" fill="#fff" fillOpacity=".18" />
      <path d="M30 17l4-4" stroke="#C9B48A" strokeWidth="3" strokeLinecap="round" />
      <path d="M34 13c1-3 4-5 7-4" stroke="#C9B48A" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="41" cy="8" r="3" fill="#FFC83D" />
    </svg>
  );
}

export default function MinesPage() {
  const { user, profile, refresh, loading } = useUser();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [bet, setBet] = useState(10);
  const [bombs, setBombs] = useState(3);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [sound, setSound] = useState(true);
  const [shake, setShake] = useState(false);
  const [liveRtp, setLiveRtp] = useState<number | null>(null);

  const loadRecent = useCallback(() => {
    supabase.rpc("mines_recent").then(({ data }) => setRecent((data as Recent[]) || []));
  }, []);

  useEffect(() => {
    setSound(soundOn());
    supabase.from("site_settings").select("value").eq("key", "mines").maybeSingle().then(({ data }) => {
      const c = data?.value as Cfg | undefined;
      if (c) { setCfg(c); setBombs(b => Math.min(c.max_bombs ?? 24, Math.max(c.min_bombs ?? 1, b))); setBet(b => Math.min(Math.max(c.min, b), c.max)); }
    });
    loadRecent();
  }, [loadRecent]);

  // Joriy qaytish foizi (o'yinchilar soniga qarab o'zgaradi) — koeffitsiyentlar jadvali uchun
  const loadRtp = useCallback(() => {
    supabase.rpc("mines_rtp").then(({ data }) => { const r = (data as { rtp?: number } | null)?.rtp; if (r) setLiveRtp(Number(r)); });
  }, []);
  useEffect(() => { loadRtp(); const t = setInterval(loadRtp, 20000); return () => clearInterval(t); }, [loadRtp]);

  useEffect(() => {
    if (!user) return;
    supabase.rpc("mines_state").then(({ data }) => { if (data) { const g = data as Game; setGame(g); if (g.status === "active") { setBombs(g.bombs); setBet(g.bet); } } });
  }, [user]);

  const active = game?.status === "active";
  const have = active ? (game?.jetons ?? 0) : (profile?.jetons ?? 0);
  const minB = cfg?.min_bombs ?? 1;
  const maxB = Math.max(minB, cfg?.max_bombs ?? 24);
  const rtp = active && game?.rtp ? Number(game.rtp) : (liveRtp ?? cfg?.rtp ?? 0.9);
  // Faol o'yin bo'lmasa bomba sonini sozlamadagi oraliqda ushlab turamiz
  useEffect(() => { if (!active) setBombs(b => Math.min(maxB, Math.max(minB, b))); }, [active, minB, maxB]);
  // Koeffitsiyentlar: yutuq chegarasi (max_win) dan oshganini ko'rsatmaymiz — chegaraga yetganda o'yin o'zi tugaydi
  const ladderBet = active ? game!.bet : bet;
  const capMult = cfg?.max_win && ladderBet > 0 ? cfg.max_win / ladderBet : Infinity;
  const ladder = useMemo(() => {
    const out: number[] = [];
    for (let k = 1; k <= 25 - bombs; k++) {
      const m = mult(bombs, k, rtp);
      if (m >= capMult) { out.push(Math.floor(capMult * 100) / 100); break; }
      out.push(m);
    }
    return out;
  }, [bombs, rtp, capMult]);
  const openedN = game?.opened.length ?? 0;
  const curMult = active ? game!.mult : 0;
  const cashNow = active ? Math.min(cfg?.max_win ?? Infinity, floor1(game!.bet * game!.mult)) : 0;

  const call = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) { setErr(errText(error)); return null; }
    return data as Game;
  };

  const start = async () => {
    unlockAudio(); loadRtp();
    const g = await call("mines_start", { p_bet: bet, p_bombs: bombs });
    if (g) { setGame(g); refresh(); }
  };

  const open = async (cell: number) => {
    if (!active || busy || game!.opened.includes(cell)) return;
    unlockAudio();
    const g = await call("mines_open", { p_game: game!.id, p_cell: cell });
    if (!g) return;
    setGame(g);
    if (g.status === "lost") {
      sfxBoom(); setShake(true); setTimeout(() => setShake(false), 600);
      refresh(); loadRecent();
    } else {
      sfxGem(g.opened.length - 1);
      if (g.status === "won") { setTimeout(sfxCash, 150); refresh(); loadRecent(); }
    }
  };

  const cashout = async () => {
    const g = await call("mines_cashout", { p_game: game!.id });
    if (g) { setGame(g); sfxCash(); refresh(); loadRecent(); }
  };

  const toggleSound = () => { const v = !sound; setSound(v); setSoundOn(v); };

  const cell = (i: number) => {
    const opened = game?.opened.includes(i);
    const isMine = game?.mines?.includes(i);
    const finished = game && game.status !== "active";
    const boom = game?.status === "lost" && game.opened[game.opened.length - 1] === i;
    let inner: React.ReactNode = null;
    if (opened && !isMine) inner = <Gem />;
    else if (boom) inner = <Bomb hot />;
    else if (finished && isMine) inner = <Bomb dim />;
    else if (finished) inner = <Gem dim />;
    return (
      <button key={i} disabled={!active || busy || opened} onClick={() => open(i)}
        className={clsx("relative aspect-square rounded-xl border flex items-center justify-center transition-all duration-200",
          boom ? "bg-[#3A0A12] border-lose shadow-[0_0_30px_rgba(255,77,106,.6)]"
            : opened ? "bg-[#2A1E08] border-accent/70 shadow-[inset_0_0_20px_rgba(255,200,61,.25)]"
            : finished ? "bg-panel/60 border-line"
            : active ? "bg-gradient-to-b from-[#241818] to-[#140D0D] border-line hover:border-accent/60 hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(255,200,61,.15)] cursor-pointer"
            : "bg-gradient-to-b from-[#1C1414] to-[#110B0B] border-line")}>
        {inner}
      </button>
    );
  };

  const actionBtn = !user ? (
            <Link href="/login" className="btn-accent w-full text-center block">{loading ? "…" : "O'ynash uchun kiring"}</Link>
          ) : active ? (
            <button onClick={cashout} disabled={busy || openedN === 0}
              className="btn-accent w-full !py-3.5 text-base flex flex-col items-center leading-tight">
              {openedN === 0 ? "Katak oching" : <>
                <span>Olish ×{fx(curMult)}</span>
                <span className="text-xs opacity-80 font-bold">{num(cashNow)} jeton</span>
              </>}
            </button>
          ) : (
            <button onClick={start} disabled={busy || !cfg || bet < (cfg?.min ?? 1) || bet > (cfg?.max ?? 0) || bet > have}
              className="btn-accent w-full !py-3.5 text-base">
              {bet > have ? "Jetonlar yetarli emas" : busy ? "…" : "O'yinni boshlash"}
            </button>
          );

  if (cfg && !cfg.enabled) return (
    <div className="wrap py-10"><div className="panel p-8 text-center text-muted">Bombalar o&apos;yini vaqtincha o&apos;chirilgan.</div></div>
  );

  return (
    <div className="wrap py-6 space-y-6">
      <Link href="/games" className="text-sm text-muted hover:text-white">← Barcha o&apos;yinlar</Link>
      <PageHero pose="spin" tone="red" tag="Bombalar" title={<>Bombalardan qoching — <span className="text-accent">jetonni ko&apos;paytiring</span></>}
        text={<>Jeton tiking, bombalar sonini tanlang va kataklarni oching. Har jeton yutuqni oshiradi — bomba chiqsa tikilgan jeton yonadi.</>} />

      <div className="grid lg:grid-cols-[320px_1fr] gap-5 items-start">
        {/* Boshqaruv */}
        <div className="panel p-5 space-y-4 order-2 lg:order-1 min-w-0">
          <div className="flex items-center justify-between">
            <p className="label !mb-0">Sizda</p>
            <span className="font-black text-[#F5D58A]"><Jeton n={have} icon="w-5 h-5" /></span>
          </div>

          <div>
            <p className="label">Tikish (jeton)</p>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <JetonIcon className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2" />
                <DecInput className="input !pl-10 font-black" disabled={active} value={bet} onChange={setBet} />
              </div>
              <button type="button" disabled={active} className="btn-ghost !px-3 !py-2.5 text-xs" onClick={() => setBet(b => Math.max(cfg?.min ?? 1, floor1(b / 2)))}>½</button>
              <button type="button" disabled={active} className="btn-ghost !px-3 !py-2.5 text-xs" onClick={() => setBet(b => Math.min(cfg?.max ?? 1000, have, b * 2))}>×2</button>
            </div>
            {cfg && <p className="text-[11px] text-muted mt-1">{num(cfg.min)} – {num(cfg.max)} jeton</p>}
          </div>

          <div>
            <p className="label">Bombalar soni: <b className="text-white">{bombs}</b></p>
            <div className="grid grid-cols-5 gap-1.5">
              {Array.from(new Set([3, 5, 10, 15, maxB])).filter(n => n >= minB && n <= maxB).map(n => (
                <button key={n} type="button" disabled={active} onClick={() => setBombs(n)}
                  className={clsx("rounded-lg py-2 text-sm font-black border transition-colors",
                    bombs === n ? "bg-lose/20 border-lose text-white" : "bg-bg border-line text-muted hover:text-white")}>{n}</button>
              ))}
            </div>
            <input type="range" min={minB} max={maxB} value={bombs} disabled={active} onChange={e => setBombs(Number(e.target.value))}
              className="w-full mt-2 accent-[#FF4D6A]" />
          </div>

          <div className="hidden lg:block">{actionBtn}</div>
          {user && bet > have && !active && (
            <p className="text-xs text-muted">Jetonlar <Link href="/case" className="text-accent font-bold">keyslardan</Link> tushadi.</p>
          )}
          {err && <p className="text-sm font-bold text-lose">{err}</p>}

          <button type="button" onClick={toggleSound} className="text-xs text-muted hover:text-white">{sound ? "🔊 Ovoz yoqilgan" : "🔇 Ovoz o'chiq"}</button>
        </div>

        {/* Maydon */}
        <div className="order-1 lg:order-2 space-y-3 min-w-0">
          {/* Koeffitsiyentlar */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {ladder.map((m, i) => (
              <span key={i} className={clsx("shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-black border",
                active && i + 1 === openedN ? "bg-accent text-[#1B1400] border-accent"
                  : active && i + 1 === openedN + 1 ? "border-accent/70 text-accent bg-accent/10"
                  : i + 1 <= openedN && active ? "border-line text-white/40"
                  : m < 1 ? "border-line text-lose/70 bg-panel" : "border-line text-muted bg-panel")}>
                ×{fx(m)}{i === ladder.length - 1 && m < mult(bombs, i + 1, rtp) && " MAX"}
              </span>
            ))}
          </div>

          <div className={clsx("panel p-3 sm:p-5 relative", shake && "animate-shake")}>
            <div className="grid grid-cols-5 gap-2 sm:gap-3 max-w-[520px] mx-auto">
              {Array.from({ length: 25 }, (_, i) => cell(i))}
            </div>

            {game && game.status !== "active" && (
              <div className="mt-4 text-center animate-fade-in">
                {game.status === "won" ? (
                  <p className="text-lg font-black text-win">+{num(game.payout)} jeton yutdingiz! <span className="text-accent">×{fx(game.mult)}</span></p>
                ) : (
                  <p className="text-lg font-black text-lose">Bomba! {num(game.bet)} jeton yondi</p>
                )}
                <p className="text-xs text-muted mt-1">Bombalar qayerda bo&apos;lgani ko&apos;rsatildi. Yana o&apos;ynash uchun &quot;O&apos;yinni boshlash&quot;ni bosing.</p>
              </div>
            )}
            <div className="lg:hidden mt-4">{actionBtn}</div>
            {!game && <p className="mt-4 text-center text-sm text-muted">Tikishni va bombalar sonini tanlab, o&apos;yinni boshlang.</p>}
            {active && game!.next_mult && (
              <p className="mt-4 text-center text-sm text-muted">Keyingi jeton: <b className="text-accent">×{fx(game!.next_mult)}</b> · {num(floor1(game!.bet * game!.next_mult))} jeton</p>
            )}
          </div>
        </div>
      </div>

      {/* Qoidalar va oxirgi o'yinlar */}
      <div className="grid md:grid-cols-2 gap-5">
        <div className="panel p-5 space-y-2 text-sm text-muted">
          <p className="font-black text-white uppercase">Qanday o&apos;ynaladi</p>
          <p>1. Jeton miqdorini va bombalar sonini ({minB}–{maxB}) tanlang. Bombalar qancha ko&apos;p bo&apos;lsa, har jeton shuncha qimmat.</p>
          <p>2. Kataklarni bittalab oching. Jeton chiqsa — koeffitsiyent oshadi, istalgan payt &quot;Olish&quot;ni bosib yutuqni olasiz.</p>
          <p>3. Bomba chiqsa — tikilgan jeton yonadi va barcha bombalar joyi ko&apos;rsatiladi.</p>
          <p className="text-xs">Bombalar joyi o&apos;yin boshida serverda tasodifiy tanlanadi va o&apos;yin tugaguncha hech kimga ko&apos;rinmaydi. Bir o&apos;yinda eng ko&apos;p yutuq: {num(cfg?.max_win ?? 0)} jeton.</p>
        </div>
        <div className="panel p-5">
          <p className="font-black uppercase mb-3">Oxirgi o&apos;yinlar</p>
          {recent.length === 0 ? <p className="text-sm text-muted">Hali o&apos;yinlar yo&apos;q — birinchi bo&apos;ling!</p> : (
            <div className="space-y-1.5">
              {recent.slice(0, 10).map((r, i) => (
                <div key={i} className="flex items-center justify-between text-sm rounded-lg bg-bg border border-line px-3 py-2">
                  <span className="truncate max-w-[40%] font-bold">{r.username || "O'yinchi"}</span>
                  <span className="text-xs text-muted">{r.bombs} bomba</span>
                  {r.status === "won"
                    ? <span className="font-black text-win">×{fx(r.mult)} · +{num(r.payout)}</span>
                    : <span className="font-black text-lose">−{num(r.bet)}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
