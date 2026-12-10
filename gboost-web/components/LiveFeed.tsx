"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { SPIN_ENABLED, num, rarity, type Spin } from "@/lib/uzdrop";
import { JetonIcon, OlmosIcon } from "@/components/Olmos";
import { GameIcon } from "@/components/Icon";

/** Tepadagi jonli yutuqlar lentasi (spin yoqilganda) */
export default function LiveFeed() {
  return SPIN_ENABLED ? <Feed /> : null;
}

/** Yutuq rangi: akkaunt — narxiga qarab, jeton/olmos — keys narxiga nisbatan */
function tone(s: Spin) {
  if (s.prize_kind === "account" || (!s.prize_kind && s.title)) return rarity(s.value);
  const x = s.cost ? s.value / s.cost : 0;
  if (x >= 5) return { name: "Afsonaviy", color: "#FFC83D" };
  if (x >= 2) return { name: "Epik", color: "#FF4D6A" };
  if (x >= 0.6) return { name: "Noyob", color: "#A08BFF" };
  if (x >= 0.3) return { name: "Kam", color: "#3D8BFF" };
  return { name: "Oddiy", color: "#7F89B0" };
}

function Feed() {
  const [spins, setSpins] = useState<Spin[]>([]);

  useEffect(() => {
    supabase.from("spins").select("id,username,case_name,title,game,value,created_at,img,prize_kind,cost")
      .order("created_at", { ascending: false }).limit(20)
      .then(({ data }) => data && setSpins(data as Spin[]));
    const ch = supabase.channel("live-spins")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "spins" },
        p => setSpins(s => [p.new as Spin, ...s].slice(0, 20)))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  return (
    <div className="relative border-b border-line bg-gradient-to-b from-[#0B0710] to-[#060404]">
      <div className="flex items-stretch h-[76px]">
        <div className="hidden sm:flex flex-col justify-center items-center gap-0.5 px-5 border-r border-line shrink-0 bg-[radial-gradient(circle_at_50%_30%,rgba(43,214,123,.12),transparent_70%)]">
          <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-win">
            <span className="relative flex w-2 h-2"><span className="absolute inset-0 rounded-full bg-win animate-ping opacity-70" /><span className="relative w-2 h-2 rounded-full bg-win" /></span> Live
          </span>
          <span className="text-[10px] text-muted font-extrabold uppercase tracking-wider">yutuqlar</span>
        </div>
        <div className="relative flex-1 min-w-0">
          <div className="flex gap-2 overflow-hidden px-2 pt-2.5 pb-1.5 h-full">
            {spins.length === 0 && (
              <p className="text-muted text-xs self-center px-3">Hali spinlar yo&apos;q — birinchi bo&apos;ling!</p>
            )}
            {spins.map(s => {
              const t = tone(s);
              const isJeton = s.prize_kind === "jeton";
              return (
                <div key={s.id} title={`${s.username ?? "Foydalanuvchi"} • ${s.case_name ?? ""}`}
                  className="snowcap relative w-[168px] shrink-0 rounded-xl overflow-visible animate-ticker-in">
                  <div className="absolute inset-0 rounded-xl border bg-panel overflow-hidden" style={{ borderColor: `${t.color}40` }}>
                    <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 22% 70%, ${t.color}38, transparent 60%)` }} />
                    <div className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${t.color}, transparent)` }} />
                  </div>
                  <div className="relative flex items-center gap-2 h-full px-2">
                    <div className="w-11 h-11 shrink-0 grid place-items-center">
                      {s.img
                        ? <img src={s.img} alt="" draggable={false} className="max-w-full max-h-full object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,.7)]" />
                        : isJeton ? <JetonIcon className="w-8 h-8" /> : <OlmosIcon className="w-8 h-8" />}
                    </div>
                    <div className="min-w-0 leading-tight">
                      <p className="text-[10px] text-muted truncate"><GameIcon game={s.game} className="w-3 h-3 mr-0.5" />{s.username ?? "Mehmon"}</p>
                      <p className="text-[11px] font-bold truncate text-white/90">{s.title ?? (isJeton ? "Jeton" : "Olmos")}</p>
                      <p className="flex items-center gap-1 text-[12px] font-black" style={{ color: t.color }}>
                        {num(s.value)}{isJeton ? <JetonIcon className="w-3.5 h-3.5" /> : <OlmosIcon className="w-3.5 h-3.5" />}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#060404] to-transparent" />
        </div>
      </div>
    </div>
  );
}
