"use client";
import { useState } from "react";
import { supabase, errText } from "@/lib/supabase";

/** Telegram botga yuborilgan chekni ko'rish (rasm Telegramdan olinadi, bazada saqlanmaydi) */
export default function ReceiptButton({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [type, setType] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const open = async () => {
    setBusy(true); setErr("");
    const { data, error } = await supabase.functions.invoke("tg-bot", { body: { action: "receipt", id } });
    setBusy(false);
    if (error || !(data instanceof Blob)) return setErr(error ? errText(error) : "Chekni ochib bo'lmadi");
    setType(data.type); setUrl(URL.createObjectURL(data));
  };
  const close = () => { if (url) URL.revokeObjectURL(url); setUrl(null); };

  return (
    <>
      <button type="button" disabled={busy} onClick={open} className="btn-ghost !py-2 !px-3 !text-xs">{busy ? "…" : "Chekni ko'rish"}</button>
      {err && <span className="text-lose text-xs font-bold">{err}</span>}
      {url && (
        <div className="fixed inset-0 z-[90] bg-black/85 grid place-items-center p-4" onClick={close}>
          <div className="max-w-3xl w-full" onClick={e => e.stopPropagation()}>
            <div className="flex justify-end mb-2"><button onClick={close} className="btn-ghost !py-1.5 !px-3">Yopish</button></div>
            {type.includes("pdf")
              ? <iframe src={url} className="w-full h-[80vh] rounded-xl bg-white" title="Chek" />
              : <img src={url} alt="To'lov cheki" className="max-h-[80vh] mx-auto rounded-xl" />}
          </div>
        </div>
      )}
    </>
  );
}
