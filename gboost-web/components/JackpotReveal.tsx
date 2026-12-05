"use client";
/**
 * Akkaunt tushganda 10 soniyalik sahna:
 * 0.0s  keys tepadan uchib keladi va yerga "tushadi"
 * 1.0s  titrash boshlanadi, orqada nur aylanadi, yurak urishi tezlashadi
 * 4.6s  1-yoriq · 5.2s 2-yoriq · 5.7s 3-yoriq (yoriqlardan nur chiqadi)
 * 6.0s  oq chaqnash — keys shishadek parchalanib portlaydi, uchqunlar
 * 6.4s  akkaunt kartasi markazdan chiqadi, fanfara, konfetti
 * 9.0s  tugmalar paydo bo'ladi
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AccountCard from "@/components/AccountCard";
import CaseArt from "@/components/CaseArt";
import { rarity, som } from "@/lib/uzdrop";
import { sfxCrack, sfxFanfare, sfxRiser, sfxShatter, sfxThump, sfxWhoosh, stopAll } from "@/lib/caseSound";

type Acc = Parameters<typeof AccountCard>[0]["a"];
type Phase = "fly" | "shake" | "crack1" | "crack2" | "crack3" | "boom" | "reveal" | "done";

const T = { shake: 1000, crack1: 4600, crack2: 5200, crack3: 5700, boom: 6000, reveal: 6400, done: 9000 };
const ORDER: Phase[] = ["fly", "shake", "crack1", "crack2", "crack3", "boom", "reveal", "done"];
const after = (p: Phase, q: Phase) => ORDER.indexOf(p) >= ORDER.indexOf(q);

// Yoriqlar (0–100 koordinatada), uch bosqichda paydo bo'ladi
const CRACKS = [
  ["50,46 44,34 47,22 40,10", "50,46 60,40 70,42 82,33"],
  ["50,46 38,52 27,49 14,58", "50,46 56,58 52,70 58,86", "44,34 34,30"],
  ["50,46 63,52 76,61 90,64", "47,22 55,15", "27,49 22,38 10,34", "52,70 42,78", "70,42 76,52"],
];

export default function JackpotReveal({ account, caseImage, caseColor, onSkip, skip = false, children }: {
  account: Acc; caseImage?: string | null; caseColor: string; onSkip?: () => void; skip?: boolean; children?: ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>("fly");
  const caseRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const start = useRef(performance.now());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const color = rarity(account.price).color;

  // Bosqichlar va ovozlar
  useEffect(() => {
    start.current = performance.now();
    sfxWhoosh(0);
    sfxThump(1.0, 0.7);
    [1.7, 2.4, 3.0, 3.5, 3.9, 4.25, 4.55].forEach((s, i) => sfxThump(s, 0.35 + i * 0.05));
    sfxRiser(1.2, 4.8);
    sfxCrack(T.crack1 / 1000); sfxCrack(T.crack2 / 1000); sfxCrack(T.crack3 / 1000);
    sfxShatter(T.boom / 1000);
    sfxFanfare(T.reveal / 1000);
    timers.current = (Object.keys(T) as (keyof typeof T)[]).map(k => setTimeout(() => setPhase(k), T[k]));
    return () => { timers.current.forEach(clearTimeout); stopAll(); };
  }, []);

  // O'tkazib yuborish: darhol portlash va akkauntga o'tamiz
  useEffect(() => {
    if (!skip) return;
    timers.current.forEach(clearTimeout);
    stopAll();
    start.current = performance.now() - T.boom;
    setPhase("boom");
    sfxShatter(0); sfxFanfare(0.35);
    timers.current = [setTimeout(() => setPhase("reveal"), 350), setTimeout(() => setPhase("done"), 1800)];
  }, [skip]);

  // Keysning harakati (uchib kelish + kuchayib boruvchi titrash) — rAF bilan
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const t = performance.now() - start.current;
      const el = caseRef.current;
      if (el) {
        let y = 0, s = 1, r = 0, x = 0;
        if (t < T.shake) {
          const k = t / T.shake, e = 1 - Math.pow(1 - k, 3);
          y = (1 - e) * -420; s = 0.35 + 0.65 * e; r = (1 - e) * -25;
          if (k > 0.85) s *= 1 + Math.sin((k - 0.85) / 0.15 * Math.PI) * 0.08; // yerga tushish "zarbasi"
        } else if (t < T.boom) {
          const k = (t - T.shake) / (T.boom - T.shake);
          const amp = 1 + Math.pow(k, 2.2) * 14;
          x = (Math.random() - 0.5) * amp; y = (Math.random() - 0.5) * amp * 0.6; r = (Math.random() - 0.5) * amp * 0.25;
          s = 1 + k * 0.12 + Math.sin(t / 90) * 0.01 * k;
        }
        el.style.transform = `translate(${x}px, ${y}px) rotate(${r}deg) scale(${s})`;
      }
      if (t < T.boom + 100) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Uchqunlar va konfetti (canvas)
  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext("2d"); if (!g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    resize(); addEventListener("resize", resize);
    type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; c: string; kind: "spark" | "conf"; rot: number; vr: number };
    const ps: P[] = [];
    const palette = [color, "#FFC83D", "#FFE9A8", "#ffffff", "#FF6B3D"];
    let raf = 0, boomed = false, last = performance.now();
    const cx = () => innerWidth / 2, cy = () => innerHeight / 2 - 30;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = now - start.current;
      if (!boomed && t >= T.boom) {
        boomed = true;
        for (let i = 0; i < 220; i++) {
          const a = Math.random() * Math.PI * 2, v = 250 + Math.random() * 900;
          ps.push({ x: cx(), y: cy(), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 150, life: 0, max: 0.6 + Math.random() * 1.2,
            size: 1.5 + Math.random() * 3, c: palette[i % palette.length], kind: "spark", rot: 0, vr: 0 });
        }
      }
      // konfetti yomg'iri: portlashdan keyin 3.5 soniya
      if (t > T.reveal && t < T.reveal + 3500 && ps.length < 600) {
        for (let i = 0; i < 4; i++) ps.push({ x: Math.random() * innerWidth, y: -20, vx: (Math.random() - 0.5) * 80, vy: 120 + Math.random() * 160,
          life: 0, max: 5, size: 5 + Math.random() * 6, c: palette[Math.floor(Math.random() * palette.length)], kind: "conf",
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10 });
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, innerWidth, innerHeight);
      g.globalCompositeOperation = "lighter";
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i]; p.life += dt;
        if (p.life > p.max || p.y > innerHeight + 40) { ps.splice(i, 1); continue; }
        const k = 1 - p.life / p.max;
        if (p.kind === "spark") {
          p.vx *= 0.985; p.vy = p.vy * 0.985 + 600 * dt;
          const px = p.x, py = p.y; p.x += p.vx * dt; p.y += p.vy * dt;
          g.strokeStyle = p.c; g.globalAlpha = k; g.lineWidth = p.size * k + 0.5; g.lineCap = "round";
          g.beginPath(); g.moveTo(px, py); g.lineTo(p.x, p.y); g.stroke();
        } else {
          g.globalCompositeOperation = "source-over";
          p.x += (p.vx + Math.sin(p.life * 3 + p.rot) * 40) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, k * 2);
          g.fillStyle = p.c; g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2 * (0.4 + Math.abs(Math.cos(p.life * 6 + p.rot))));
          g.restore(); g.globalCompositeOperation = "lighter";
        }
      }
      g.globalAlpha = 1;
      if (t < T.done + 4000 || ps.length) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", resize); };
  }, [color]);

  // Shisha parchalari: markaz atrofida "yelpig'ich" uchburchaklar
  const shards = useMemo(() => {
    const n = 16, out: { clip: string; dx: number; dy: number; r: number; d: number }[] = [];
    const pt = (i: number) => {
      const a = (i / n) * Math.PI * 2 + Math.sin(i * 7.3) * 0.12;
      const R = 75 + Math.sin(i * 3.7) * 6;
      return [50 + Math.cos(a) * R, 50 + Math.sin(a) * R];
    };
    for (let i = 0; i < n; i++) {
      const [x1, y1] = pt(i), [x2, y2] = pt(i + 1);
      const cx = 48 + Math.sin(i * 5.1) * 4, cy = 46 + Math.cos(i * 4.3) * 4;
      const mx = (x1 + x2) / 2 - 50, my = (y1 + y2) / 2 - 50;
      const len = Math.hypot(mx, my) || 1;
      const dist = 260 + ((i * 53) % 7) * 45;
      out.push({ clip: `polygon(${cx}% ${cy}%, ${x1}% ${y1}%, ${x2}% ${y2}%)`, dx: mx / len * dist, dy: my / len * dist + 60,
        r: ((i * 97) % 140) - 70, d: (i % 4) * 0.03 });
    }
    return out;
  }, []);

  const caseVisual = caseImage
    ? <img src={caseImage} alt="" className="w-full h-full object-contain" draggable={false} />
    : <div className="w-full h-full grid place-items-center"><CaseArt color={caseColor} icon="" size={220} /></div>;

  const crackLevel = after(phase, "crack3") ? 3 : after(phase, "crack2") ? 2 : after(phase, "crack1") ? 1 : 0;
  const boom = after(phase, "boom");

  return (
    <div className={`fixed inset-0 z-[80] overflow-hidden select-none jr-root ${boom && !after(phase, "done") ? "jr-quake" : ""}`}>
      <style>{CSS}</style>
      {/* fon */}
      <div className="absolute inset-0 bg-[#050303] jr-fade" />
      <div className="absolute inset-0 pointer-events-none" style={{
        background: `radial-gradient(circle at 50% 45%, ${boom ? color : caseColor}${boom ? "55" : "33"}, transparent 60%)`,
        transition: "background 0.6s" }} />
      {/* aylanuvchi nurlar */}
      <div className="absolute left-1/2 top-[45%] w-[160vmax] h-[160vmax] -translate-x-1/2 -translate-y-1/2 pointer-events-none jr-rays"
        style={{ opacity: phase === "fly" ? 0 : boom ? 0.55 : 0.12 + crackLevel * 0.08,
          background: `repeating-conic-gradient(from 0deg, ${boom ? color : "#FFC83D"}33 0deg 6deg, transparent 6deg 18deg)`,
          transition: "opacity 0.8s" }} />

      {/* sarlavha (keys bosqichida) */}
      {!boom && (
        <p className="absolute top-[17%] inset-x-0 text-center font-black uppercase tracking-[0.3em] text-sm sm:text-base text-accent/90 jr-pulse">
          {crackLevel ? "Nimadir katta…" : "Kutilmagan omad…"}
        </p>
      )}

      {/* KEYS */}
      <div className="absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2 w-[240px] h-[240px] sm:w-[280px] sm:h-[280px]">
        {!boom ? (
          <div ref={caseRef} className="relative w-full h-full will-change-transform">
            <div className="absolute inset-0" style={{ filter: `drop-shadow(0 0 ${12 + crackLevel * 14}px ${caseColor}) brightness(${1 + crackLevel * 0.12})` }}>
              {caseVisual}
            </div>
            {/* yoriqlar */}
            <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none" style={{ filter: `drop-shadow(0 0 3px #fff) drop-shadow(0 0 8px ${color})` }}>
              {CRACKS.slice(0, crackLevel).flat().map((pts, i) => (
                <polyline key={i} points={pts} fill="none" stroke="#fff" strokeWidth={1.1} strokeLinejoin="round" strokeLinecap="round"
                  pathLength={1} className="jr-crack" />
              ))}
            </svg>
            {crackLevel > 0 && <div className="absolute inset-0 rounded-full jr-leak" style={{ background: `radial-gradient(circle at 50% 46%, #fff ${crackLevel * 4}%, ${color}88 ${crackLevel * 10}%, transparent ${18 + crackLevel * 10}%)` }} />}
          </div>
        ) : (
          <div className="relative w-full h-full">
            {shards.map((s, i) => (
              <div key={i} className="absolute inset-0 jr-shard" style={{
                clipPath: s.clip, ["--dx" as string]: `${s.dx}px`, ["--dy" as string]: `${s.dy}px`, ["--r" as string]: `${s.r}deg`,
                animationDelay: `${s.d}s`, filter: `drop-shadow(0 0 6px ${color}) brightness(1.4)` }}>
                {caseVisual}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* oq chaqnash */}
      {boom && <div className="absolute inset-0 bg-white pointer-events-none jr-flash" />}
      {/* zarba to'lqini */}
      {boom && <div className="absolute left-1/2 top-[45%] w-24 h-24 -ml-12 -mt-12 rounded-full border-[6px] pointer-events-none jr-ring" style={{ borderColor: color }} />}

      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {/* AKKAUNT */}
      {after(phase, "reveal") && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 pointer-events-none">
          <p className="font-black uppercase text-3xl sm:text-5xl text-center leading-none jr-title" style={{ color, textShadow: `0 0 24px ${color}, 0 0 60px ${color}` }}>
            {"AKKAUNT TUSHDI!".split("").map((ch, i) => <span key={i} className="inline-block jr-letter" style={{ animationDelay: `${i * 0.04}s` }}>{ch === " " ? " " : ch}</span>)}
          </p>
          <p className="mt-2 text-sm font-extrabold uppercase tracking-widest jr-sub" style={{ color }}>{rarity(account.price).name} • {som(account.price)}</p>
          <div className="relative mt-5 w-[260px] sm:w-[300px] jr-card pointer-events-auto">
            <div className="absolute -inset-6 rounded-3xl blur-2xl opacity-70 jr-glow" style={{ background: color }} />
            <div className="relative"><AccountCard a={account} /></div>
          </div>
          <div className={`mt-5 w-full max-w-[300px] grid gap-2 pointer-events-auto transition-all duration-500 ${after(phase, "done") ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"}`}>
            {children}
          </div>
        </div>
      )}

      {onSkip && !skip && !after(phase, "boom") && (
        <button onClick={onSkip} className="absolute bottom-6 right-6 text-xs font-bold uppercase text-white/50 hover:text-white">O&apos;tkazib yuborish ›</button>
      )}
    </div>
  );
}

const CSS = `
.jr-fade{animation:jr-fade .5s ease-out both}
@keyframes jr-fade{from{opacity:0}to{opacity:1}}
.jr-rays{animation:jr-spin 14s linear infinite;mask-image:radial-gradient(circle,#000 10%,transparent 55%);-webkit-mask-image:radial-gradient(circle,#000 10%,transparent 55%)}
@keyframes jr-spin{to{transform:translate(-50%,-50%) rotate(360deg)}}
.jr-pulse{animation:jr-pulse 1.1s ease-in-out infinite}
@keyframes jr-pulse{50%{opacity:.35;letter-spacing:.38em}}
.jr-crack{stroke-dasharray:1;stroke-dashoffset:1;animation:jr-draw .22s ease-out forwards}
@keyframes jr-draw{to{stroke-dashoffset:0}}
.jr-leak{mix-blend-mode:screen;animation:jr-leak .35s ease-in-out infinite alternate}
@keyframes jr-leak{from{opacity:.6}to{opacity:1}}
.jr-shard{animation:jr-shard 1.3s cubic-bezier(.15,.7,.3,1) forwards}
@keyframes jr-shard{0%{transform:none;opacity:1}100%{transform:translate(var(--dx),var(--dy)) rotate(var(--r)) scale(.6);opacity:0}}
.jr-flash{animation:jr-flash .7s ease-out forwards}
@keyframes jr-flash{0%{opacity:0}8%{opacity:1}100%{opacity:0}}
.jr-ring{animation:jr-ring .9s cubic-bezier(.1,.7,.3,1) forwards}
@keyframes jr-ring{from{transform:scale(.2);opacity:1}to{transform:scale(14);opacity:0;border-width:1px}}
.jr-quake{animation:jr-quake .55s linear}
@keyframes jr-quake{10%{transform:translate(-12px,6px)}20%{transform:translate(10px,-8px)}30%{transform:translate(-8px,-6px)}40%{transform:translate(8px,6px)}55%{transform:translate(-5px,3px)}70%{transform:translate(4px,-2px)}85%{transform:translate(-2px,1px)}100%{transform:none}}
.jr-letter{animation:jr-letter .55s cubic-bezier(.2,1.6,.4,1) both}
@keyframes jr-letter{from{transform:translateY(40px) scale(.3) rotate(-15deg);opacity:0}to{transform:none;opacity:1}}
.jr-sub{animation:jr-fade .6s .6s both}
.jr-card{animation:jr-card 1.1s cubic-bezier(.2,1.4,.35,1) .15s both, jr-float 3s ease-in-out 1.4s infinite}
@keyframes jr-card{0%{transform:scale(0) rotate(-12deg);opacity:0}60%{opacity:1}100%{transform:none;opacity:1}}
@keyframes jr-float{50%{transform:translateY(-8px)}}
.jr-glow{animation:jr-glow 1.6s ease-in-out infinite alternate}
@keyframes jr-glow{from{opacity:.35}to{opacity:.8}}
@media (prefers-reduced-motion: reduce){.jr-rays,.jr-quake,.jr-float{animation:none}}
`;
