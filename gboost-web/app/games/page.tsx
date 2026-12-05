"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/components/UserProvider";
import PageHero from "@/components/PageHero";
import { Jeton } from "@/components/Olmos";

interface Hub { case_img: string | null; mines_img: string | null }

/** Bombalar kartasi uchun vaqtinchalik rasm (admin o'z rasmini yuklaguncha) */
function MinesArt() {
  return (
    <svg viewBox="0 0 200 160" className="h-full w-auto drop-shadow-[0_14px_28px_rgba(0,0,0,.7)]">
      <defs>
        <radialGradient id="bb" cx=".38" cy=".35" r=".7"><stop offset="0" stopColor="#5A4646" /><stop offset=".6" stopColor="#1C1414" /><stop offset="1" stopColor="#070404" /></radialGradient>
        <radialGradient id="fl" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#FFF4C2" /><stop offset=".45" stopColor="#FFC83D" /><stop offset="1" stopColor="#FF4D6A" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="150" cy="28" r="26" fill="url(#fl)" />
      <path d="M118 56c6-14 16-22 30-26" stroke="#C9B48A" strokeWidth="5" fill="none" strokeLinecap="round" />
      <rect x="104" y="50" width="22" height="16" rx="3" transform="rotate(-40 115 58)" fill="#2A2020" stroke="#FFC83D" strokeWidth="2" />
      <circle cx="88" cy="96" r="52" fill="url(#bb)" stroke="#FF4D6A" strokeWidth="3" />
      <ellipse cx="70" cy="76" rx="14" ry="9" fill="#fff" fillOpacity=".16" transform="rotate(-30 70 76)" />
      <g fill="#FFC83D">
        <path d="M168 110l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
        <path d="M30 40l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" opacity=".8" />
      </g>
    </svg>
  );
}

function GameCard({ href, title, text, tag, img, fallback, glow }: {
  href: string; title: string; text: string; tag: string; img: string | null; fallback: React.ReactNode; glow: string;
}) {
  return (
    <Link href={href} className="group relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-[#2A0B0C] via-[#160A0A] to-[#0B0606] p-5 sm:p-6 min-h-[220px] flex flex-col justify-end hover:-translate-y-1 hover:border-accent/50 transition-all">
      <div className="absolute -right-10 -top-10 w-72 h-72 rounded-full blur-3xl opacity-60 group-hover:opacity-90 transition-opacity" style={{ background: `radial-gradient(circle, ${glow}, transparent 65%)` }} />
      <div className="absolute right-2 top-2 bottom-12 w-[55%] flex items-center justify-end pointer-events-none group-hover:scale-105 transition-transform duration-300">
        {img ? <img src={img} alt="" className="h-full w-auto object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,.7)]" /> : fallback}
      </div>
      <div className="relative z-10 max-w-[55%]">
        <span className="text-[10px] font-extrabold tracking-[.2em] text-white/60 uppercase">{tag}</span>
        <p className="text-2xl sm:text-3xl font-black uppercase leading-none mt-1">{title}</p>
        <p className="text-xs sm:text-sm text-white/70 mt-2">{text}</p>
        <span className="btn-accent !py-2 !px-4 text-sm mt-4 inline-block">O&apos;ynash</span>
      </div>
    </Link>
  );
}

export default function GamesPage() {
  const { profile } = useUser();
  const [hub, setHub] = useState<Hub>({ case_img: null, mines_img: null });
  useEffect(() => {
    supabase.from("site_settings").select("value").eq("key", "games_hub").maybeSingle()
      .then(({ data }) => { if (data?.value) setHub(data.value as Hub); });
  }, []);

  return (
    <div className="wrap py-6 space-y-6">
      <PageHero pose="spin" tone="gold" tag="O'yinlar" title={<>O&apos;ynang — <span className="text-accent">jeton yutib oling</span></>}
        text={<>Keyslardan jeton va akkauntlar tushadi, Bombalarda jetoningizni ko&apos;paytirasiz.</>}>
        {(profile?.jetons ?? 0) > 0 && <span className="chip bg-black/40 text-[#F5D58A] !text-sm">Sizda: <Jeton n={profile?.jetons} className="ml-1 font-black" /></span>}
      </PageHero>
      <div className="grid md:grid-cols-2 gap-5">
        <GameCard href="/case" tag="Jackpot" title="Keyslar" glow="rgba(255,200,61,.45)"
          text="Keys oching: olmos, jeton yoki akkauntning o'zi tushadi."
          img={hub.case_img ?? "/mascot/spin.webp"} fallback={null} />
        <GameCard href="/mines" tag="Yangi" title="Bombalar" glow="rgba(255,77,106,.5)"
          text="Jeton tiking, kataklarni oching va bombadan qoching."
          img={hub.mines_img ?? "/games/mines.webp"} fallback={<MinesArt />} />
      </div>
    </div>
  );
}
