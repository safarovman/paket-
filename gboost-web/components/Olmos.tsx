import { num } from "@/lib/uzdrop";

/** Saytning pul birligi — OLMOS ikonkasi (oltin yulduzcha) */
export function OlmosIcon({ className = "w-4 h-4" }: { className?: string }) {
  return <img src="/olmos/olmos-icon-96.webp" alt="olmos" draggable={false} className={`inline-block shrink-0 object-contain select-none ${className}`} />;
}

/** Summa + olmos ikonkasi: 590 ✦ */
export default function Olmos({ n, className = "", icon = "w-[1em] h-[1em]" }: { n: number | null | undefined; className?: string; icon?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}>
      <span className="tabular-nums">{num(n)}</span>
      <OlmosIcon className={icon} />
    </span>
  );
}

/** Jeton ikonkasi (olmos kartasi) — keysdan tushadi, akkauntga almashtiriladi */
export function JetonIcon({ className = "w-4 h-4" }: { className?: string }) {
  return <img src="/olmos/jeton-96.webp" alt="jeton" draggable={false} className={`inline-block shrink-0 object-contain select-none ${className}`} />;
}

/** Jeton miqdori: 12 🂠 */
export function Jeton({ n, className = "", icon = "w-[1em] h-[1em]" }: { n: number | null | undefined; className?: string; icon?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}>
      <span className="tabular-nums">{num(n)}</span>
      <JetonIcon className={icon} />
    </span>
  );
}
