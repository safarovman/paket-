"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useUser } from "@/components/UserProvider";
import { COMMISSION, botLink } from "@/lib/uzdrop";
import { useBot } from "@/lib/useDeposit";
import Icon, { GameIcon } from "@/components/Icon";
import PageHero, { EmptyState } from "@/components/PageHero";

function Sell() {
  const params = useSearchParams();
  const { user, profile } = useUser();
  const [quick, setQuick] = useState(params.get("quick") === "1");
  useEffect(() => { setQuick(params.get("quick") === "1"); }, [params]);
  const [copied, setCopied] = useState(false);
  const bot = useBot();

  const who = profile?.email || user?.email || "";
  const message = [
    quick ? "Salom! Akkauntimni TEZ SOTMOQCHIMAN." : "Salom! Akkauntimni UzzDrop bozorida sotmoqchiman.",
    "",
    `UzzDrop akkauntim: ${who}`,
    `ID: ${user?.id ?? ""}`,
    "",
    "O'yin: ",
    "Rank / daraja: ",
    "Skinlar / qahramonlar: ",
    quick ? "Qancha so'rayman: " : "Sotuv narxi: ",
    "",
    "(Skrinshotlarni shu yerga yuboraman)",
  ].join("\n");

  return (
    <div className="wrap py-6 max-w-3xl">
      <div className="mb-5">
        <PageHero pose="sell" tag="Sotish" title={<>Akkauntingizni <span className="text-accent">olmosga</span> aylantiring</>}
          text={<>Sotish Telegram orqali — admin akkauntni tekshiradi va o&apos;zi saytga joylaydi.</>} />
      </div>

      <div className="grid sm:grid-cols-2 gap-3 mb-6">
        {[
          { q: false, i: "cart", t: "Bozorga qo'yish", d: `Narxni o'zingiz aytasiz. Sotilganda ${100 - COMMISSION * 100}% balansingizga tushadi.` },
          { q: true,  i: "zap", t: "Tez sotish",      d: "UzzDrop akkauntni o'zi sotib oladi — admin tasdiqlashi bilan olmoslar darhol balansda." },
        ].map(o => (
          <button key={o.t} type="button" onClick={() => setQuick(o.q)}
            className={`panel p-4 text-left transition-colors ${quick === o.q ? "!border-accent bg-accent/5" : "hover:border-violet"}`}>
            <Icon name={o.i} className="w-7 h-7 text-accent" />
            <p className="font-black uppercase mt-1">{o.t}</p>
            <p className="text-xs text-muted mt-1">{o.d}</p>
          </button>
        ))}
      </div>

      <div className="panel p-5">
        <p className="font-black uppercase mb-4">Qanday ishlaydi</p>
        <ol className="space-y-3">
          {[
            ["Tizimga kiring", "Olmoslar aynan shu UzzDrop akkauntingiz balansiga tushadi."],
            ["Telegram botimizga yozing", `@${bot} boti ochiladi — pastdagi tayyor xabarni nusxalab yuboring va skrinshotlarni qo'shing.`],
            ["Skrinshotlar va ma'lumotlarni yuboring", "Rank, skinlar, inventar rasmlari. Login/parolni admin so'raganda berasiz."],
            ["Admin tekshiradi va saytga joylaydi", quick ? "Narx kelishilgach olmoslar darhol balansingizga tushadi." : "E'lon rasmlari bilan bozorda paydo bo'ladi."],
            [quick ? "Olmoslarni ishlating" : "Sotilganda olmos keladi", quick ? "Balansdagi olmoslarga boshqa akkaunt sotib oling." : "Xaridor sotib olishi bilan olmoslar balansingizda."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="w-7 h-7 shrink-0 rounded-lg bg-violet grid place-items-center font-black text-sm">{i + 1}</span>
              <div><p className="font-bold text-sm">{t}</p><p className="text-xs text-muted">{d}</p></div>
            </li>
          ))}
        </ol>

        {user ? (
          <>
            <div className="mt-5 bg-bg border border-line rounded-xl p-3 text-xs text-muted whitespace-pre-line font-mono max-h-48 overflow-y-auto">{message}</div>
            <div className="grid sm:grid-cols-2 gap-2 mt-3">
              <a href={botLink(bot, "sell")} target="_blank" rel="noopener noreferrer" className={quick ? "btn-accent" : "btn-violet"}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M9.8 15.6 9.4 20c.6 0 .9-.3 1.2-.6l2.9-2.8 6 4.4c1.1.6 1.9.3 2.2-1L24 3.6c.4-1.6-.6-2.3-1.6-1.9L1.1 10c-1.5.6-1.5 1.4-.3 1.8l5.5 1.7L19 5.5c.6-.4 1.1-.2.7.2" /></svg>
                Telegramda yozish
              </a>
              <button onClick={() => { navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="btn-ghost">
                {copied ? "Nusxalandi" : "Xabarni nusxalash"}
              </button>
            </div>
          </>
        ) : (
          <Link href="/login" className="btn-accent w-full mt-5">Avval tizimga kiring</Link>
        )}
      </div>

      <p className="text-xs text-muted mt-4"><Icon name="lock" className="w-3.5 h-3.5 mr-1" />Login va parolingiz faqat admin va xaridorga ko&apos;rinadi. Admin hech qachon kartangiz PIN-kodi yoki SMS kodini so&apos;ramaydi.</p>
    </div>
  );
}

export default function Page() { return <Suspense><Sell /></Suspense>; }
