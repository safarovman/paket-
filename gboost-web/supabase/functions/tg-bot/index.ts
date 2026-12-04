// Supabase Edge Function "tg-bot" — UzzDrop Telegram boti: balansni to'ldirish.
//
// Oqim:
//  1. Saytda foydalanuvchi olmos miqdorini tanlaydi → PAY-kod → botni /start PAY-kod bilan ochadi.
//  2. Bot karta raqami va summani beradi, chek (rasm/fayl) so'raydi.
//  3. Chek kelgach bot uni ADMINLARGA "Tasdiqlash / Rad etish" tugmalari bilan yuboradi.
//  4. Faqat admin "Tasdiqlash"ni bossa balans to'ldiriladi. Bot o'zi hech qachon pul qo'shmaydi.
//
// Xavfsizlik:
//  - Telegram so'rovlari maxfiy sarlavha (X-Telegram-Bot-Api-Secret-Token) bilan tekshiriladi.
//    Sarlavha qiymati service-role kalitidan HMAC orqali hosil qilinadi — hech qayerda saqlanmaydi.
//  - Tugmani bosgan odam TELEGRAM_ADMIN_CHAT_IDS ro'yxatida bo'lishi shart.
//  - Bazadagi bot_* funksiyalarini faqat service_role chaqira oladi.
//  - Sozlash (setWebhook) faqat saytdagi admin akkaunti bilan chaqiriladi.
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_IDS (notify-admin bilan bir xil).
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const ADMINS = (Deno.env.get("TELEGRAM_ADMIN_CHAT_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const RATE = 847; // 1 olmos = 847 so'm
const SITE = "https://uzdrop.ogiloyadirova.workers.dev";

const sb = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const grp = (n: number) => Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const olmos = (n: number) => `${grp(n)} olmos`;
const som = (n: number) => `${grp(n * RATE)} so'm`;
const esc = (s: unknown) => String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));
const card4 = (c: string) => c.replace(/\D/g, "").replace(/(.{4})/g, "$1 ").trim();

async function webhookSecret(): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SERVICE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("uzzdrop-tg-webhook")));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

async function tg(method: string, body: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return r.json().catch(() => ({ ok: false }));
}
const send = (chat_id: number | string, text: string, extra: Record<string, unknown> = {}) =>
  tg("sendMessage", { chat_id, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });

const siteBtn = { inline_keyboard: [[{ text: "UzzDrop saytini ochish", url: `${SITE}/wallet/` }]] };

// ---------- Foydalanuvchi xabarlari ----------
async function onStart(chat: number, arg: string) {
  if (!/^PAY-[A-Z0-9-]{3,20}$/i.test(arg)) {
    return send(chat,
      "👋 <b>UzzDrop</b> botiga xush kelibsiz!\n\nBalansni to'ldirish uchun saytda <b>Balans</b> bo'limiga kiring, olmos miqdorini tanlang va " +
      "<b>«Telegram bot orqali to'ldirish»</b> tugmasini bosing — shu yerga qaytasiz.", { reply_markup: siteBtn });
  }
  const { data, error } = await sb.rpc("bot_start", { p_code: arg, p_chat: chat });
  if (error) return send(chat, "⚠️ Xatolik yuz berdi. Birozdan keyin qayta urinib ko'ring.");
  const r = data as Record<string, any>;
  if (r.error) {
    const t: Record<string, string> = {
      not_found: "So'rov topilmadi. Saytdan qaytadan boshlang.",
      closed: r.status === "approved" ? "Bu so'rov allaqachon tasdiqlangan ✅" : "Bu so'rov yopilgan.",
      other_chat: "Bu so'rov boshqa Telegram akkauntga bog'langan.",
      expired: "So'rov muddati o'tgan (24 soat). Saytdan yangisini yarating.",
    };
    return send(chat, `⚠️ ${t[r.error] ?? "So'rovni ochib bo'lmadi."}`, { reply_markup: siteBtn });
  }
  const card = r.card ? `<code>${esc(card4(r.card))}</code>${r.owner ? `\n👤 ${esc(r.owner)}` : ""}` : "<i>Karta raqamini admin yuboradi</i>";
  return send(chat,
    `💎 <b>Balansni to'ldirish</b>\n\n` +
    `🆔 UzzDrop ID: <b>${esc(r.public_id)}</b>\n` +
    `💎 Olmos: <b>${olmos(r.amount)}</b>\n` +
    `💳 To'lov summasi: <b>${som(r.amount)}</b>\n` +
    `🔖 So'rov: <code>${esc(r.code)}</code>\n\n` +
    `<b>To'lov kartasi:</b>\n${card}\n\n` +
    `1) Aynan <b>${som(r.amount)}</b> o'tkazing.\n` +
    `2) To'lov chekini (skrinshot yoki fayl) <b>shu chatga yuboring</b>.\n` +
    `3) Admin tekshirib tasdiqlagach, olmoslar balansingizga tushadi.\n\n` +
    `⚠️ Bot pulni o'zi tasdiqlamaydi — har bir to'lovni admin tekshiradi.`);
}

async function onReceipt(chat: number, from: Record<string, any>, fileId: string, isPhoto: boolean) {
  const { data, error } = await sb.rpc("bot_receipt", { p_chat: chat });
  if (error) return send(chat, "⚠️ Xatolik yuz berdi. Birozdan keyin qayta yuboring.");
  const r = data as Record<string, any>;
  if (r.error === "no_pending") {
    return send(chat, "Ochiq to'ldirish so'rovi topilmadi. Avval saytda <b>Balans</b> bo'limidan so'rov yarating.", { reply_markup: siteBtn });
  }
  if (r.error === "too_fast") return send(chat, "⏳ Chek qabul qilingan. Admin javobini kuting.");

  const who = from.username ? `@${esc(from.username)}` : esc([from.first_name, from.last_name].filter(Boolean).join(" "));
  const caption =
    `💳 <b>Yangi to'lov cheki</b>\n\n` +
    `🆔 ID <b>${esc(r.public_id)}</b> — ${esc(r.username ?? "")}${r.telegram ? ` (@${esc(r.telegram)})` : ""}\n` +
    `✈️ Telegram: ${who} (<code>${chat}</code>)\n` +
    `💎 ${olmos(r.amount)} = <b>${som(r.amount)}</b>\n` +
    `🔖 <code>${esc(r.code)}</code>\n\n` +
    `Pul kartaga tushganini tekshiring, keyin tasdiqlang.`;
  const kb = { inline_keyboard: [[
    { text: "✅ Tasdiqlash", callback_data: `ok:${r.id}` },
    { text: "❌ Rad etish", callback_data: `no:${r.id}` },
  ]] };
  let sent = 0;
  for (const a of ADMINS) {
    const res = await tg(isPhoto ? "sendPhoto" : "sendDocument", {
      chat_id: a, [isPhoto ? "photo" : "document"]: fileId, caption, parse_mode: "HTML", reply_markup: kb,
    });
    if (res?.ok) sent++;
  }
  if (!sent) return send(chat, "⚠️ Chekni adminga yuborib bo'lmadi. Iltimos, saytdagi Telegram admin orqali murojaat qiling.");
  return send(chat, `✅ Chek adminga yuborildi.\n\nAdmin tekshirib tasdiqlagach, <b>${olmos(r.amount)}</b> balansingizga tushadi va shu yerga xabar keladi.`);
}

// ---------- Admin tugmasi ----------
async function onCallback(q: Record<string, any>) {
  const fromId = String(q.from?.id ?? "");
  const [act, id] = String(q.data ?? "").split(":");
  if (!ADMINS.includes(fromId)) return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Faqat admin uchun", show_alert: true });
  if (!["ok", "no"].includes(act) || !/^[0-9a-f-]{36}$/i.test(id ?? "")) return tg("answerCallbackQuery", { callback_query_id: q.id });

  const by = q.from?.username ? `@${q.from.username}` : fromId;
  const { data, error } = await sb.rpc("bot_review", { p_id: id, p_approve: act === "ok", p_by: by });
  const r = (data ?? {}) as Record<string, any>;
  if (error || r.error) {
    const msg = r.error === "closed" ? `Allaqachon ko'rib chiqilgan (${r.status === "approved" ? "tasdiqlangan" : "rad etilgan"})` : "Xatolik";
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: msg, show_alert: true });
    if (r.error === "closed" && q.message) await tg("editMessageReplyMarkup", { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
    return;
  }
  const ok = r.status === "approved";
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: ok ? "Tasdiqlandi ✅" : "Rad etildi ❌" });
  if (q.message) {
    const old = q.message.caption ?? q.message.text ?? "";
    await tg(q.message.caption !== undefined ? "editMessageCaption" : "editMessageText", {
      chat_id: q.message.chat.id, message_id: q.message.message_id,
      ...(q.message.caption !== undefined ? { caption: `${old}\n\n${ok ? "✅ TASDIQLANDI" : "❌ RAD ETILDI"} — ${by}` } : { text: `${old}\n\n${ok ? "✅ TASDIQLANDI" : "❌ RAD ETILDI"} — ${by}` }),
      reply_markup: { inline_keyboard: [] },
    });
  }
  if (r.chat) {
    await send(r.chat, ok
      ? `✅ <b>To'lov tasdiqlandi!</b>\n\n💎 +${olmos(r.amount)} balansingizga qo'shildi.\n💼 Balans: <b>${olmos(r.balance ?? 0)}</b>`
      : `❌ <b>To'lov tasdiqlanmadi.</b>\n\nSo'rov: <code>${esc(r.code)}</code>\nSavol bo'lsa, saytdagi admin bilan bog'laning.`,
      { reply_markup: siteBtn });
  }
}

// ---------- Sozlash (saytdagi admin tugmasi) ----------
async function setup(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  const user = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await user.auth.getUser();
  if (!u?.user) return json({ error: "Avval tizimga kiring" }, 401);
  const { data: p } = await sb.from("profiles").select("is_admin").eq("id", u.user.id).maybeSingle();
  if (!p?.is_admin) return json({ error: "Faqat admin" }, 403);
  if (!TOKEN) return json({ error: "TELEGRAM_BOT_TOKEN sozlanmagan" }, 500);

  const me = await tg("getMe", {});
  if (!me?.ok) return json({ error: "Bot tokeni noto'g'ri" }, 400);
  const hook = await tg("setWebhook", {
    url: `${URL_}/functions/v1/tg-bot`, secret_token: await webhookSecret(),
    allowed_updates: ["message", "callback_query"], drop_pending_updates: true,
  });
  if (!hook?.ok) return json({ error: "Webhook o'rnatilmadi: " + (hook?.description ?? "") }, 400);
  await tg("setMyCommands", { commands: [{ command: "start", description: "Balansni to'ldirish" }] });
  await sb.rpc("bot_set_info", { p_username: me.result.username });
  return json({ ok: true, username: me.result.username, admins: ADMINS.length });
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return new Response("POST kerak", { status: 405 });

  // Telegram'dan kelgan so'rov — maxfiy sarlavha bilan
  const secret = req.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (secret !== null) {
    if (secret !== await webhookSecret()) return new Response("forbidden", { status: 403 });
    const upd = await req.json().catch(() => null);
    try {
      if (upd?.callback_query) await onCallback(upd.callback_query);
      else if (upd?.message?.chat?.type === "private") {
        const m = upd.message, chat = m.chat.id as number;
        const text = String(m.text ?? "");
        if (text.startsWith("/start")) await onStart(chat, text.split(/\s+/)[1] ?? "");
        else if (m.photo?.length) await onReceipt(chat, m.from ?? {}, m.photo[m.photo.length - 1].file_id, true);
        else if (m.document?.file_id) await onReceipt(chat, m.from ?? {}, m.document.file_id, false);
        else await send(chat, "To'lov chekini <b>rasm</b> yoki <b>fayl</b> qilib yuboring.\nYangi so'rov uchun saytdagi Balans bo'limiga kiring.", { reply_markup: siteBtn });
      }
    } catch (e) { console.error("tg-bot", e); }
    return new Response("ok"); // Telegram qayta yubormasligi uchun doim 200
  }

  // Saytdan: admin botni ulaydi
  const body = await req.json().catch(() => ({}));
  if (body?.action === "setup") return setup(req);
  return json({ error: "noma'lum so'rov" }, 400);
});
