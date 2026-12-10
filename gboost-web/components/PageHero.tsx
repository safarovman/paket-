/**
 * Bo'lim boshidagi banner: chapda sarlavha va matn, o'ngda shu bo'limning avatari.
 * Avatar banner to'rtburchagidan yuqoriga chiqib turadi (bosh sahifadagi banner bilan bir xil uslub).
 * Rasm: /mascot/<pose>.webp (shaffof fon).
 */
export type HeroPose = "auction" | "sell" | "orders" | "wallet" | "wallet-dive" | "profile" | "login" | "spin" | "empty" | "support";

export function mascotSrc(pose: string) { return `/mascot/${pose}.webp`; }

export default function PageHero({ pose, tag, title, text, children, tone = "red" }: {
  pose: HeroPose; tag?: string; title: React.ReactNode; text?: React.ReactNode; children?: React.ReactNode;
  tone?: "red" | "gold";
}) {
  const bg = tone === "gold" ? "from-[#4A2A05] via-[#22140A] to-[#0B0606]" : "from-[#5A0F12] via-[#2A0B0C] to-[#0B0606]";
  const glow = tone === "gold" ? "rgba(255,200,61,.45)" : "rgba(220,38,38,.5)";
  return (
    <section className="relative pt-8 sm:pt-14">
      <span aria-hidden className="ny-cap [--cap-top:2rem] sm:[--cap-top:3.5rem]" />
      {/* Avatar — kartadan tashqariga chiqib turadi, lekin boshi menyu ostiga kirmaydi (bo'limdan baland emas) */}
      <div className="absolute z-20 right-0 sm:right-6 top-0 bottom-0 w-[46%] sm:w-[30%] max-w-[300px] flex items-end justify-end pointer-events-none animate-fade-in">
        <img src={mascotSrc(pose)} alt="" aria-hidden draggable={false}
          className="max-h-full max-w-full w-auto h-auto object-contain object-bottom drop-shadow-[0_18px_30px_rgba(0,0,0,.7)] select-none" />
      </div>
      <div className={`relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br ${bg} min-h-[150px] sm:min-h-[190px]`}>
        <div className="absolute inset-0 opacity-[.07] pointer-events-none"
          style={{ backgroundImage: "radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)", backgroundSize: "22px 22px" }} />
        <div className="absolute -right-10 top-1/2 -translate-y-1/2 w-[420px] h-[420px] rounded-full blur-3xl pointer-events-none"
          style={{ background: `radial-gradient(circle, ${glow}, transparent 65%)` }} />
        <div className="relative z-30 p-4 sm:p-7 max-w-[58%] sm:max-w-[62%]">
          {tag && <span className="text-[10px] sm:text-[11px] font-extrabold tracking-[.2em] text-white/60 uppercase">{tag}</span>}
          <h1 className="mt-1 text-lg sm:text-3xl font-black uppercase leading-[1.05]">{title}</h1>
          {text && <p className="text-white/70 mt-1.5 text-[11px] sm:text-sm">{text}</p>}
          {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
        </div>
      </div>
    </section>
  );
}

/** Bo'sh holat ("hech narsa yo'q") — yelka qisgan avatar bilan */
export function EmptyState({ text, children }: { text: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="panel p-6 sm:p-8 text-center">
      <img src={mascotSrc("empty")} alt="" aria-hidden className="w-36 sm:w-44 h-auto mx-auto -mt-2 mb-2 select-none" draggable={false} />
      <p className="text-muted mb-4">{text}</p>
      {children}
    </div>
  );
}
