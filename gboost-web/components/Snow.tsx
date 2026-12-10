"use client";
import { useEffect, useRef } from "react";

/** Yengil qor yog'ishi (canvas). Bosishlarga xalaqit bermaydi, "kam harakat" sozlamasida o'chadi. */
export default function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cv = ref.current!; const ctx = cv.getContext("2d")!;
    let w = 0, h = 0, raf = 0;
    type F = { x: number; y: number; r: number; s: number; d: number; o: number };
    let flakes: F[] = [];
    const make = (top = false): F => ({ x: Math.random() * w, y: top ? -10 : Math.random() * h, r: 0.8 + Math.random() * 2.4, s: 0.3 + Math.random() * 0.9, d: Math.random() * Math.PI * 2, o: 0.35 + Math.random() * 0.55 });
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth; h = window.innerHeight;
      cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + "px"; cv.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(110, Math.round((w * h) / 16000));
      flakes = Array.from({ length: n }, () => make());
    };
    resize(); window.addEventListener("resize", resize);
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.d += 0.01; f.y += f.s; f.x += Math.sin(f.d) * 0.4;
        if (f.y > h + 5) Object.assign(f, make(true));
        ctx.globalAlpha = f.o; ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[60]" />;
}
