"use client";
import { useState } from "react";
import { supabase, errText } from "@/lib/supabase";
import { useTelegramBot } from "@/lib/useDeposit";

/**
 * Telegram bot orqali to'ldirish: botni ulash (webhook o'rnatish).
 * Bot foydalanuvchidan chekni qabul qilib, adminlarga "Tasdiqlash / Rad etish" tugmalari bilan yuboradi.
 * Balans faqat admin "Tasdiqlash"ni bosganda to'ldiriladi.
 */
export default function TelegramBotCard() {
  const saved = useTelegramBot();
  const [bot, setBot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const name = bot ?? saved;

  const connect = async () => {
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.functions.invoke("tg-bot", { body: { action: "setup" } });
    setBusy(false);
    if (error || data?.error) {
      let t = data?.error as string | undefined;
      if (!t && error && "context" in error) { try { t = (await (error as { context: Response }).context.json())?.error; } catch { /* */ } }
      return setMsg({ ok: false, t: t || errText(error) });
    }
    setBot(data.username);
    setMsg({ ok: true, t: `Bot ulandi: @${data.username}. Cheklar ${data.admins} ta admin chatiga keladi.` });
  };

  return (
    <div className="panel p-5 space-y-3">
      <p className="font-black uppercase text-sm">Telegram bot orqali to&apos;ldirish</p>
      <p className="text-xs text-muted">
        Botda: Hisob to&apos;ldirish → ID → &quot;Bu aniq sizmi?&quot; → summa → karta → chek. Chek sizga Telegramda
        <b className="text-white"> Tasdiqlash / Rad etish</b> tugmalari bilan va bu yerda (To&apos;ldirish bo&apos;limi) keladi.
        Balans faqat siz tasdiqlaganingizda to&apos;ldiriladi, foydalanuvchiga natija botda boradi.
      </p>
      <div className="rounded-xl bg-bg border border-line px-4 py-3 text-sm">
        Holat: {name
          ? <b className="text-win">ulangan — @{name}</b>
          : name === null ? <b className="text-accent">ulanmagan</b> : <span className="text-muted">…</span>}
      </div>
      <button disabled={busy} onClick={connect} className="btn-accent w-full">{busy ? "…" : name ? "Botni qayta ulash" : "Botni ulash"}</button>
      {msg && <p className={`text-sm font-bold ${msg.ok ? "text-win" : "text-lose"}`}>{msg.t}</p>}
      <p className="text-[11px] text-muted">
        Bot tokeni va admin chat ID lari Supabase → Edge Functions → Secrets da turadi
        (<code>TELEGRAM_BOT_TOKEN</code>, <code>TELEGRAM_ADMIN_CHAT_IDS</code>). Har bir admin botga bir marta <b>/start</b> yozgan bo&apos;lishi kerak.
      </p>
    </div>
  );
}
