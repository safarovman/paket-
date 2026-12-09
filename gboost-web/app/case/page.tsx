"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { supabase, errText } from "@/lib/supabase";
import { useUser } from "@/components/UserProvider";
import { ITEM_TIERS, RISKS, SPIN_ENABLED, casePrizes, game, num, rarity, som, type Account, type Case, type CasePrize, type Risk } from "@/lib/uzdrop";
import AccountCard from "@/components/AccountCard";
import CaseArt from "@/components/CaseArt";
import CodeCard from "@/components/CodeCard";
import ComingSoon from "@/components/ComingSoon";
import PageHero, { EmptyState } from "@/components/PageHero";
import Olmos, { Jeton, JetonIcon, OlmosIcon } from "@/components/Olmos";
import { GameIcon } from "@/components/Icon";
import JackpotReveal from "@/components/JackpotReveal";
import { caseArt } from "@/lib/casePresets";
import { setSoundOn, sfxOpen, sfxTick, sfxWin, soundOn, unlockAudio } from "@/lib/caseSound";

type Item = Pick<Account, "id" | "title" | "game" | "rank" | "image_url" | "price"> & { images?: string[] | null; frame?: string | null };
type Tile = { kind: "olmos" | "jeton"; n: number; img?: string; name?: string; r?: number } | { kind: "account"; acc: Item };
type Info = { accounts: number; min_accounts: number; ready: boolean; account_chance: number; scale: number; goal?: number | null; progress?: number };
type Result = { kind: "olmos" | "jeton" | "account"; amount: number; account: Item | null; prize?: CasePrize | null };

const CELL = 148;          // katak eni + oraliq (px)
const WIN_INDEX = 42;      // lentadagi yutuq joyi
const STRIP = 50;

const scaled = (p: CasePrize, scale: number, f = 1) => p.k === "jeton" ? Math.max(0.1, Math.round(p.n * scale * f * 10) / 10) : Math.max(1, Math.round(p.n * scale * f));
/** Har buyum oraliqda tushadi: n … n×1.4 (serverdagi open_case bilan bir xil). Kichik qiymatlar ko'proq chiqadi. */
const SPREAD = 1.4;
const scaledHi = (p: CasePrize, scale: number) => scaled(p, scale, SPREAD);
const rollF = () => 1 + (SPREAD - 1) * Math.random() ** 3;

// ---------- Keyslar ro'yxati ----------
function CaseList() {
  const [cases, setCases] = useState<(Case & { info?: Info })[] | null>(null);
  useEffect(() => {
    supabase.from("cases").select("*").eq("active", true).order("sort").then(async ({ data }) => {
      const list = (data as Case[]) || [];
      const infos = await Promise.all(list.map(c => supabase.rpc("case_info", { p_case: c.id })));
      setCases(list.map((c, i) => ({ ...c, info: infos[i].data as Info })));
    });
  }, []);
  const { profile } = useUser();

  return (
    <div className="wrap py-6 space-y-6">
      <Link href="/games" className="text-sm text-muted hover:text-white">← Barcha o&apos;yinlar</Link>
      <PageHero pose="spin" tone="gold" tag="Jackpot keys" title={<>Keys oching — <span className="text-accent">jeton yig&apos;ing</span></>}
        text={<>Har spinda olmos yoki jeton tushadi, omadli bo&apos;lsangiz — akkauntning o&apos;zi. Jetonlarni bozordagi akkauntlarga almashtirasiz.</>}>
        {(profile?.jetons ?? 0) > 0 && <span className="chip bg-black/40 text-[#F5D58A] !text-sm">Sizda: <Jeton n={profile?.jetons} className="ml-1 font-black" /></span>}
      </PageHero>
      {cases === null ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="panel h-64 animate-pulse" />)}</div>
      ) : cases.length === 0 ? (
        <EmptyState text="Hozircha keyslar yo'q. Tez orada qo'shiladi!" />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {cases.map(c => (
            <Link key={c.id} href={`/case?id=${c.id}`} className="panel p-4 text-center hover:-translate-y-1 transition-transform">
              <div className="flex justify-center">{c.image_url || caseArt(c.game) ? <img src={(c.image_url || caseArt(c.game))!} alt="" className="h-28 object-contain" /> : <CaseArt color={c.color} icon="" />}</div>
              <p className="font-black uppercase mt-3 truncate">{c.name}</p>
              <p className="text-xs text-muted flex items-center justify-center gap-1"><GameIcon game={c.game} className="w-3.5 h-3.5" />{game(c.game).name}</p>
              <p className="font-black text-accent mt-2"><Olmos n={c.price} /></p>
              {c.info && !c.info.ready && <p className="text-[11px] text-accent mt-1">Yangi akkaunt kutilmoqda ({c.info.accounts}/{c.info.min_accounts})</p>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Bitta keys ----------
function CasePage({ id }: { id: string }) {
  const { user, profile, refresh } = useUser();
  const [c, setC] = useState<Case | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [info, setInfo] = useState<Info | null>(null);
  const [strip, setStrip] = useState<Tile[]>([]);
  const [risk, setRisk] = useState<Risk>("low");
  const [winPrize, setWinPrize] = useState<Extract<Tile, { kind: "olmos" | "jeton" }> | null>(null);
  const [offset, setOffset] = useState(0);
  const [anim, setAnim] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<{ code: string; title: string; id: string } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const [skip, setSkip] = useState(false);
  const [sound, setSound] = useState(true);
  useEffect(() => { setSound(soundOn()); }, []);

  const load = useCallback(async () => {
    const [{ data: cs }, { data: acc }, { data: inf }] = await Promise.all([
      supabase.from("cases").select("*").eq("id", id).maybeSingle(),
      supabase.from("accounts").select("id,title,game,rank,image_url,images,price,frame").eq("case_id", id).eq("status", "pool").order("price", { ascending: false }),
      supabase.rpc("case_info", { p_case: id }),
    ]);
    setC(cs as Case); setItems((acc as Item[]) || []); setInfo(inf as Info);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Ochiq ehtimollar: akkauntlar (jami account_chance, 1/narx bo'yicha) + sovrinlar
  const odds = useMemo(() => {
    if (!c || !info) return { prizes: [] as { p: CasePrize; n: number; chance: number }[], accs: [] as { a: Item; chance: number }[] };
    const pacc = info.ready ? info.account_chance : 0;
    const prizes = casePrizes(c, risk).length ? casePrizes(c, risk) : (c.prizes ?? []);
    const sumW = prizes.reduce((s, p) => s + p.w, 0) || 1;
    const invSum = items.reduce((s, a) => s + 1 / a.price, 0) || 1;
    return {
      prizes: prizes.map(p => ({ p, n: scaled(p, info.scale), chance: (1 - pacc) * p.w / sumW })),
      accs: items.map(a => ({ a, chance: pacc * (1 / a.price) / invSum })),
    };
  }, [c, info, items, risk]);

  // Lenta uchun tasodifiy katak — haqiqiy ehtimollar bo'yicha
  const randomTile = useCallback((): Tile => {
    let r = Math.random();
    for (const x of odds.accs) { r -= x.chance; if (r <= 0) return { kind: "account", acc: x.a }; }
    for (const x of odds.prizes) { r -= x.chance; if (r <= 0) return { kind: x.p.k, n: scaled(x.p, info!.scale, rollF()), img: x.p.img, name: x.p.name, r: x.p.r }; }
    const last = odds.prizes[0];
    return last ? { kind: last.p.k, n: last.n, img: last.p.img, name: last.p.name, r: last.p.r } : { kind: "olmos", n: 1 };
  }, [odds, info]);
  useEffect(() => { if (!spinning && odds.prizes.length) setStrip(Array.from({ length: STRIP }, randomTile)); /* eslint-disable-next-line */ }, [odds]);

  const open = async () => {
    if (!user) { window.location.href = "/login"; return; }
    if (!c) return;
    unlockAudio(); sfxOpen();
    setMsg(""); setRes(null); setSkip(false); setSpinning(true);
    const { data, error } = await supabase.rpc("open_case", { p_case: c.id, p_risk: risk });
    if (error) { setMsg(errText(error)); setSpinning(false); load(); return; }
    const r = data as Result;
    const win: Tile = r.kind === "account" && r.account ? { kind: "account", acc: r.account } : (() => {
        // Server aynan qaysi buyum tushganini qaytaradi (bir xil qiymatli buyumlar ko'p bo'lishi mumkin)
        const m = r.prize ?? odds.prizes.find(x => x.p.k === r.kind && x.n === r.amount)?.p;
        return { kind: r.kind as "olmos" | "jeton", n: r.amount, img: m?.img, name: m?.name, r: m?.r }; })();
    setWinPrize(win.kind === "account" ? null : win);
    const s = Array.from({ length: STRIP }, randomTile);
    s[WIN_INDEX] = win;
    setAnim(false); setOffset(0); setStrip(s);
    const w = boxRef.current?.clientWidth ?? 800;
    const jitter = (Math.random() - 0.5) * 100;
    requestAnimationFrame(() => requestAnimationFrame(() => { setAnim(true); setOffset(WIN_INDEX * CELL + 70 - w / 2 + jitter); }));
    // Har katak markaziy chiziqdan o'tganda "chiq" ovozi
    const t0 = performance.now(); let lastIdx = -1, lastT = t0;
    const tick = () => {
      const el = stripRef.current; if (!el) return;
      const x = -new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
      const idx = Math.floor((x + w / 2) / CELL);
      const now = performance.now();
      if (lastIdx >= 0 && idx !== lastIdx) { sfxTick(Math.min(1, 60 / Math.max(16, now - lastT))); lastT = now; }
      lastIdx = idx;
      if (now - t0 < 6300) requestAnimationFrame(tick);
    };
    setTimeout(() => requestAnimationFrame(tick), 60);
    setTimeout(() => {
      setRes(r); setSpinning(false); refresh(); load();
      if (r.kind !== "account") sfxWin(r.kind === "jeton" && r.amount >= 60 * info!.scale);
    }, 6600);
  };

  const sell = async () => {
    if (!res?.account) return; setBusy(true);
    const { error } = await supabase.rpc("sell_won", { p_account: res.account.id });
    setBusy(false);
    if (error) { setMsg(errText(error)); return; }
    setMsg(`${som(res.account.price)} balansingizga qo'shildi`); setRes(null); refresh(); load();
  };
  const keep = async () => {
    if (!res?.account) return; setBusy(true);
    const { data, error } = await supabase.rpc("claim_won", { p_account: res.account.id });
    setBusy(false);
    if (error) { setMsg(errText(error)); return; }
    setCode({ code: data as string, title: res.account.title, id: res.account.id }); setRes(null);
  };

  if (!c || !info) return <div className="wrap py-20 text-center text-muted">Yuklanmoqda…</div>;
  const enough = (profile?.balance ?? 0) >= c.price;
  const pct = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1)}%`;

  return (
    <div className="wrap py-6">
      <Link href="/case" className="text-sm text-muted hover:text-white">← Barcha keyslar</Link>

      <div className="text-center mt-4">
        <div className="inline-block">{c.image_url || caseArt(c.game) ? <img src={(c.image_url || caseArt(c.game))!} alt="" className="h-28 mx-auto" /> : <CaseArt color={c.color} icon="" />}</div>
        <h1 className="h-title mt-3">{c.name}</h1>
        <p className="text-muted text-sm flex items-center justify-center gap-1.5">
          <GameIcon game={c.game} className="w-4 h-4" />{game(c.game).name} · ichida {items.length} ta akkaunt
          {user && <> · sizda <Jeton n={profile?.jetons ?? 0} className="font-bold text-[#F5D58A]" /></>}
        </p>
      </div>

      {/* Xavf darajasi */}
      {RISKS.filter(r => casePrizes(c, r.id).length).length > 1 && (
        <div className="mt-6 max-w-xl mx-auto">
          <p className="label text-center">Xavf darajasi</p>
          <div className="grid grid-cols-3 gap-2">
            {RISKS.filter(r => casePrizes(c, r.id).length).map(r => {
              const top = casePrizes(c, r.id).reduce((a, p) => scaled(p, info.scale) > scaled(a, info.scale) ? p : a);
              return (
                <button key={r.id} disabled={spinning} onClick={() => setRisk(r.id)}
                  className={`rounded-xl border px-2 py-2.5 transition-colors ${risk === r.id ? "border-accent bg-accent/10 text-white" : "border-line text-muted hover:text-white"}`}>
                  <p className="font-black uppercase text-sm">{r.name}</p>
                  <p className="text-[10px] leading-tight mt-0.5">{r.hint}</p>
                  <p className="text-[10px] mt-1 text-accent font-bold">eng katta: {num(scaledHi(top, info.scale))} {top.k}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Ruletka */}
      <div ref={boxRef} className="relative mt-6 h-[210px] rounded-2xl border border-line bg-[#050303] overflow-hidden">
        <div className="absolute inset-y-0 left-0 w-24 z-10 bg-gradient-to-r from-[#050303] to-transparent" />
        <div className="absolute inset-y-0 right-0 w-24 z-10 bg-gradient-to-l from-[#050303] to-transparent" />
        <div className="absolute left-1/2 top-0 bottom-0 w-[3px] -translate-x-1/2 bg-accent z-20 shadow-[0_0_16px_#FFC83D]" />
        <div className="absolute left-1/2 -translate-x-1/2 top-0 z-20 w-0 h-0 border-x-[10px] border-x-transparent border-t-[12px] border-t-accent" />
        <div className="absolute left-1/2 -translate-x-1/2 bottom-0 z-20 w-0 h-0 border-x-[10px] border-x-transparent border-b-[12px] border-b-accent" />
        <div ref={stripRef} className="flex gap-2 h-full items-center"
          style={{ transform: `translateX(${-offset}px)`, transition: anim ? "transform 6.2s cubic-bezier(.08,.6,.12,1)" : "none" }}>
          {strip.map((t, i) => <TileView key={i} t={t} />)}
        </div>
        {!info.ready && (
          <div className="absolute inset-0 z-30 bg-black/70 backdrop-blur-sm grid place-items-center text-center p-4">
            <div>
              <p className="font-black uppercase text-accent">Keys yangilanmoqda</p>
              <p className="text-sm text-white/80 mt-1">Keysda akkauntlar yetarli emas. Admin yangi akkaunt qo&apos;shishini kuting ({info.accounts}/{info.min_accounts}).</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center gap-3 mt-6">
        {user && !enough && !spinning ? (
          <Link href="/wallet" className="btn-accent min-w-[260px]">Balansni to&apos;ldirish</Link>
        ) : (
          <button onClick={open} disabled={spinning || !info.ready} className="btn-accent min-w-[260px] text-base gap-2">
            {spinning ? "Aylanmoqda…" : !info.ready ? "Akkaunt kutilmoqda" : user ? <>Ochish • <Olmos n={c.price} /></> : "Ochish uchun kiring"}
          </button>
        )}
        <button type="button" onClick={() => { const v = !sound; setSound(v); setSoundOn(v); if (v) unlockAudio(); }}
          className="text-xs font-bold text-muted hover:text-white">{sound ? "🔊 Ovoz yoqilgan" : "🔇 Ovoz o'chirilgan"}</button>
        {msg && <p className="text-sm font-bold text-center">{msg}</p>}
        <p className="text-[11px] text-muted text-center max-w-md">Natija serverda tasodifiy aniqlanadi. Ehtimollar pastda ochiq ko&apos;rsatilgan. 18 yoshdan katta foydalanuvchilar uchun.</p>
      </div>

      {/* Natija */}
      {res && res.kind === "account" && res.account && (
        <JackpotReveal key={res.account.id} account={res.account} caseImage={c.image_url || caseArt(c.game)} caseColor={c.color} onSkip={() => setSkip(true)} skip={skip}>
          <button onClick={keep} disabled={busy} className="btn-accent">Akkauntni olish</button>
          <button onClick={sell} disabled={busy} className="btn-ghost">Olmosga almashtirish +{som(res.account.price)}</button>
        </JackpotReveal>
      )}
      {res && res.kind !== "account" && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm grid place-items-center p-4 animate-fade-in">
          <div className="panel w-full max-w-sm p-6 text-center">
            <p className="text-xs font-extrabold uppercase text-muted">Sizga tushdi!</p>
            {(
              <>
                <div className="my-6 flex flex-col items-center">
                  {winPrize?.img
                    ? <img src={winPrize.img} alt="" className="h-36 max-w-full object-contain drop-shadow-[0_0_24px_rgba(255,200,61,.45)] animate-fade-in" />
                    : res.kind === "jeton" ? <JetonIcon className="w-24 h-24" /> : <OlmosIcon className="w-24 h-24" />}
                  {winPrize?.name && <p className="font-black text-lg mt-2">{winPrize.name}</p>}
                  <p className="text-4xl font-black text-accent mt-3">+{num(res.amount)} {res.kind === "jeton" ? "jeton" : "olmos"}</p>
                  {res.kind === "jeton" && <p className="text-xs text-muted mt-2">Jetonlarni bozordagi akkauntlarga almashtirasiz. Sizda: <Jeton n={profile?.jetons} /></p>}
                </div>
                <div className="grid gap-2">
                  {enough && <button onClick={() => { setRes(null); open(); }} className="btn-accent">Yana ochish • <Olmos n={c.price} /></button>}
                  {res.kind === "jeton" && <div className="grid grid-cols-2 gap-2">
                    <Link href="/wallet#jeton" className="btn-ghost !px-2">Olmosga almashtirish</Link>
                    <Link href="/market" className="btn-ghost !px-2">Akkauntga almashtirish</Link>
                  </div>}
                  <button onClick={() => setRes(null)} className="btn-ghost">Yopish</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {code && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm grid place-items-center p-4 animate-fade-in" onClick={() => setCode(null)}>
          <div className="panel w-full max-w-sm p-6 max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <p className="font-black text-center mb-3">{code.title}</p>
            <CodeCard code={code.code} kind="spin" title={code.title} accountId={code.id} />
            <button onClick={() => setCode(null)} className="btn-ghost w-full mt-3">Yopish</button>
          </div>
        </div>
      )}

      {/* Ochiq ehtimollar */}
      <h2 className="h-title mt-12 mb-4">Keys ichida — ehtimollar{RISKS.filter(r => casePrizes(c, r.id).length).length > 1 && <span className="text-muted text-base normal-case"> · {RISKS.find(r => r.id === risk)!.name} daraja</span>}</h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {/* Eng qimmat buyumlar birinchi — katta va yarqiragan */}
        {[...odds.prizes].sort((a, b) => b.n - a.n).map((x, i) => (
          <div key={i} className={`panel p-3 text-center relative overflow-hidden ${(x.p.r ?? 0) >= 5 ? "col-span-2 row-span-2 flex flex-col justify-center" : ""}`}
            style={(x.p.r ?? 0) >= 4 && ITEM_TIERS[x.p.r!] ? { borderColor: ITEM_TIERS[x.p.r!].color, boxShadow: `0 0 26px -6px ${ITEM_TIERS[x.p.r!].color}` } : undefined}>
            {(x.p.r ?? 0) >= 4 && ITEM_TIERS[x.p.r!] && <div className="absolute inset-0 animate-glow pointer-events-none" style={{ background: `radial-gradient(circle at 50% 35%, ${ITEM_TIERS[x.p.r!].color}55, transparent 65%)` }} />}
            {x.p.r !== undefined && ITEM_TIERS[x.p.r] && <>
              <div className="absolute inset-0 opacity-25 pointer-events-none" style={{ background: `radial-gradient(circle at 50% 30%, ${ITEM_TIERS[x.p.r].color}, transparent 70%)` }} />
              <div className="absolute inset-x-0 bottom-0 h-0.5" style={{ background: ITEM_TIERS[x.p.r].color }} />
            </>}
            <div className={`relative flex justify-center items-center ${(x.p.r ?? 0) >= 5 ? "h-36" : "h-14"}`}>{x.p.img ? <img src={x.p.img} alt="" className="max-h-full max-w-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,.6)]" /> : x.p.k === "jeton" ? <JetonIcon className="w-10 h-10" /> : <OlmosIcon className="w-10 h-10" />}</div>
            {x.p.name && <p className="relative text-xs font-bold mt-1 line-clamp-1">{x.p.name}</p>}
            <p className={`relative ${x.p.name ? "text-xs font-black text-accent" : "font-black mt-1"}`}>{num(x.n)}–{num(scaledHi(x.p, info.scale))} {x.p.k}</p>
            <p className="relative text-[11px] text-muted">{x.p.r !== undefined && ITEM_TIERS[x.p.r] ? <span style={{ color: ITEM_TIERS[x.p.r].color }} className="font-bold">{ITEM_TIERS[x.p.r].name} · </span> : null}{pct(x.chance)}</p>
          </div>
        ))}
      </div>
      {info.goal ? (
        <div className="panel p-4 mt-6">
          <p className="font-extrabold">Akkaunt qachon tushadi?</p>
          <p className="text-sm text-muted mt-1">Bu keysda akkaunt tasodifiy emas: keysning sof hisobi (tushgan olmos minus berilgan sovrinlar)
            {" "}{som(info.goal)} ga yetganda o&apos;sha spinni qilgan bitta o&apos;yinchiga akkaunt tushadi.
            Qolgan spinlarda yuqoridagi olmos/jeton sovrinlari tushadi.</p>
          <div className="h-2 rounded-full bg-white/10 overflow-hidden mt-3">
            <div className="h-full bg-accent" style={{ width: `${Math.max(0, Math.min(100, (info.progress ?? 0) / info.goal * 100))}%` }} />
          </div>
          <p className="text-xs text-muted mt-1">{som(Math.max(0, info.progress ?? 0))} / {som(info.goal)}</p>
        </div>
      ) : null}
      {items.length > 0 && (
        <>
          <p className="label mt-6">Keysdagi akkauntlar</p>
          {!info.goal && <p className="text-xs text-muted mb-3">Akkaunt faqat keys maqsadi qo&apos;yilib, u bajarilganda tushadi. Hozircha maqsad yo&apos;q.</p>}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {odds.accs.map(x => (
              <AccountCard key={x.a.id} a={x.a} compact
                />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function TileView({ t }: { t: Tile }) {
  if (t.kind === "account") {
    const r = rarity(t.acc.price);
    return (
      <div className="relative shrink-0 w-[140px] h-[170px] rounded-xl bg-panel overflow-hidden flex flex-col items-center justify-center p-2">
        <div className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(circle at 50% 40%, ${r.color}, transparent 70%)` }} />
        <div className="absolute inset-x-0 bottom-0 h-1" style={{ background: r.color }} />
        {t.acc.image_url ? <img src={t.acc.image_url} alt="" className="relative h-16 w-full object-cover rounded-md" /> : <GameIcon game={t.acc.game} className="relative w-12 h-12" />}
        <p className="relative text-[11px] font-bold text-center mt-2 line-clamp-2">{t.acc.title}</p>
        <p className="relative text-[11px] font-black text-accent">AKKAUNT</p>
      </div>
    );
  }
  if (t.img) {
    const r = t.r !== undefined && ITEM_TIERS[t.r] ? ITEM_TIERS[t.r] : rarity(t.n);
    return (
      <div className="relative shrink-0 w-[140px] h-[170px] rounded-xl bg-panel overflow-hidden flex flex-col items-center justify-center p-2">
        <div className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(circle at 50% 42%, ${r.color}, transparent 70%)` }} />
        <div className="absolute inset-x-0 bottom-0 h-1" style={{ background: r.color }} />
        <img src={t.img} alt="" className="relative h-20 w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,.6)]" draggable={false} />
        {t.name && <p className="relative text-[11px] font-bold text-center mt-1.5 line-clamp-1">{t.name}</p>}
        <p className="relative mt-0.5 flex items-center gap-1 text-[12px] font-black text-accent">
          {t.kind === "jeton" ? <JetonIcon className="w-3.5 h-3.5" /> : <OlmosIcon className="w-3.5 h-3.5" />}{num(t.n)}
        </p>
      </div>
    );
  }
  const big = t.n >= 7;
  return (
    <div className="relative shrink-0 w-[140px] h-[170px] rounded-xl bg-panel overflow-hidden flex flex-col items-center justify-center p-2">
      <div className="absolute inset-0 opacity-25" style={{ background: `radial-gradient(circle at 50% 40%, ${t.kind === "jeton" ? (big ? "#FFC83D" : "#A08BFF") : "#3D8BFF"}, transparent 70%)` }} />
      {t.kind === "jeton" ? <JetonIcon className="relative w-16 h-16" /> : <OlmosIcon className="relative w-14 h-14" />}
      <p className="relative text-lg font-black mt-2">{num(t.n)}</p>
      <p className="relative text-[11px] font-bold text-muted uppercase">{t.kind}</p>
    </div>
  );
}

function Router() {
  const id = useSearchParams().get("id") || "";
  return id ? <CasePage id={id} /> : <CaseList />;
}

export default function Page() {
  if (!SPIN_ENABLED) return <ComingSoon icon="dice" title="Keys" text="Keys tez orada ishga tushadi." />;
  return <Suspense><Router /></Suspense>;
}
