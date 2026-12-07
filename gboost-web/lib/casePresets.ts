// Avtomatik yaratilgan: o'yin uslubidagi keys buyumlari (rasmlar public/case-art/<o'yin>/ ichida).
// Har darajada 14 ta buyum, qiymati (n) — 30 olmoslik keys uchun jeton, w — foiz. Qaytish ~46 foiz (1 jeton = 1 olmos, 0.1 aniqlikda).
import type { CasePrize, Risk } from "@/lib/uzdrop";

/** Asosiy sayt manzili — rasmlar admin paneldan ham ochilishi uchun to'liq manzil */
export const SITE_ORIGIN = "https://uzdrop.ogiloyadirova.workers.dev";

/** Keysda (barcha darajalar birgalikda) eng kamida nechta har xil buyum bo'lishi shart */
export const MIN_CASE_ITEMS = 10;

export const ART_GAMES = ["pubg", "freefire", "cs2", "standoff2"] as const;
export type ArtGame = typeof ART_GAMES[number];

/** Har buyumning nodirligi (0 Oddiy … 5 Mega) — rasmlar shunga mos chizilgan */
export const ITEM_TIERS_IDX = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5];

export const ITEM_NAMES: Record<ArtGame, string[]> = {
  "pubg": [
    "Harbiy dubulg'a",
    "Harbiy jilet",
    "Birinchi yordam qutisi",
    "Taktik ryukzak",
    "Ko'k energetik",
    "Ko'k optik nishon",
    "Binafsha avtomat",
    "Binafsha tova",
    "Binafsha SMG",
    "Qizil neon snayper",
    "Qizil tungi ko'zoynak",
    "Oltin avtomat",
    "Oltin dubulg'a",
    "Oltin airdrop"
  ],
  "freefire": [
    "Oddiy pistolet",
    "Oddiy pichoq",
    "Aptechka",
    "Ko'k SMG",
    "Ko'k snayper",
    "Ko'k krossovka",
    "Binafsha katana",
    "Binafsha bita",
    "Binafsha o'roq",
    "Olovli shotgun",
    "Qizil juft pistolet",
    "Oltin ajdar avtomat",
    "Oltin olov toj",
    "Feniks emote-sandiq"
  ],
  "cs2": [
    "Kulrang pistolet",
    "Kulrang shotgun",
    "Kevlar va dubulg'a",
    "Ko'k gradient avtomat",
    "Ko'k to'lqin pistolet",
    "Ko'k qo'lqop",
    "Binafsha snayper",
    "Binafsha revolver",
    "Binafsha avtomat",
    "Qizil karambit",
    "Qizil ov pichog'i",
    "Oltin butterfly pichoq",
    "Oltin qo'lqop",
    "Olmos kamalak pichoq"
  ],
  "standoff2": [
    "Granata",
    "Tutun granatasi",
    "Buklama pichoq",
    "Ko'k pistolet",
    "Ko'k SMG",
    "Ko'k pichoq",
    "Binafsha avtomat",
    "Binafsha snayper",
    "Binafsha shotgun",
    "Qizil neon pichoq",
    "Qizil neon avtomat",
    "Oltin snayper",
    "Oltin karambit",
    "Ajdar pichoq"
  ]
};

/**
 * Darajalar:
 *  - low (Past): faqat Oddiy/Kam/Noyob — katta yutuq yo'q, o'yinchi "o'zida qoladi"
 *  - mid (O'rtacha): hamma 14 buyum — kichikdan kattagacha
 *  - high (Yuqori): o'rtacha buyumlar yo'q — yo juda kichik (Oddiy), yo juda katta (Epik/Afsonaviy/Mega)
 * idx — buyum raqami (0…13), n — jeton (30 olmoslik keys uchun), w — foiz. Har daraja qaytishi ≈46%.
 */
const LEVELS: Record<Risk, { idx: number[]; n: number[]; w: number[] }> = {
  low: { idx: [0, 1, 2, 3, 4, 5, 6, 7, 8], n: [3.5, 5.2, 7.8, 9.6, 12.4, 15.1, 18.5, 24.3, 32.1], w: [8.3, 8.51, 8.83, 16.09, 16.75, 17.4, 7.31, 7.94, 8.87] },
  mid: { idx: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], n: [1.2, 2.5, 3.8, 6.4, 9.7, 13.5, 18.5, 24.6, 32.1, 48.5, 72.4, 125, 185.5, 350], w: [19.5, 18.4, 16, 9, 8, 7, 6, 5, 4.5, 2.8, 1.8, 1.0, 0.6, 0.4] },
  high: { idx: [0, 1, 2, 9, 10, 11, 12, 13], n: [1.1, 2.3, 3.5, 95.5, 150, 280, 450, 1000], w: [31.55, 31.55, 31.55, 2.0, 1.8, 0.8, 0.5, 0.25] },
};

/** O'yin keysining standart rasmi */
export const caseArt = (game: string | null | undefined, abs = false) =>
  (ART_GAMES as readonly string[]).includes(game ?? "") ? `${abs ? SITE_ORIGIN : ""}/case-art/${game}/case.webp` : null;

/** O'yin uchun tayyor sovrinlar to'plami (uch daraja) */
export function casePreset(game: string): Record<Risk, CasePrize[]> {
  const g = ((ART_GAMES as readonly string[]).includes(game) ? game : "pubg") as ArtGame;
  const mk = (r: Risk): CasePrize[] => LEVELS[r].idx.map((i, j) => ({
    k: "jeton", n: LEVELS[r].n[j], w: LEVELS[r].w[j], name: ITEM_NAMES[g][i], r: ITEM_TIERS_IDX[i], img: `${SITE_ORIGIN}/case-art/${g}/item-${i + 1}.webp`,
  }));
  return { low: mk("low"), mid: mk("mid"), high: mk("high") };
}
