// Supabase Edge Function "tg-bot" — UzzDrop Telegram boti: hisobni to'ldirish (to'liq bot ichida).
//
// Foydalanuvchi:  ➕ Hisob to'ldirish → UzzDrop ID → "Bu aniq sizmi?" → summa (so'm) → "Barcha ilovalardan"
//                 → karta ma'lumoti → chek (rasm/fayl) → "Admin tasdiqlashini kuting"
// Admin:          chek Telegramga (✅ Tasdiqlash / ❌ Rad etish / 🗑 O'chirish) va admin panelga keladi.
//                 "Tasdiqlash" balansni TO'LDIRMAYDI — admin admin panelda ID ni yozib o'zi to'ldiradi,
//                 shunda foydalanuvchiga botda "Hisobingiz to'ldirildi" xabari boradi.
//
// Xavfsizlik:
//  - Telegram so'rovlari maxfiy sarlavha bilan tekshiriladi (service-role kalitidan HMAC, hech qayerda saqlanmaydi).
//  - Admin tugmalari faqat TELEGRAM_ADMIN_CHAT_IDS dagi odamlar uchun ishlaydi.
//  - bot_* funksiyalarini faqat service_role chaqira oladi; "setup" va "receipt" — saytdagi admin akkaunti bilan.
//  - Cheklar Supabase'da saqlanmaydi (faqat Telegram file_id).
//  - Bot faqat 2 ish qiladi: hisob to'ldirish va maxfiy kod yuborish (savol-javob yo'q, admin nigi ko'rsatilmaydi).
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_IDS.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
// Asosiy adminlar (secret) — karta, adminlar va eslatmalarni boshqaradi
const OWNERS = (Deno.env.get("TELEGRAM_ADMIN_CHAT_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const RATE = 847;            // 1 olmos = 847 so'm
const MIN = 35_000, MAX = 10_000_000; // so'm
const SITE = "https://uzzdrop.com";
const siteKb = (text: string, path = "") => ({ inline_keyboard: [[{ text, url: `${SITE}${path}` }]] });
const PANEL = "https://uzdrop-panel.ogiloyadirova.workers.dev";
const VGAMES: [string, string][] = [["standoff2", "🔫 Standoff 2"], ["pubg", "🎯 PUBG Mobile"], ["mlbb", "🗡️ Mobile Legends"],
  ["freefire", "🔥 Free Fire"], ["cs2", "💣 CS2"], ["brawl", "⭐ Brawl Stars"], ["other", "🎮 Boshqa"]];
const VMAX = 20 * 1024 * 1024; // Bot API getFile limiti — kattasini panel telefondan oladi

const B_TOPUP = "➕ Hisob to'ldirish";
const B_CANCEL = "⬅️ Bekor qilish";
const B_CODE = "🔑 Kod yuborish";
const B_ACC = "📦 Akkaunt yuklash";   // faqat adminlarga ko'rinadi
const B_NEXT = "➡️ Davom etish";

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

const mainKb = { keyboard: [[{ text: B_TOPUP }], [{ text: B_CODE }]], resize_keyboard: true, is_persistent: true };
const adminKb = { keyboard: [[{ text: B_TOPUP }], [{ text: B_CODE }], [{ text: B_ACC }]], resize_keyboard: true, is_persistent: true };
const accKb = { keyboard: [[{ text: B_NEXT }], [{ text: B_CANCEL }]], resize_keyboard: true, is_persistent: true };
const idsKb = (ids: number[]) => ({
  keyboard: [...ids.slice(0, 5).map((i) => [{ text: String(i) }]), [{ text: B_CANCEL }]],
  resize_keyboard: true, one_time_keyboard: true,
});
const cancelKb = { keyboard: [[{ text: B_CANCEL }]], resize_keyboard: true };

// ---------- Adminlar ----------
const isOwner = (id: number | string) => OWNERS.includes(String(id));
async function extraAdmins(): Promise<{ chat_id: number; name: string | null }[]> {
  const { data } = await sb.from("tg_admins").select("chat_id,name").order("created_at");
  return (data ?? []) as { chat_id: number; name: string | null }[];
}
async function allAdmins(): Promise<string[]> {
  return [...new Set([...OWNERS, ...(await extraAdmins()).map((a) => String(a.chat_id))])];
}
async function isAdmin(id: number | string) {
  if (isOwner(id)) return true;
  const { data } = await sb.from("tg_admins").select("chat_id").eq("chat_id", Number(id)).maybeSingle();
  return !!data;
}

// ---------- Suhbat holati ----------
type Sess = { chat_id: number; step: string; profile_id: string | null; som: number | null; known_ids: number[]; draft?: Record<string, any> | null };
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
  const adm = await isAdmin(chat);
  return send(chat,
    "👋 <b>UzzDrop</b> botiga xush kelibsiz!\n\n" +
    `<b>${B_TOPUP}</b> — saytdagi hisobingizni olmos bilan to'ldirish.\n` +
    `<b>${B_CODE}</b> — sotib olgan akkauntingizning maxfiy kodini yuborib, login/parolni olish.` +
    (adm ? `\n<b>${B_ACC}</b> — (admin) video/rasm yuborib akkauntni saytga qo'yish.` : ""), { reply_markup: adm ? adminKb : mainKb })
    .then(() => send(chat, "🌐 Saytimiz: <b>uzzdrop.com</b>", { reply_markup: siteKb("🌐 Saytni ochish") }));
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
  for (const a of await allAdmins()) {
    const res = await tg(isPhoto ? "sendPhoto" : "sendDocument", {
      chat_id: a, [isPhoto ? "photo" : "document"]: fileId, caption, parse_mode: "HTML", reply_markup: kb,
    });
    if (res?.ok) msgs.push({ chat: a, msg: res.result.message_id });
  }
  await sb.rpc("bot_save_admin_msgs", { p_id: r.id, p_msgs: msgs });
  await setSess(chat, { step: "idle" });
  return send(chat, "✅ Chekingiz adminga yuborildi.\n\n⏳ <b>Admin tasdiqlashini kuting.</b> Natija shu yerga keladi.", { reply_markup: mainKb });
}

// ---------- 🔑 Kod yuborish: xaridor maxfiy kodni yuboradi → adminga → admin reply bilan login/parolni yozadi ----------
// Adminlarga boradigan xabarda "#u<chat>" belgisi bor; admin shu xabarga REPLY qilsa, javob xaridorga yuboriladi.
async function askCode(chat: number) {
  await setSess(chat, { step: "ask_code" });
  return send(chat, "🔑 Sotib olgan akkauntingizning <b>maxfiy kodini</b> yuboring (masalan <code>UZ-AB12-CD34</code>)…\n\n<i>Kod saytdagi «Arizalar» bo'limida, admin tasdiqlagandan keyin chiqadi.</i>", { reply_markup: cancelKb });
}

async function onCode(chat: number, from: Record<string, any>, raw: string) {
  const code = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9-]{6,24}$/.test(code)) return send(chat, "❗ Kod noto'g'ri ko'rinishda. Masalan: <code>UZ-AB12-CD34</code>. Qaytadan yuboring…");
  const { data, error } = await sb.rpc("bot_code_lookup", { p_code: code, p_chat: chat });
  const r = (data ?? {}) as Record<string, any>;
  if (error || !r.ok) {
    const t: Record<string, string> = {
      not_found: "Bunday kod topilmadi. Kodni tekshirib, qaytadan yuboring…",
      pending: "Bu ariza hali admin tomonidan tasdiqlanmagan. Tasdiqlangach kodni yuboring.",
      delivered: "Bu kod bo'yicha akkaunt allaqachon topshirilgan ✅",
      cancelled: "Bu ariza bekor qilingan.",
      too_fast: "⏳ Kod allaqachon adminga yuborilgan. Admin javobini kuting.",
    };
    if (r.error === "not_found") return send(chat, `❌ ${t.not_found}`);
    await setSess(chat, { step: "idle" });
    return send(chat, `⚠️ ${t[r.error] ?? "Xatolik yuz berdi. Keyinroq urinib ko'ring."}`, { reply_markup: mainKb });
  }
  const who = from.username ? `@${esc(from.username)}` : esc([from.first_name, from.last_name].filter(Boolean).join(" ") || "xaridor");
  const head =
    `🔑 <b>Akkauntni olish uchun kod</b>\n\n` +
    `🔖 <code>${esc(r.code)}</code>\n` +
    `🎮 #${esc(r.public_no ?? "")} — ${esc(r.title ?? "")}\n` +
    `👤 Xaridor: ID <b>${esc(r.buyer_id)}</b> ${esc(r.buyer ?? "")} · ${who} · #u${chat}\n\n` +
    `<i>Login va parolni yuborish uchun shu xabarga REPLY qilib yozing.\nKeyin admin paneldagi «Kod» bo'limida «Topshirildi» deb belgilang.</i>`;
  for (const a of await allAdmins()) await send(a, head);
  await setSess(chat, { step: "idle" });
  return send(chat, `✅ Kodingiz (<code>${esc(r.code)}</code>) adminga yuborildi.\n\n⏳ Admin tekshirib, akkaunt <b>login va parolini shu yerga</b> yuboradi. Iltimos, kuting.`, { reply_markup: mainKb });
}

async function onAdminReply(chat: number, m: Record<string, any>) {
  const ref = String(m.reply_to_message?.text ?? m.reply_to_message?.caption ?? "");
  const mm = ref.match(/#u(\d{3,15})/);
  if (!mm) return false;
  const user = Number(mm[1]);
  await send(user, "🔐 <b>Admin javobi (akkaunt ma'lumotlari):</b>");
  const r = await tg("copyMessage", { chat_id: user, from_chat_id: chat, message_id: m.message_id });
  await send(chat, r?.ok ? "✅ Javob yuborildi." : "⚠️ Yuborilmadi — foydalanuvchi botni bloklagan bo'lishi mumkin.");
  return true;
}

// ---------- Natijani foydalanuvchiga va adminlarga ----------
// kind: "approved" — Telegramda tasdiqlandi (balans hali to'ldirilmagan)
//       "credited" — admin panelda balans to'ldirildi
//       "rejected" — rad etildi
async function announce(r: Record<string, any>, kind: "approved" | "credited" | "rejected", by: string) {
  if (r.chat) {
    const text = kind === "credited"
      ? `✅ <b>Hisobingiz to'ldirildi!</b>\n\n💎 +${grp(r.amount)} olmos hisobingizga qo'shildi.\n💼 Balans: <b>${grp(r.balance ?? 0)} olmos</b>`
      : kind === "approved"
        ? `✅ <b>Hisobingizni admin ko'rib tasdiqladi!</b>\n\n💎 ${grp(r.amount)} olmos tez orada hisobingizga qo'shiladi — qo'shilganda shu yerga xabar keladi.`
        : `❌ <b>Uzr, sizda muammolar borligi uchun hisobingizni to'ldira olmadik.</b>\n\n🔖 So'rov: <code>${esc(r.code)}</code>`;
    await send(r.chat, text, { reply_markup: kind === "credited" ? siteKb("🛒 Saytga o'tish", "/market/") : mainKb });
  }
  void by; // admin nomi botda ko'rsatilmaydi
  const label = kind === "credited" ? "💎 Balans to'ldirildi" : kind === "approved" ? "✅ Tasdiqlandi" : "❌ Rad etildi";
  for (const m of (r.admin_msgs ?? []) as { chat: string; msg: number }[]) {
    await tg("editMessageReplyMarkup", {
      chat_id: m.chat, message_id: m.msg,
      reply_markup: { inline_keyboard: [
        [{ text: label, callback_data: "noop" }],
        [{ text: "🗑 Chekni o'chirish", callback_data: "del" }],
      ] },
    });
  }
  // Telegramda tasdiqlanganda adminga eslatma: balansni admin panelda o'zi to'ldiradi
  if (kind === "approved") {
    for (const a of await allAdmins()) {
      await send(a,
        `📝 <b>Endi balansni to'ldiring</b>\n\nAdmin panel → To'ldirish → ID <code>${esc(r.public_id)}</code>` +
        `${r.username ? ` (${esc(r.username)})` : ""} ga <b>${grp(r.amount)} olmos</b>` +
        `${r.som ? ` (${grp(r.som)} so'm)` : ""}.\n🔖 <code>${esc(r.code)}</code>`);
    }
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
  if (data.startsWith("a:") && chat) return onAdminCallback(q, data, chat, ack);
  if (!(await isAdmin(fromId))) return ack("Faqat admin uchun", true);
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
  await ack(act === "ok" ? "Tasdiqlandi ✅ — balansni admin panelda to'ldiring" : "Rad etildi ❌");
  return announce(r, act === "ok" ? "approved" : "rejected", by);
}

// ---------- Xabarlar ----------
async function onMessage(m: Record<string, any>) {
  const chat = m.chat.id as number;
  const text = String(m.text ?? "").trim();
  const s0 = await getSess(chat);
  // Admin akkaunt videosini yubordi/forward qildi → sotuvga qoralama
  const vid = m.video ?? (String(m.document?.mime_type ?? "").startsWith("video/") ? m.document : null);
  if (vid?.file_id && s0.step !== "adm_bc" && await isAdmin(chat)) return onAdminVideo(chat, s0, vid);
  if (text === B_ACC && await isAdmin(chat)) return startAcc(chat);
  // Admin qadamlari (karta, admin qo'shish, eslatma) — oddiy oqimdan oldin
  if (s0.step.startsWith("adm_") && await isAdmin(chat)) {
    if (text === "/cancel" || text === B_CANCEL) {
      const v = (s0.draft as Record<string, any> | null)?.vid;
      if (v) await sb.from("tg_video_drafts").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", v).eq("status", "collecting");
      await setSess(chat, { step: "idle", draft: null });
      if (v) return send(chat, "❌ Akkaunt qoralamasi bekor qilindi.", { reply_markup: adminKb });
      return adminMenu(chat);
    }
    return onAdminStep(chat, s0, m, text);
  }
  if (text === "/admin") return (await isAdmin(chat)) ? adminMenu(chat) : send(chat, "Bu buyruq faqat adminlar uchun.");
  // Admin foydalanuvchi xabariga reply qildi → javob foydalanuvchiga
  if (m.reply_to_message && await isAdmin(chat) && await onAdminReply(chat, m)) return;
  if (s0.chat_id && (!s0.step || s0.step === "idle") && m.from) {
    await sb.from("tg_sessions").upsert({ chat_id: chat, first_name: m.from.first_name ?? null, tg_username: m.from.username ?? null, updated_at: new Date().toISOString() });
  }
  if (text.startsWith("/start")) {
    const arg = text.split(/\s+/)[1] ?? "";
    const pre = arg.match(/^id(\d{3,12})$/i);           // saytdan: t.me/<bot>?start=id100245
    if (pre) { await setSess(chat, { step: "ask_id" }); return onId(chat, pre[1]); }
    const code = arg.match(/^code_([A-Za-z0-9-]{4,24})$/);   // saytdan: maxfiy kod bilan
    if (code) { await welcome(chat); return onCode(chat, m.from ?? {}, code[1]); }
    return welcome(chat);
  }
  if (s0.step === "ask_code" && (m.photo || m.document)) return send(chat, "🔑 Kodni <b>matn</b> qilib yuboring (masalan UZ-AB12-CD34)…");
  if (m.photo?.length) return onReceipt(chat, m.from ?? {}, m.photo[m.photo.length - 1].file_id, true);
  if (m.document?.file_id) return onReceipt(chat, m.from ?? {}, m.document.file_id, false);
  if (text === B_TOPUP) return askId(chat);
  if (text === B_CODE) return askCode(chat);
  if (text === B_CANCEL) return welcome(chat);

  const s = await getSess(chat);
  if (s.step === "ask_id") return onId(chat, text);
  if (s.step === "ask_sum") return onSum(chat, text);
  if (s.step === "ask_code") return onCode(chat, m.from ?? {}, text);
  if (s.step === "receipt") return send(chat, "📎 To'lov chekini <b>rasm</b> yoki <b>fayl</b> qilib yuboring.");
  return send(chat, `Pastdagi tugmalardan birini tanlang: <b>${B_TOPUP}</b> yoki <b>${B_CODE}</b>.`, { reply_markup: mainKb });
}

// ---------- Telegram admin paneli (/admin) ----------
const back = [{ text: "⬅️ Menyu", callback_data: "a:menu" }];

async function adminMenu(chat: number, editMsg?: number) {
  const { data } = await sb.rpc("bot_stats");
  const st = (data ?? {}) as Record<string, number>;
  const owner = isOwner(chat);
  const text =
    `🛠 <b>UzzDrop admin paneli</b>\n\n` +
    `👥 Bot foydalanuvchilari: <b>${st.users ?? 0}</b>${st.blocked ? ` (bloklagan: ${st.blocked})` : ""}\n` +
    `⏳ Tasdiq kutayotgan cheklar: <b>${st.pending ?? 0}</b>\n` +
    `📝 Tasdiqlangan, balansi to'ldirilmagan: <b>${st.uncredited ?? 0}</b>` +
    (owner ? "" : `\n\n<i>Siz admin sifatida cheklarni tasdiqlaysiz. Karta va adminlarni asosiy admin boshqaradi.</i>`);
  const acc = [{ text: B_ACC, callback_data: "a:acc" }];
  const kb = { inline_keyboard: owner ? [
    acc,
    [{ text: "💳 Karta", callback_data: "a:card" }, { text: "👮 Adminlar", callback_data: "a:admins" }],
    [{ text: "📢 Eslatma yuborish", callback_data: "a:bc" }],
    [{ text: "🔄 Yangilash", callback_data: "a:menu" }],
  ] : [acc, [{ text: "🔄 Yangilash", callback_data: "a:menu" }]] };
  if (editMsg) return tg("editMessageText", { chat_id: chat, message_id: editMsg, text, parse_mode: "HTML", reply_markup: kb });
  return send(chat, text, { reply_markup: kb });
}

async function onAdminCallback(q: Record<string, any>, data: string, chat: number, ack: (t?: string, a?: boolean) => Promise<unknown>) {
  if (!(await isAdmin(chat))) return ack("Faqat admin uchun", true);
  const msg = q.message?.message_id as number;
  const owner = isOwner(chat);
  if (data === "a:menu") { await ack(); await setSess(chat, { step: "idle", draft: null }); return adminMenu(chat, msg); }
  if (data.startsWith("a:vg:") || data === "a:vx") return onVideoCallback(chat, msg, data, ack);
  if (data === "a:acc") { await ack(); return startAcc(chat); }
  if (!owner) return ack("Faqat asosiy admin", true);

  if (data === "a:card") {
    await ack();
    const { data: c } = await sb.rpc("bot_get_card");
    const v = (c ?? {}) as Record<string, any>;
    return tg("editMessageText", { chat_id: chat, message_id: msg, parse_mode: "HTML",
      text: `💳 <b>To'lov kartasi</b>\n\nKarta: ${v.card ? `<code>${esc(card4(v.card))}</code>` : "<i>kiritilmagan</i>"}\nEgasi: ${esc(v.owner || "—")}\nTo'ldirish: ${v.enabled === false ? "⏸ to'xtatilgan" : "🟢 yoqilgan"}`,
      reply_markup: { inline_keyboard: [[{ text: "✏️ Kartani o'zgartirish", callback_data: "a:card_edit" }], back] } });
  }
  if (data === "a:card_edit") {
    await ack(); await setSess(chat, { step: "adm_card", draft: null });
    return send(chat, "💳 Yangi karta raqamini kiriting (16 raqam)…", { reply_markup: cancelKb });
  }
  if (data === "a:admins") {
    await ack();
    const list = await extraAdmins();
    const rows = list.map((a) => [{ text: `❌ ${a.name ?? ""} ${a.chat_id}`.trim(), callback_data: `a:del:${a.chat_id}` }]);
    return tg("editMessageText", { chat_id: chat, message_id: msg, parse_mode: "HTML",
      text: `👮 <b>Adminlar</b>\n\nAsosiy: ${OWNERS.map((o) => `<code>${esc(o)}</code>`).join(", ")}\n` +
        (list.length ? `Qo'shilganlar (o'chirish uchun bosing):` : `Qo'shilgan admin yo'q.`),
      reply_markup: { inline_keyboard: [...rows, [{ text: "➕ Admin qo'shish", callback_data: "a:add" }], back] } });
  }
  if (data === "a:add") {
    await ack(); await setSess(chat, { step: "adm_add", draft: null });
    return send(chat,
      "➕ Yangi adminning <b>Telegram ID</b> raqamini yuboring (masalan <code>123456789</code>), xohlasangiz yoniga ismini yozing.\n\n" +
      "<i>ID ni bilish: u odam @userinfobot ga yozadi. U avval shu botga /start bosgan bo'lishi kerak.</i>", { reply_markup: cancelKb });
  }
  if (data.startsWith("a:del:")) {
    const id = Number(data.slice(6));
    await sb.from("tg_admins").delete().eq("chat_id", id);
    await ack("Admin o'chirildi");
    await send(id, "ℹ️ Siz UzzDrop botida endi admin emassiz.").catch(() => null);
    return onAdminCallback(q, "a:admins", chat, async () => null);
  }
  if (data === "a:bc") {
    await ack(); await setSess(chat, { step: "adm_bc", draft: null });
    return send(chat, "📢 Barcha foydalanuvchilarga yuboriladigan <b>eslatma/postni</b> yuboring (matn, rasm yoki video — izohi bilan).\n\nAvval ko'rinishini ko'rsataman, keyin tasdiqlaysiz.", { reply_markup: cancelKb });
  }
  if (data === "a:bc_send") {
    const s = await getSess(chat);
    const d = s.draft as Record<string, any> | null;
    if (s.step !== "adm_bc_confirm" || !d?.message_id) return ack("Eslatma topilmadi", true);
    await ack("Yuborilmoqda…");
    await setSess(chat, { step: "idle", draft: null });
    await tg("editMessageReplyMarkup", { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: [] } });
    const job = broadcast(chat, d.message_id);
    // @ts-ignore — Supabase Edge Runtime: javobdan keyin ham ishlashda davom etadi
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(job); else await job;
    return send(chat, "📤 Eslatma yuborilmoqda… Tugagach hisobot keladi.", { reply_markup: mainKb });
  }
  if (data === "a:bc_cancel") {
    await ack("Bekor qilindi"); await setSess(chat, { step: "idle", draft: null });
    await tg("editMessageReplyMarkup", { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: [] } });
    return adminMenu(chat);
  }
  return ack();
}

// ---------- Akkaunt videosi → sotuvga (admin) ----------
// 📦 Akkaunt yuklash: video va/yoki rasmlar → o'yin → matn (uzun bo'lsa sarlavha o'zi tuziladi) → narx → admin panel
async function startAcc(chat: number) {
  const { data, error } = await sb.from("tg_video_drafts").insert({ chat_id: chat }).select("id").single();
  if (error || !data) return send(chat, "⚠️ Qoralama ochilmadi, qayta urinib ko'ring.");
  await setSess(chat, { step: "adm_acc_media", draft: { vid: data.id } });
  return send(chat,
    `📦 <b>Akkaunt yuklash</b>\n\nAkkaunt <b>videosini</b> va/yoki <b>rasmlarini</b> yuboring (forward ham bo'ladi, rasmlar 8 tagacha, albom ham mumkin).\n` +
    `Videodan 2 ta eng aniq kadr o'zi olinadi.\n\nTugagach <b>${B_NEXT}</b> ni bosing.`, { reply_markup: accKb });
}

async function onAdminVideo(chat: number, s0: Sess, v: Record<string, any>) {
  const big = Number(v.file_size ?? 0) > VMAX;
  const patch = { file_id: v.file_id, file_size: v.file_size ?? null, duration: v.duration ?? null, updated_at: new Date().toISOString() };
  let id = s0.step === "adm_acc_media" ? (s0.draft as Record<string, any> | null)?.vid as string | undefined : undefined;
  if (id) await sb.from("tg_video_drafts").update(patch).eq("id", id);
  else {
    const { data, error } = await sb.from("tg_video_drafts").insert({ chat_id: chat, ...patch }).select("id").single();
    if (error || !data) return send(chat, "⚠️ Videoni saqlab bo'lmadi, qayta urinib ko'ring.");
    id = data.id as string;
    await setSess(chat, { step: "adm_acc_media", draft: { vid: id } });
  }
  return send(chat, "🎬 <b>Video qabul qilindi.</b>" +
    (big ? `\n<i>Video ${Math.round(v.file_size / 1048576)} MB — siqish shart emas: panelda videoni telefondan tanlaysiz (avval «Galereyaga saqlash»).</i>` : "") +
    `\n\nRasmlar ham qo'shishingiz mumkin. Tayyor bo'lsa — <b>${B_NEXT}</b>.`, { reply_markup: accKb });
}

async function askGame(chat: number, vid: string) {
  await setSess(chat, { step: "adm_vid_game", draft: { vid } });
  const rows: { text: string; callback_data: string }[][] = [];
  for (let i = 0; i < VGAMES.length; i += 2) rows.push(VGAMES.slice(i, i + 2).map(([id, t]) => ({ text: t, callback_data: `a:vg:${id}` })));
  rows.push([{ text: "❌ Bekor qilish", callback_data: "a:vx" }]);
  await send(chat, "👌", { reply_markup: cancelKb });
  return send(chat, "1/3 — Qaysi o'yin akkaunti?", { reply_markup: { inline_keyboard: rows } });
}

// Uzun matndan qisqa sarlavha: emojilarsiz birinchi mazmunli qator, 90 belgigacha
function mkTitle(raw: string): string {
  const clean = (l: string) => l.replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu, " ")
    .replace(/\s+/g, " ").replace(/^[\s\-–—•·|:*#.,]+/, "").replace(/[\s|:,;\-–—]+$/, "").trim();
  const lines = raw.split(/\r?\n/).map((r) => ({ r: r.trim(), c: clean(r) })).filter((x) => x.c.length >= 3);
  // "QO'SHIMCHA:" kabi bo'lim nomlari sarlavha bo'lmaydi
  const line = (lines.find((x) => !/:$/.test(x.r)) ?? lines[0])?.c ?? clean(raw);
  if (line.length <= 90) return line;
  const cut = line.slice(0, 90);
  return (cut.lastIndexOf(" ") > 40 ? cut.slice(0, cut.lastIndexOf(" ")) : cut).replace(/[\s|,;:\-]+$/, "") + "…";
}

async function onVideoCallback(chat: number, msg: number, data: string, ack: (t?: string, a?: boolean) => Promise<unknown>) {
  const s = await getSess(chat);
  const vid = (s.draft as Record<string, any> | null)?.vid;
  if (!vid || !s.step.startsWith("adm_vid")) { await ack("Qoralama topilmadi — videoni qayta yuboring", true); return; }
  if (data === "a:vx") {
    await ack("Bekor qilindi");
    await sb.from("tg_video_drafts").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", vid);
    await setSess(chat, { step: "idle", draft: null });
    await tg("editMessageText", { chat_id: chat, message_id: msg, text: "❌ Akkaunt qoralamasi bekor qilindi." });
    return send(chat, "Menyu:", { reply_markup: adminKb });
  }
  const g = VGAMES.find(([id]) => id === data.slice(5));
  if (!g) return ack();
  await ack();
  await sb.from("tg_video_drafts").update({ game: g[0], updated_at: new Date().toISOString() }).eq("id", vid);
  await setSess(chat, { step: "adm_vid_title", draft: { vid } });
  await tg("editMessageText", { chat_id: chat, message_id: msg, parse_mode: "HTML", text: `📦 Akkaunt\n🎮 O'yin: <b>${esc(g[1])}</b>` });
  return send(chat, "2/3 — Akkaunt haqida <b>matnni</b> yuboring.\n\n<i>Qisqa bo'lsa — sarlavha bo'ladi. Uzun ro'yxat bo'lsa ham bo'laveradi: sarlavhani o'zim tuzaman, to'liq matn tavsifga tushadi.</i>", { reply_markup: cancelKb });
}

async function onAdminStep(chat: number, s: Sess, m: Record<string, any>, text: string) {
  const vid = (s.draft as Record<string, any> | null)?.vid as string | undefined;
  if (s.step === "adm_acc_media" && vid) {
    if (m.photo?.length) {
      const { data: n } = await sb.rpc("bot_vdraft_add_photo", { p_id: vid, p_file: m.photo[m.photo.length - 1].file_id });
      if (n === 1) return send(chat, `🖼 Rasm qabul qilindi. Yana yuborishingiz mumkin (8 tagacha). Tayyor bo'lsa — <b>${B_NEXT}</b>.`, { reply_markup: accKb });
      if (n === 8) return send(chat, `ℹ️ 8 ta rasm — maksimum. <b>${B_NEXT}</b> ni bosing.`, { reply_markup: accKb });
      return;
    }
    if (text === B_NEXT) {
      const { data: d } = await sb.from("tg_video_drafts").select("file_id,photos").eq("id", vid).maybeSingle();
      if (!d?.file_id && !(d?.photos ?? []).length) return send(chat, "❗ Avval akkaunt videosi yoki rasmini yuboring.", { reply_markup: accKb });
      return askGame(chat, vid);
    }
    return send(chat, `📎 Video yoki rasm yuboring, keyin <b>${B_NEXT}</b>.`, { reply_markup: accKb });
  }
  if (s.step === "adm_vid_game") return send(chat, "☝️ Yuqoridagi tugmalardan o'yinni tanlang yoki <b>⬅️ Bekor qilish</b>.");
  if (s.step === "adm_vid_title" && vid) {
    const raw = String(m.text ?? m.caption ?? "").trim();
    if (raw.length < 2) return send(chat, "❗ Akkaunt haqida matn yozing…");
    const one = raw.replace(/\s+/g, " ");
    const long = one.length > 120 || /\n/.test(raw);
    const title = long ? mkTitle(raw) : one;
    const description = long ? raw.slice(0, 3000) : null;
    await sb.from("tg_video_drafts").update({ title, description, updated_at: new Date().toISOString() }).eq("id", vid);
    await setSess(chat, { step: "adm_vid_price", draft: { vid } });
    return send(chat, `📝 Sarlavha: <b>${esc(title)}</b>` + (description ? `\n📄 To'liq matn tavsifga qo'yildi.` : "") +
      `\n<i>(Panelda o'zgartirsa bo'ladi)</i>\n\n3/3 — Sotuv <b>narxini olmosda</b> yozing (1 olmos = ${RATE} so'm).\nMasalan: <code>120</code>`);
  }
  if (s.step === "adm_vid_price" && vid) {
    const n = Number(text.replace(/[\s,]/g, ""));
    if (!Number.isFinite(n) || n < 1 || n > 10_000_000) return send(chat, "❗ Narxni faqat raqam bilan yozing (masalan 120)…");
    const price = Math.round(n);
    const { data: d } = await sb.from("tg_video_drafts")
      .update({ price, status: "ready", updated_at: new Date().toISOString() }).eq("id", vid).select("game,title,file_id,photos").single();
    await setSess(chat, { step: "idle", draft: null });
    const g = VGAMES.find(([id]) => id === d?.game)?.[1] ?? "—";
    const np = (d?.photos ?? []).length;
    await send(chat, "✅ Qoralama tayyor.", { reply_markup: adminKb });
    return send(chat,
      `📦 <b>${esc(d?.title)}</b>\n🎮 ${esc(g)}\n💎 ${grp(price)} olmos (~${grp(price * RATE)} so'm)\n` +
      `${d?.file_id ? "🎬 video" : ""}${d?.file_id && np ? " + " : ""}${np ? `🖼 ${np} ta rasm` : ""}\n\n` +
      (d?.file_id ? `Panelda videodan <b>2 ta eng aniq kadr</b> o'zi tanlanadi. ` : "") +
      `Login/parolni kiritib, "Saytga joylash"ni bosasiz.`,
      { reply_markup: { inline_keyboard: [[{ text: "🖼 Ko'rish va saytga joylash", url: `${PANEL}/?video=${vid}` }]] } });
  }
  if (s.step === "adm_card") {
    const c = text.replace(/\D/g, "");
    if (c.length !== 16) return send(chat, "❗ Karta 16 ta raqamdan iborat bo'lishi kerak. Qaytadan kiriting…");
    await setSess(chat, { step: "adm_owner", draft: { card: c } });
    return send(chat, `💳 <code>${esc(card4(c))}</code>\n\nKarta egasining ismini kiriting (masalan: ALI VALIYEV)…`);
  }
  if (s.step === "adm_owner") {
    const card = (s.draft as Record<string, any> | null)?.card;
    const { data } = await sb.rpc("bot_set_card", { p_card: card, p_owner: text.slice(0, 60) });
    await setSess(chat, { step: "idle", draft: null });
    if (!(data as Record<string, any>)?.ok) return send(chat, "⚠️ Kartani saqlab bo'lmadi.", { reply_markup: mainKb });
    await send(chat, `✅ Karta saqlandi: <code>${esc(card4(card))}</code> — ${esc(text.slice(0, 60))}\nEndi bot va sayt shu kartani ko'rsatadi.`, { reply_markup: mainKb });
    return adminMenu(chat);
  }
  if (s.step === "adm_add") {
    const mm = text.match(/^(-?\d{5,15})\s*(.*)$/);
    if (!mm) return send(chat, "❗ Telegram ID faqat raqamlardan iborat. Qaytadan yuboring…");
    const id = Number(mm[1]);
    if (isOwner(id)) { await setSess(chat, { step: "idle" }); return send(chat, "Bu asosiy admin.", { reply_markup: mainKb }); }
    await sb.from("tg_admins").upsert({ chat_id: id, name: mm[2]?.slice(0, 40) || null, added_by: chat });
    await setSess(chat, { step: "idle", draft: null });
    const hi = await send(id, "👮 Siz <b>UzzDrop</b> botida admin qilindingiz.\nTo'lov cheklari shu yerga keladi — ✅ Tasdiqlash / ❌ Rad etish tugmalari bilan.\n/admin — admin paneli.");
    await send(chat, hi?.ok
      ? `✅ Admin qo'shildi: <code>${id}</code>${mm[2] ? ` (${esc(mm[2])})` : ""}`
      : `✅ Admin qo'shildi: <code>${id}</code>\n⚠️ Unga xabar bormadi — u botga /start bosishi kerak, aks holda cheklar unga kelmaydi.`, { reply_markup: mainKb });
    return adminMenu(chat);
  }
  if (s.step === "adm_bc") {
    if (!m.message_id || (!text && !m.photo && !m.video && !m.document && !m.animation)) return send(chat, "Matn yoki rasm yuboring…");
    await setSess(chat, { step: "adm_bc_confirm", draft: { message_id: m.message_id } });
    const { data } = await sb.rpc("bot_stats");
    await send(chat, "👇 <b>Ko'rinishi:</b>", { reply_markup: { remove_keyboard: true } });
    await tg("copyMessage", { chat_id: chat, from_chat_id: chat, message_id: m.message_id });
    return send(chat, `Shu eslatma <b>${(data as Record<string, number>)?.users ?? 0}</b> ta foydalanuvchiga yuborilsinmi?`, {
      reply_markup: { inline_keyboard: [[{ text: "✅ Yuborish", callback_data: "a:bc_send" }, { text: "❌ Bekor qilish", callback_data: "a:bc_cancel" }]] } });
  }
  await setSess(chat, { step: "idle", draft: null });
  return adminMenu(chat);
}

// Eslatmani hammaga yuborish (Telegram limiti: ~25 xabar/soniya)
async function broadcast(fromChat: number, messageId: number) {
  let sent = 0, failed = 0, blocked = 0, from = 0;
  for (;;) {
    const { data } = await sb.from("tg_sessions").select("chat_id").eq("blocked", false).order("chat_id").range(from, from + 499);
    const rows = (data ?? []) as { chat_id: number }[];
    if (!rows.length) break;
    for (const r of rows) {
      const res = await tg("copyMessage", { chat_id: r.chat_id, from_chat_id: fromChat, message_id: messageId });
      if (res?.ok) sent++;
      else if (res?.error_code === 403) { blocked++; await sb.from("tg_sessions").update({ blocked: true }).eq("chat_id", r.chat_id); }
      else if (res?.error_code === 429) { await new Promise((ok) => setTimeout(ok, ((res.parameters?.retry_after ?? 3) + 1) * 1000)); failed++; }
      else failed++;
      await new Promise((ok) => setTimeout(ok, 40));
    }
    if (rows.length < 500) break;
    from += 500;
  }
  await send(fromChat, `📢 <b>Eslatma yuborildi</b>\n\n✅ Yetkazildi: ${sent}\n🚫 Botni bloklagan: ${blocked}\n⚠️ Xato: ${failed}`);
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
  await tg("setMyCommands", { commands: [{ command: "start", description: "Hisob to'ldirish / kod yuborish" }] });
  for (const o of OWNERS) {
    await tg("setMyCommands", { scope: { type: "chat", chat_id: Number(o) }, commands: [
      { command: "start", description: "Hisob to'ldirish / kod yuborish" }, { command: "admin", description: "Admin paneli" }] });
  }
  await tg("setMyDescription", { description: "UzzDrop — o'yin akkauntlari savdosi. Bu bot orqali hisobingizni olmos bilan to'ldirasiz va sotib olgan akkauntingiz kodini yuborasiz." });
  await sb.rpc("bot_set_info", { p_username: me.result.username });
  return json({ ok: true, username: me.result.username, admins: (await allAdmins()).length });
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
  // octet-stream: supabase-js uni Blob qilib qaytaradi (image/* bo'lsa matn qilib buzardi)
  const type = ext === "pdf" ? "application/pdf" : "application/octet-stream";
  return new Response(r.body, { headers: { ...CORS, "Content-Type": type, "Cache-Control": "private, no-store" } });
}

async function video(id: string, photo?: number) {
  const { data } = await sb.from("tg_video_drafts").select("file_id,photos").eq("id", id).maybeSingle();
  const fileId = photo === undefined ? data?.file_id : (data?.photos as string[] | undefined)?.[photo];
  if (!fileId) return json({ error: photo === undefined ? "Video topilmadi" : "Rasm topilmadi" }, 404);
  const f = await tg("getFile", { file_id: fileId });
  if (!f?.ok) return json({ error: "Videoni Telegramdan olib bo'lmadi (20 MB dan katta bo'lishi mumkin)" }, 404);
  const r = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${f.result.file_path}`);
  if (!r.ok) return json({ error: "Videoni yuklab bo'lmadi" }, 502);
  return new Response(r.body, { headers: { ...CORS, "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store" } });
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
    if (r.ok) await announce(r, r.status === "approved" ? "credited" : "rejected", "admin panel");
    return json({ ok: true });
  }
  // 3) Bazadan ulash: bir martalik kalit (tg_setup_tokens) — faqat baza egasi yarata oladi
  if (body?.action === "setup_db" && typeof body.token === "string" && body.token.length >= 32) {
    const { data: okTok } = await sb.rpc("bot_take_setup_token", { p_token: body.token });
    if (okTok !== true) return json({ error: "kalit noto'g'ri" }, 403);
    return setup();
  }
  // 4) Saytdagi admin: botni ulash / chekni ko'rish
  if (body?.action === "setup" || body?.action === "receipt" || body?.action === "video" || body?.action === "photo") {
    if (!(await requireAdmin(req))) return json({ error: "Faqat admin" }, 403);
    if (body.action === "setup") return setup();
    if (typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id)) return body.action === "video" ? video(body.id)
      : body.action === "photo" ? video(body.id, Math.max(0, Math.min(7, Number(body.i) || 0))) : receipt(body.id);
  }
  return json({ error: "noma'lum so'rov" }, 400);
});
