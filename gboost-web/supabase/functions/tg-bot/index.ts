// Supabase Edge Function "tg-bot" — UzzDrop Telegram boti: hisobni to'ldirish (to'liq bot ichida).
//
// Foydalanuvchi:  ➕ Hisob to'ldirish → UzzDrop ID → "Bu aniq sizmi?" → summa (so'm) → "Barcha ilovalardan"
//                 → karta ma'lumoti → chek (rasm/fayl) → "Admin tasdiqlashini kuting"
// Admin:          chek Telegramga (✅ Tasdiqlash / ❌ Rad etish / 🗑 O'chirish) va admin panelga keladi.
//                 Balans FAQAT admin tasdiqlaganda to'ldiriladi — bot o'zi hech qachon pul qo'shmaydi.
//
// Xavfsizlik:
//  - Telegram so'rovlari maxfiy sarlavha bilan tekshiriladi (service-role kalitidan HMAC, hech qayerda saqlanmaydi).
//  - Admin tugmalari faqat TELEGRAM_ADMIN_CHAT_IDS dagi odamlar uchun ishlaydi.
//  - bot_* funksiyalarini faqat service_role chaqira oladi; "setup" va "receipt" — saytdagi admin akkaunti bilan.
//  - Cheklar Supabase'da saqlanmaydi (faqat Telegram file_id).
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_IDS.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const ADMINS = (Deno.env.get("TELEGRAM_ADMIN_CHAT_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const RATE = 847;            // 1 olmos = 847 so'm
const MIN = 10_000, MAX = 10_000_000; // so'm
const SITE = "https://uzdrop.ogiloyadirova.workers.dev";
const SUPPORT = "perdeloto";

const B_TOPUP = "➕ Hisob to'ldirish";
const B_CANCEL = "⬅️ Bekor qilish";

const sb = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const grp = (n: number) => Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const esc = (s: unknown) => String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));
const card4 = (c: string) => c.replace(/\D/g, "").replace(/(.{4})/g, "$1 ").trim();
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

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

const mainKb = { keyboard: [[{ text: B_TOPUP }]], resize_keyboard: true, is_persistent: true };
const idsKb = (ids: number[]) => ({
  keyboard: [...ids.slice(0, 5).map((i) => [{ text: String(i) }]), [{ text: B_CANCEL }]],
  resize_keyboard: true, one_time_keyboard: true,
});
const cancelKb = { keyboard: [[{ text: B_CANCEL }]], resize_keyboard: true };

// ---------- Suhbat holati ----------
type Sess = { chat_id: number; step: string; profile_id: string | null; som: number | null; known_ids: number[] };
async function getSess(chat: number): Promise<Sess> {
  const { data } = await sb.from("tg_sessions").select("*").eq("chat_id", chat).maybeSingle();
  return (data as Sess) ?? { chat_id: chat, step: "idle", profile_id: null, som: null, known_ids: [] };
}
async function setSess(chat: number, patch: Partial<Sess>) {
  await sb.from("tg_sessions").upsert({ chat_id: chat, ...patch, updated_at: new Date().toISOString() });
}

// ---------- Foydalanuvchi oqimi ----------
async function welcome(chat: number) {
  await setSess(chat, { step: "idle" });
  return send(chat,
    "👋 <b>UzzDrop</b> botiga xush kelibsiz!\n\nBu yerda saytdagi hisobingizni to'ldirishingiz mumkin.\n" +
    `Pastdagi <b>${B_TOPUP}</b> tugmasini bosing.`, { reply_markup: mainKb });
}

async function askId(chat: number) {
  const s = await getSess(chat);
  await setSess(chat, { step: "ask_id", profile_id: null, som: null });
  return send(chat, "🆔 <b>UzzDrop ID</b> raqamingizni kiriting…\n\n<i>ID saytdagi profilingizda va Balans bo'limida ko'rsatilgan.</i>",
    { reply_markup: s.known_ids?.length ? idsKb(s.known_ids) : cancelKb });
}

async function onId(chat: number, text: string) {
  const id = Number(text.replace(/\D/g, ""));
  if (!id) return send(chat, "ID faqat raqamlardan iborat bo'ladi. Qaytadan kiriting…");
  const { data } = await sb.rpc("bot_find_profile", { p_public_id: id });
  const r = (data ?? {}) as Record<string, any>;
  if (!r.ok) return send(chat, `❌ <b>${esc(id)}</b> ID li foydalanuvchi topilmadi.\nIDni tekshirib, qaytadan kiriting…`);
  await setSess(chat, { step: "confirm", profile_id: r.id });
  await send(chat, "🔎 Foydalanuvchi topildi", { reply_markup: { remove_keyboard: true } });
  return send(chat,
    `🆔 <b>UzzDrop ID:</b> ${esc(r.public_id)}\n👤 <b>Ism:</b> ${esc(r.username ?? "—")}\n\nBu aniq sizmi?`,
    { reply_markup: { inline_keyboard: [
      [{ text: "✅ Ha, ishonchim komil", callback_data: `me:${r.public_id}` }],
      [{ text: "❌ Yo'q, boshqa ID", callback_data: "notme" }],
    ] } });
}

async function askSum(chat: number, publicId: number) {
  const s = await getSess(chat);
  if (s.step !== "confirm" || !s.profile_id) return askId(chat);
  const ids = [publicId, ...(s.known_ids ?? []).filter((x) => Number(x) !== publicId)].slice(0, 5);
  await setSess(chat, { step: "ask_sum", known_ids: ids });
  return send(chat,
    `⬇️ minimal summa <b>${grp(MIN)} so'm</b>\n⬆️ maksimal summa <b>${grp(MAX)} so'm</b>\n\n` +
    `💎 1 olmos = ${grp(RATE)} so'm\n\nSummani kiriting (so'mda)…`, { reply_markup: cancelKb });
}

async function onSum(chat: number, text: string) {
  const som = Number(text.replace(/\D/g, ""));
  if (!som || som < MIN) return send(chat, `❗ Minimal summa ${grp(MIN)} so'm. Qaytadan kiriting…`);
  if (som > MAX) return send(chat, `❗ Maksimal summa ${grp(MAX)} so'm. Qaytadan kiriting…`);
  await setSess(chat, { step: "method", som });
  return send(chat,
    `💳 Summa: <b>${grp(som)} so'm</b> → 💎 <b>${grp(Math.floor(som / RATE))} olmos</b>\n\nQaysi to'lov usuli orqali to'lov qilmoqchisiz?`,
    { reply_markup: { inline_keyboard: [[{ text: "✅ BARCHA ILOVALARDAN", callback_data: "pay" }]] } });
}

async function onPay(chat: number) {
  const s = await getSess(chat);
  if (s.step !== "method" || !s.profile_id || !s.som) return askId(chat);
  const { data, error } = await sb.rpc("bot_create_deposit", { p_chat: chat, p_profile: s.profile_id, p_som: s.som });
  const r = (data ?? {}) as Record<string, any>;
  if (error || !r.ok) {
    const t: Record<string, string> = {
      min: `Minimal summa ${grp(MIN)} so'm.`, max: `Maksimal summa ${grp(MAX)} so'm.`,
      too_many: "Sizda 3 ta tasdiqlanmagan so'rov bor. Admin javobini kuting.",
      rate: "Juda ko'p so'rov. 1 soatdan keyin urinib ko'ring.",
      disabled: `Hisob to'ldirish vaqtincha to'xtatilgan. ${r.message ?? ""}`,
      no_user: "Foydalanuvchi topilmadi.",
    };
    await setSess(chat, { step: "idle" });
    return send(chat, `⚠️ ${t[r.error] ?? "Xatolik yuz berdi. Keyinroq urinib ko'ring."}`, { reply_markup: mainKb });
  }
  await setSess(chat, { step: "receipt" });
  const card = r.card ? card4(r.card) : "";
  if (card) await send(chat, `${grp(r.som)} so'mni <code>${esc(card)}</code> kartaga o'tkazing.`);
  return send(chat,
    `👉 O'tkazish kerak: <b>${grp(r.som)} so'm</b>\n` +
    (card ? `👉 Karta: <code>${esc(card)}</code>${r.owner ? `\n👤 ${esc(r.owner)}` : ""}\n` : `👉 Karta: <i>admin yuboradi</i>\n`) +
    `💎 Hisobingizga: <b>${grp(r.amount)} olmos</b>\n🔖 So'rov: <code>${esc(r.code)}</code>\n\n` +
    `❗ To'lovni <b>30 daqiqa</b> ichida o'tkazing va <b>chekni (skrinshot) shu yerga yuboring</b>.\n` +
    `❗ To'lovni 2 ga bo'lib tashlamang.\n` +
    `❗ Admin chekni tekshirib tasdiqlagach, olmoslar hisobingizga tushadi.`,
    { reply_markup: cancelKb });
}

async function onReceipt(chat: number, from: Record<string, any>, fileId: string, isPhoto: boolean) {
  const { data, error } = await sb.rpc("bot_receipt2", { p_chat: chat, p_file: fileId, p_photo: isPhoto });
  const r = (data ?? {}) as Record<string, any>;
  if (error) return send(chat, "⚠️ Xatolik yuz berdi. Chekni qaytadan yuboring.");
  if (r.error === "no_pending") return send(chat, `Ochiq so'rov yo'q. Avval <b>${B_TOPUP}</b> tugmasini bosing.`, { reply_markup: mainKb });
  if (r.error === "too_fast") return send(chat, "⏳ Chekingiz qabul qilingan. Admin tasdiqlashini kuting.");

  const who = from.username ? `@${esc(from.username)}` : esc([from.first_name, from.last_name].filter(Boolean).join(" "));
  const caption =
    `💳 <b>Yangi to'lov cheki</b>\n\n` +
    `🆔 ID <b>${esc(r.public_id)}</b> — ${esc(r.username ?? "")}${r.telegram ? ` (@${esc(r.telegram)})` : ""}\n` +
    `✈️ Telegram: ${who} (<code>${chat}</code>)\n` +
    `💳 <b>${grp(r.som)} so'm</b> → 💎 ${grp(r.amount)} olmos\n` +
    `🔖 <code>${esc(r.code)}</code>\n\nPul kartaga tushganini tekshiring.`;
  const kb = { inline_keyboard: [[
    { text: "✅ Tasdiqlash", callback_data: `ok:${r.id}` },
    { text: "❌ Rad etish", callback_data: `no:${r.id}` },
  ]] };
  const msgs: { chat: string; msg: number }[] = [];
  for (const a of ADMINS) {
    const res = await tg(isPhoto ? "sendPhoto" : "sendDocument", {
      chat_id: a, [isPhoto ? "photo" : "document"]: fileId, caption, parse_mode: "HTML", reply_markup: kb,
    });
    if (res?.ok) msgs.push({ chat: a, msg: res.result.message_id });
  }
  await sb.rpc("bot_save_admin_msgs", { p_id: r.id, p_msgs: msgs });
  await setSess(chat, { step: "idle" });
  return send(chat, "✅ Chekingiz adminga yuborildi.\n\n⏳ <b>Admin tasdiqlashini kuting.</b> Natija shu yerga keladi.", { reply_markup: mainKb });
}

// ---------- Natijani foydalanuvchiga va adminlarga ----------
async function announce(r: Record<string, any>, by: string) {
  const ok = r.status === "approved";
  if (r.chat) {
    await send(r.chat, ok
      ? `✅ <b>Hisobingizni admin ko'rib tasdiqladi!</b>\n\n💎 +${grp(r.amount)} olmos hisobingizga qo'shildi.\n💼 Balans: <b>${grp(r.balance ?? 0)} olmos</b>`
      : `❌ <b>Uzr, sizda muammolar borligi uchun hisobingizni to'ldira olmadik.</b>\n\n🔖 So'rov: <code>${esc(r.code)}</code>\nSavollar bo'lsa: @${SUPPORT}`,
      { reply_markup: mainKb });
  }
  // Barcha adminlardagi chek xabarini yangilash: natija + 🗑 o'chirish tugmasi
  for (const m of (r.admin_msgs ?? []) as { chat: string; msg: number }[]) {
    await tg("editMessageReplyMarkup", {
      chat_id: m.chat, message_id: m.msg,
      reply_markup: { inline_keyboard: [
        [{ text: ok ? `✅ Tasdiqlandi — ${by}` : `❌ Rad etildi — ${by}`, callback_data: "noop" }],
        [{ text: "🗑 Chekni o'chirish", callback_data: "del" }],
      ] },
    });
  }
}

// ---------- Tugmalar ----------
async function onCallback(q: Record<string, any>) {
  const data = String(q.data ?? "");
  const chat = q.message?.chat?.id as number | undefined;
  const ack = (text?: string, alert = false) => tg("answerCallbackQuery", { callback_query_id: q.id, ...(text ? { text, show_alert: alert } : {}) });

  // Foydalanuvchi tugmalari
  if (data.startsWith("me:") && chat) { await ack(); await tg("editMessageReplyMarkup", { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); return askSum(chat, Number(data.slice(3))); }
  if (data === "notme" && chat) { await ack(); await tg("editMessageReplyMarkup", { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); return askId(chat); }
  if (data === "pay" && chat) { await ack(); await tg("editMessageReplyMarkup", { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); return onPay(chat); }
  if (data === "noop") return ack();

  // Admin tugmalari
  const fromId = String(q.from?.id ?? "");
  if (!ADMINS.includes(fromId)) return ack("Faqat admin uchun", true);
  if (data === "del" && chat) {
    const res = await tg("deleteMessage", { chat_id: chat, message_id: q.message.message_id });
    return ack(res?.ok ? "Chek o'chirildi" : "48 soatdan eski xabarni bot o'chira olmaydi — qo'lda o'chiring", !res?.ok);
  }
  const [act, id] = data.split(":");
  if (!["ok", "no"].includes(act) || !/^[0-9a-f-]{36}$/i.test(id ?? "")) return ack();
  const by = q.from?.username ? `@${q.from.username}` : fromId;
  const { data: rd, error } = await sb.rpc("bot_review", { p_id: id, p_approve: act === "ok", p_by: by });
  const r = (rd ?? {}) as Record<string, any>;
  if (error || r.error) {
    await ack(r.error === "closed" ? `Allaqachon ko'rib chiqilgan (${r.status === "approved" ? "tasdiqlangan" : "rad etilgan"})` : "Xatolik", true);
    return;
  }
  await ack(act === "ok" ? "Tasdiqlandi ✅" : "Rad etildi ❌");
  return announce(r, by);
}

// ---------- Xabarlar ----------
async function onMessage(m: Record<string, any>) {
  const chat = m.chat.id as number;
  const text = String(m.text ?? "").trim();
  if (m.photo?.length) return onReceipt(chat, m.from ?? {}, m.photo[m.photo.length - 1].file_id, true);
  if (m.document?.file_id) return onReceipt(chat, m.from ?? {}, m.document.file_id, false);
  if (text.startsWith("/start")) {
    const arg = text.split(/\s+/)[1] ?? "";
    const pre = arg.match(/^id(\d{3,12})$/i);           // saytdan: t.me/<bot>?start=id100245
    if (pre) { await setSess(chat, { step: "ask_id" }); return onId(chat, pre[1]); }
    return welcome(chat);
  }
  if (text === B_TOPUP) return askId(chat);
  if (text === B_CANCEL) return welcome(chat);

  const s = await getSess(chat);
  if (s.step === "ask_id") return onId(chat, text);
  if (s.step === "ask_sum") return onSum(chat, text);
  if (s.step === "receipt") return send(chat, "📎 To'lov chekini <b>rasm</b> yoki <b>fayl</b> qilib yuboring.");
  return send(chat, `Hisobni to'ldirish uchun <b>${B_TOPUP}</b> tugmasini bosing.`, { reply_markup: mainKb });
}

// ---------- Saytdan keladigan so'rovlar ----------
async function requireAdmin(req: Request): Promise<boolean> {
  const user = createClient(URL_, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await user.auth.getUser();
  if (!u?.user) return false;
  const { data: p } = await sb.from("profiles").select("is_admin").eq("id", u.user.id).maybeSingle();
  return !!p?.is_admin;
}

async function setup() {
  if (!TOKEN) return json({ error: "TELEGRAM_BOT_TOKEN sozlanmagan" }, 500);
  const me = await tg("getMe", {});
  if (!me?.ok) return json({ error: "Bot tokeni noto'g'ri" }, 400);
  const hook = await tg("setWebhook", {
    url: `${URL_}/functions/v1/tg-bot`, secret_token: await webhookSecret(),
    allowed_updates: ["message", "callback_query"], drop_pending_updates: true,
  });
  if (!hook?.ok) return json({ error: "Webhook o'rnatilmadi: " + (hook?.description ?? "") }, 400);
  await tg("setMyCommands", { commands: [{ command: "start", description: "Hisobni to'ldirish" }] });
  await tg("setMyDescription", { description: "UzzDrop — o'yin akkauntlari savdosi. Bu bot orqali saytdagi hisobingizni olmos bilan to'ldirasiz." });
  await sb.rpc("bot_set_info", { p_username: me.result.username });
  return json({ ok: true, username: me.result.username, admins: ADMINS.length });
}

async function receipt(id: string) {
  const { data } = await sb.rpc("bot_get_receipt", { p_id: id });
  const fileId = (data as Record<string, any> | null)?.file;
  if (!fileId) return json({ error: "Chek yo'q" }, 404);
  const f = await tg("getFile", { file_id: fileId });
  if (!f?.ok) return json({ error: "Chekni Telegramdan olib bo'lmadi" }, 404);
  const r = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${f.result.file_path}`);
  if (!r.ok) return json({ error: "Chekni yuklab bo'lmadi" }, 502);
  const ext = String(f.result.file_path).split(".").pop()?.toLowerCase();
  const type = ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return new Response(r.body, { headers: { ...CORS, "Content-Type": type, "Cache-Control": "private, no-store" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return new Response("POST kerak", { status: 405 });

  // 1) Telegram webhook
  const secret = req.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (secret !== null) {
    if (secret !== await webhookSecret()) return new Response("forbidden", { status: 403 });
    const upd = await req.json().catch(() => null);
    try {
      if (upd?.callback_query) await onCallback(upd.callback_query);
      else if (upd?.message?.chat?.type === "private") await onMessage(upd.message);
    } catch (e) { console.error("tg-bot", e); }
    return new Response("ok");
  }

  const body = await req.json().catch(() => ({}));
  // 2) Bazadan (admin panelda tasdiqlanganda) — natija bazadan o'qiladi va faqat bir marta yuboriladi
  if (body?.action === "notify" && typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id)) {
    const { data } = await sb.rpc("bot_take_notify", { p_id: body.id });
    const r = (data ?? {}) as Record<string, any>;
    if (r.ok) await announce(r, "sayt admini");
    return json({ ok: true });
  }
  // 3) Bazadan ulash: bir martalik kalit (tg_setup_tokens) — faqat baza egasi yarata oladi
  if (body?.action === "setup_db" && typeof body.token === "string" && body.token.length >= 32) {
    const { data: okTok } = await sb.rpc("bot_take_setup_token", { p_token: body.token });
    if (okTok !== true) return json({ error: "kalit noto'g'ri" }, 403);
    return setup();
  }
  // 4) Saytdagi admin: botni ulash / chekni ko'rish
  if (body?.action === "setup" || body?.action === "receipt") {
    if (!(await requireAdmin(req))) return json({ error: "Faqat admin" }, 403);
    if (body.action === "setup") return setup();
    if (typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id)) return receipt(body.id);
  }
  return json({ error: "noma'lum so'rov" }, 400);
});
