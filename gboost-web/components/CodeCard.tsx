"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useUser } from "@/components/UserProvider";
import { accNo, botLink, som, toSom } from "@/lib/uzdrop";
import { useBot } from "@/lib/useDeposit";

/**
 * Xarid / spin / to'ldirishdan keyin chiqadigan oyna.
 * Akkaunt uchun: akkaunt ID (#1024) + maxfiy kod. Aloqa faqat Telegram bot orqali (admin nigi ko'rsatilmaydi).
 * Bot kodni adminga yuboradi, admin kodni tekshirib akkauntni bot chatida beradi.
 */
export default function CodeCard({ code, kind, title, amount, accountId }: {
  code: string; kind: "buy" | "spin" | "deposit"; title?: string; amount?: number; accountId?: string;
}) {
  const { profile } = useUser();
  const [copied, setCopied] = useState(false);
  const [contact, setContact] = useState<{ public_no: number | null; admin_telegram: string | null } | null>(null);

  useEffect(() => {
    if (!accountId) return;
    supabase.rpc("account_contact", { p_account: accountId }).then(({ data }) => data && setContact(data as any));
  }, [accountId]);

  const bot = useBot();
  const link = botLink(bot, `code_${code}`);
  const no = accNo(contact?.public_no);
  const head = kind === "deposit" ? "Balans to'ldirish" : kind === "spin" ? "Spin yutug'i" : "Akkaunt xaridi";
  const msg = [
    head,
    no ? `Akkaunt ID: ${no}` : "",
    `Kod: ${code}`,
    title ? `Akkaunt: ${title}` : "",
    amount ? (kind === "deposit" ? `Olmos: ${som(amount)} (${toSom(amount)})` : `Summa: ${som(amount)}`) : "",
    `Mening UzzDrop ID: ${profile?.public_id ?? "—"}`,
    kind === "deposit" ? "(To'lov chekini shu yerga yuboraman)" : "",
  ].filter(Boolean).join("\n");

  const copy = () => { navigator.clipboard.writeText(msg); setCopied(true); setTimeout(() => setCopied(false), 2000); };

  return (
    <div className="text-center">
      {no && (
        <div className="mb-3">
          <p className="text-xs font-extrabold uppercase text-muted">Akkaunt ID</p>
          <p className="text-3xl font-black">{no}</p>
        </div>
      )}
      <p className="text-xs font-extrabold uppercase text-muted">Maxfiy kod</p>
      <button onClick={copy} className="mt-1 w-full rounded-xl border-2 border-dashed border-accent bg-accent/5 py-3 text-2xl sm:text-3xl font-black tracking-widest text-accent">
        {code}
      </button>

      <div className="mt-4 rounded-xl bg-violet/10 border border-violet/30 p-3">
        <p className="text-xs text-muted">Admin bilan aloqa — rasmiy Telegram bot</p>
        <p className="text-lg font-black text-violet-light">@{bot}</p>
      </div>

      <ol className="text-left text-xs text-muted mt-4 space-y-1.5 list-decimal pl-5">
        <li>Pastdagi tugmani bosing — <b className="text-white">@{bot}</b> boti ochiladi va kodingiz adminga avtomatik yuboriladi.</li>
        {kind === "deposit"
          ? <li>To&apos;lov chekini (skrinshot) yuboring. Admin tekshirib balansingizni to&apos;ldiradi.</li>
          : <li>Admin kodni tekshiradi va akkaunt login/parolini Telegramda beradi.</li>}
        <li>Kodni faqat <b className="text-white">@{bot}</b> boti orqali bering. Boshqa hech kimga bermang — admin sizga o&apos;zi birinchi yozmaydi.</li>
      </ol>
      <div className="grid gap-2 mt-4">
        <a href={link} target="_blank" rel="noopener noreferrer" className="btn-accent">Telegram bot orqali yuborish</a>
        <button onClick={copy} className="btn-ghost">{copied ? "Nusxalandi" : "Xabarni nusxalash"}</button>
      </div>
    </div>
  );
}
