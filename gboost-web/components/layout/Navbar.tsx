"use client";
import Garland from "@/components/Garland";
import { NEW_YEAR } from "@/lib/uzdrop";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/components/UserProvider";
import { som } from "@/lib/uzdrop";
import Icon from "@/components/Icon";
import Olmos, { Jeton } from "@/components/Olmos";

const NAV = [
  { href: "/", label: "Akkauntlar", icon: "cart" },
  { href: "/auction", label: "Auksion", icon: "gavel" },
  { href: "/wallet", label: "Balans",     icon: "wallet" },
  { href: "/orders", label: "Arizalar",   icon: "inbox" },
  { href: "/games",  label: "O'yinlar",   icon: "dice" },
];

export default function Navbar() {
  const path = usePathname();
  const router = useRouter();
  const { user, profile } = useUser();
  const [menu, setMenu] = useState(false);

  const logout = async () => { await supabase.auth.signOut(); setMenu(false); router.push("/"); };
  const active = (href: string) => href === "/" ? path === "/" || path.startsWith("/market")
    : href === "/games" ? ["/games", "/case", "/mines"].some(p => path.startsWith(p)) : path.startsWith(href);

  return (
    <>
    <header className="sticky top-0 z-50 bg-bg/90 backdrop-blur border-b border-line">
      {FESTIVE && <Garland />}
      <div className="wrap flex items-center h-16 gap-4">
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <span className="relative">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-accent to-[#DC2626] grid place-items-center font-black text-[#1B1400] text-lg rotate-[-6deg]">U</span>
            {FESTIVE && <SantaHat />}
          </span>
          <span className="font-black text-xl tracking-tight">Uzz<span className="text-accent">Drop</span></span>
        </Link>

        <nav className="hidden md:flex items-center gap-1 ml-4">
          {NAV.map(n => (
            <Link key={n.href} href={n.href}
              className={clsx("inline-flex items-center px-3.5 py-2 rounded-lg text-[13px] font-extrabold uppercase tracking-wide transition-colors",
                active(n.href) ? "text-accent bg-accent/10" : "text-muted hover:text-white")}>
              <Icon name={n.icon} className="w-4 h-4 mr-1.5" />{n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {user ? (
            <>
              <Link href="/profile" title="Sizning ID raqamingiz"
                className="hidden sm:flex flex-col items-end leading-tight px-2">
                <span className="text-[10px] font-bold uppercase text-muted">ID</span>
                <span className="text-sm font-black text-accent">{profile?.public_id ?? "…"}</span>
              </Link>
              {(profile?.jetons ?? 0) > 0 && (
                <Link href="/wallet#jeton" title="Jetonlaringiz — olmosga yoki akkauntga almashtiriladi"
                  className="hidden sm:flex items-center rounded-xl bg-panel border border-line px-3 py-2 text-sm font-extrabold text-[#F5D58A]">
                  <Jeton n={profile?.jetons} icon="w-4 h-4" />
                </Link>
              )}
              <Link href="/wallet" className="flex items-center rounded-xl bg-panel border border-line overflow-hidden">
                <span className="px-3 py-2 text-sm font-extrabold text-accent whitespace-nowrap"><Olmos n={profile?.balance} icon="w-4 h-4" /></span>
                <span className="bg-accent text-[#1B1400] w-9 h-9 grid place-items-center font-black text-lg">+</span>
              </Link>
              <div className="relative">
                <button onClick={() => setMenu(!menu)}
                  className="w-10 h-10 rounded-xl bg-violet grid place-items-center font-black uppercase">
                  {(profile?.username || user.email || "?")[0]}
                </button>
                {menu && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
                    <div className="absolute right-0 top-12 z-50 w-56 panel p-1.5 shadow-2xl animate-fade-in">
                      <p className="px-3 pt-2 text-sm font-bold truncate">{profile?.username || user.email}</p>
                      <p className="px-3 pb-2 text-xs text-muted">ID: <b className="text-accent">{profile?.public_id ?? "—"}</b></p>
                      {[
                        { href: "/profile", l: "Inventar va profil", i: "user" },
                        { href: "/wallet",  l: "Balans", i: "wallet" },
                      ].map(i => (
                        <Link key={i.href} href={i.href} onClick={() => setMenu(false)}
                          className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-muted hover:text-white hover:bg-panel2"><Icon name={i.i} />{i.l}</Link>
                      ))}
                      <button onClick={logout} className="w-full flex items-center gap-2 text-left px-3 py-2 rounded-lg text-sm text-lose hover:bg-lose/10"><Icon name="logout" />Chiqish</button>
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <Link href="/login" className="btn-accent !py-2.5">Kirish</Link>
          )}
        </div>
      </div>

    </header>

    {/* Mobil: pastki kichik menyu (ekran tagida doim turadi) */}
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 flex border-t border-line bg-bg/95 backdrop-blur-md"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      {NAV.map(n => (
        <Link key={n.href} href={n.href}
          className={clsx("relative flex-1 pt-1.5 pb-1 flex flex-col items-center gap-0.5 text-[9px] font-bold",
            active(n.href) ? "text-accent" : "text-muted")}>
          <Icon name={n.icon} className="w-[18px] h-[18px]" />
          <span className="leading-none">{n.label}</span>
        </Link>
      ))}
    </nav>
    </>
  );
}

const FESTIVE = NEW_YEAR && process.env.NEXT_PUBLIC_SITE !== "admin";

/** Logoga qorbobo qalpoqchasi */
function SantaHat() {
  return (
    <svg aria-hidden viewBox="0 0 40 32" className="pointer-events-none absolute -top-[15px] -left-[6px] w-8 h-7 rotate-[-18deg] drop-shadow-[0_2px_2px_rgba(0,0,0,.5)]">
      <path d="M5 24 C 9 10, 20 2, 31 6 C 36 8, 37 14, 34 19 L 30 13 C 26 18, 18 22, 5 24 Z" fill="#E3262E" />
      <path d="M5 24 C 9 10, 20 2, 31 6 C 26 6, 16 12, 9 22 Z" fill="#FF4D55" opacity=".55" />
      <rect x="2" y="21" width="30" height="8" rx="4" fill="#F4F7FF" />
      <circle cx="34" cy="20" r="4.2" fill="#F4F7FF" />
    </svg>
  );
}
