// UzzDrop — umumiy turlar va yordamchilar
export type AccountStatus = "pending" | "active" | "sold" | "pool" | "won" | "claimed" | "rejected";

export interface Account {
  id: string;
  game: string;
  title: string;
  description: string | null;
  rank: string | null;
  level: number | null;
  image_url: string | null;
  images: string[];
  public_no?: number | null;
  frame?: string | null;
  bindings?: Record<string, number> | null;
  origin?: string | null;
  admin_id?: string | null;
  price: number;
  asked_price: number | null;
  kind: "market" | "quick" | "site";
  status: AccountStatus;
  seller_id: string | null;
  owner_id: string | null;
  case_id: string | null;
  reject_note: string | null;
  created_at: string;
}

export interface Case {
  id: string;
  name: string;
  game: string;
  price: number;
  image_url: string | null;
  color: string;
  sort: number;
  active: boolean;
  prizes?: CasePrize[];
  min_accounts?: number;
  account_share?: number;
  daily_limit?: number | null;
  goal?: number | null;
  risk_prizes?: Partial<Record<"mid" | "high", CasePrize[]>>;
  goal_progress?: number;
}
/** Keys sovrini: olmos yoki jeton; n — 30 olmoslik keys uchun miqdor (keys narxiga mutanosib), w — og'irlik */
export interface CasePrize {
  k: "olmos" | "jeton"; n: number; w: number;
  /** Ixtiyoriy ko'rinish: sovrin "buyum" sifatida ko'rsatiladi (masalan pichoq rasmi), qiymati baribir n olmos/jeton */
  name?: string; img?: string;
  /** Nodirlik darajasi (0 Oddiy … 5 Mega) — buyum rangi uchun */
  r?: number;
}
export const ITEM_TIERS = [
  { name: "Oddiy", color: "#7F89B0" }, { name: "Kam", color: "#3D8BFF" }, { name: "Noyob", color: "#A08BFF" },
  { name: "Epik", color: "#FF4D6A" }, { name: "Afsonaviy", color: "#FFC83D" }, { name: "Mega", color: "#FF8A1F" },
];
/** Xavf darajalari: past — tez-tez kichik; yuqori — ko'pincha juda kichik, kamdan-kam juda katta */
export type Risk = "low" | "mid" | "high";
export const RISKS: { id: Risk; name: string; hint: string }[] = [
  { id: "low", name: "Past", hint: "Barqaror: o'rtacha buyumlar, katta yutuq yo'q" },
  { id: "mid", name: "O'rtacha", hint: "Hammasi: kichikdan kattagacha" },
  { id: "high", name: "Yuqori", hint: "Yo juda kichik, yo juda katta — o'rtachasi yo'q" },
];
export const casePrizes = (c: Pick<Case, "prizes" | "risk_prizes">, r: Risk): CasePrize[] =>
  r === "low" ? (c.prizes ?? []) : (c.risk_prizes?.[r] ?? []);

export interface Spin {
  id: string;
  username: string | null;
  case_name: string | null;
  title: string | null;
  game: string | null;
  value: number;
  created_at: string;
  img?: string | null;
  prize_kind?: "olmos" | "jeton" | "account" | null;
  cost?: number | null;
}

export interface Profile { id: string; public_id: number | null; username: string | null; email?: string | null; telegram?: string | null; balance: number; jetons?: number; is_admin: boolean; }

export interface Delivery { id: string; code: string; account_id: string; source: "buy" | "spin"; price: number; status: "pending" | "waiting" | "delivered" | "cancelled"; admin_note: string | null; created_at: string; approved_at?: string | null; }

export const GAMES = [
  { id: "standoff2", name: "Standoff 2",      icon: "🔫", color: "#FFC83D" },
  { id: "pubg",      name: "PUBG Mobile",     icon: "🎯", color: "#F5A623" },
  { id: "mlbb",      name: "Mobile Legends",  icon: "🗡️", color: "#3DD9FF" },
  { id: "freefire",  name: "Free Fire",       icon: "🔥", color: "#FF7A3D" },
  { id: "cs2",       name: "CS2",             icon: "💣", color: "#A08BFF" },
  { id: "brawl",     name: "Brawl Stars",     icon: "⭐", color: "#FF4DD2" },
  { id: "other",     name: "Boshqa",          icon: "🎮", color: "#7F89B0" },
];
export const game = (id?: string | null) => GAMES.find(g => g.id === id) ?? GAMES[GAMES.length - 1];

export const PAY_METHODS = [
  { id: "click",  name: "Click"  },
  { id: "payme",  name: "Payme"  },
  { id: "uzcard", name: "Uzcard" },
  { id: "humo",   name: "Humo"   },
];

/** To'ldirish uchun karta (env orqali o'zgartiring) */
export const DEPOSIT_CARD = process.env.NEXT_PUBLIC_DEPOSIT_CARD || "8600 0000 0000 0000";
export const DEPOSIT_CARD_OWNER = process.env.NEXT_PUBLIC_DEPOSIT_CARD_OWNER || "UZZDROP";

/** Sotuvchilar yozadigan admin Telegram username (@siz) */
/** Admin nigi saytda ko'rsatilmaydi — aloqa Telegram bot orqali (botLink). Faqat admin paneli uchun ixtiyoriy. */
export const TELEGRAM_ADMIN = (process.env.NEXT_PUBLIC_TELEGRAM_ADMIN || "").replace(/^@/, "");
/** Telegram bot (aloqa, to'ldirish). Bazadagi nom useBot() orqali olinadi, bu — zaxira qiymat. */
export const DEFAULT_BOT = (process.env.NEXT_PUBLIC_TELEGRAM_BOT || "habarlar_bot").replace(/^@/, "");
export const botLink = (bot: string | null | undefined, start?: string) =>
  `https://t.me/${(bot || DEFAULT_BOT).replace(/^@/, "")}${start ? `?start=${encodeURIComponent(start)}` : ""}`;
export const telegramLink = (text: string, username?: string | null) =>
  `https://t.me/${(username || TELEGRAM_ADMIN).replace(/^@/, "")}?text=${encodeURIComponent(text)}`;

export const accNo = (n?: number | null) => (n ? `#${n}` : "");

/** Akkaunt spin hozircha o'chiq — "Tez kunda". Yoqish: NEXT_PUBLIC_SPIN=1 */
/** Yangi yil bezagi (qor, gulchambar). Bayramdan keyin false qiling. */
export const NEW_YEAR = true;
export const SPIN_ENABLED = process.env.NEXT_PUBLIC_SPIN !== "0";
/** Jeton: keysdan tushadi, akkauntga yoki olmosga almashtiriladi. 1 jeton = 1 olmoslik akkaunt qiymati (0.1 aniqlikda) */
export const JETON_RATE = 1;
export const jetonPrice = (olmos: number) => Math.max(1, Math.ceil(olmos / JETON_RATE));
/** Jetonni 0.1 gacha pastga yaxlitlash */
export const floor1 = (n: number) => Math.floor(n * 10 + 1e-9) / 10;

/** Akkauntga ulanadigan platformalar (privyazkalar) */
export const BINDINGS: { id: string; name: string; icon: string }[] = [
  { id: "gmail", name: "Gmail / Google", icon: "mail" },
  { id: "facebook", name: "Facebook", icon: "facebook" },
  { id: "vk", name: "VK", icon: "globe" },
  { id: "twitter", name: "X (Twitter)", icon: "x" },
  { id: "apple", name: "Apple ID", icon: "apple" },
  { id: "game_center", name: "Game Center", icon: "gamepad" },
  { id: "google_play", name: "Google Play", icon: "arrow" },
  { id: "phone", name: "Telefon raqam", icon: "phone" },
  { id: "email", name: "Email (pochta)", icon: "at" },
  { id: "telegram", name: "Telegram", icon: "send" },
  { id: "huawei", name: "Huawei ID", icon: "phone" },
  { id: "guest", name: "Mehmon (guest)", icon: "user" },
];
export const binding = (id?: string | null) => BINDINGS.find(b => b.id === id);

/** Akkaunt rasmlarining yagona o'lchami (eni:bo'yi). Admin shu o'lchamda kesadi, kartalar shu o'lchamda ko'rsatadi. */
export const IMAGE_ASPECT = 16 / 9;
/** Kesilgan rasmning saqlanadigan eni (px): 1280x720 */
export const IMAGE_OUT_W = 1280;

export const COMMISSION = 0.10;

/** Saytdagi pul birligi — OLMOS (token). Haqiqiy pul faqat admin orqali to'ldirishda: 1 olmos = 847 so'm */
export const OLMOS_RATE = 847;
export const CURRENCY = "olmos";
/** Raqamni guruhlab yozadi: 12345 → "12 345" */
export const num = (n: number | null | undefined) => {
  const v = Math.round(Number(n ?? 0) * 10) / 10;
  const [i, f] = Math.abs(v).toFixed(1).split(".");
  return (v < 0 ? "-" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (f !== "0" ? "." + f : "");
};
/** Olmos summasi: 590 → "590 olmos" (eski nomi "som" saqlangan — hamma joyda olmos chiqadi) */
export const som = (n: number | null | undefined) => `${num(n)} ${CURRENCY}`;
export const olmos = som;
/** Olmosning so'mdagi qiymati (faqat to'ldirishda ko'rsatish uchun) */
export const toSom = (olm: number | null | undefined) => `${num((olm ?? 0) * OLMOS_RATE)} so'm`;

/** Narxga qarab noyoblik rangi (bulldrop-uslubidagi glow uchun) */
export function rarity(price: number) {
  // chegaralar olmosda (≈ 1 mln / 400 ming / 150 ming / 50 ming so'm)
  if (price >= 1181) return { name: "Afsonaviy", color: "#FFC83D" };
  if (price >= 472)  return { name: "Epik",      color: "#FF4D6A" };
  if (price >= 177)  return { name: "Noyob",     color: "#A08BFF" };
  if (price >= 59)   return { name: "Kam",       color: "#3D8BFF" };
  return                          { name: "Oddiy",     color: "#7F89B0" };
}

/** Keys ichidagi ehtimollar — serverdagi formula bilan bir xil (og'irlik = 1/narx) */
export function chances(items: { price: number }[]) {
  const total = items.reduce((s, i) => s + 1 / i.price, 0);
  return items.map(i => (total ? (1 / i.price) / total : 0));
}

export const ago = (iso: string) => {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} daq`;
  if (s < 86400) return `${Math.floor(s / 3600)} soat`;
  return `${Math.floor(s / 86400)} kun`;
};
