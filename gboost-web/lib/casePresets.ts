// Avtomatik yaratilgan: o'yin uslubidagi keys buyumlari (rasmlar public/case-art/<o'yin>/ ichida).
// Har darajada 14 ta buyum, qiymati (n) — 30 olmoslik keys uchun jeton, w — foiz. Qaytish ~46 foiz (1 jeton ~ 5 olmos).
import type { CasePrize, Risk } from "@/lib/uzdrop";

/** Asosiy sayt manzili — rasmlar admin paneldan ham ochilishi uchun to'liq manzil */
export const SITE_ORIGIN = "https://uzdrop.ogiloyadirova.workers.dev";

/** Keysda eng kamida nechta sovrin bo'lishi shart */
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

const LEVELS: Record<Risk, { n: number[]; w: number[] }> = {
  "low": {
    "n": [
      1,
      1,
      2,
      2,
      3,
      3,
      4,
      5,
      6,
      8,
      10,
      15,
      20,
      40
    ],
    "w": [
      18.94,
      18.95,
      18.95,
      8.78,
      8.78,
      8.78,
      3.76,
      3.76,
      3.76,
      1.88,
      1.88,
      0.7,
      0.7,
      0.38
    ]
  },
  "mid": {
    "n": [
      1,
      1,
      1,
      2,
      3,
      4,
      5,
      7,
      9,
      14,
      20,
      35,
      50,
      100
    ],
    "w": [
      23.73,
      23.76,
      23.76,
      5.95,
      5.95,
      5.95,
      2.38,
      2.38,
      2.38,
      1.34,
      1.34,
      0.45,
      0.45,
      0.18
    ]
  },
  "high": {
    "n": [
      1,
      1,
      1,
      1,
      2,
      2,
      6,
      8,
      12,
      25,
      40,
      80,
      120,
      300
    ],
    "w": [
      28.66,
      28.66,
      28.66,
      2.63,
      2.63,
      2.63,
      1.31,
      1.31,
      1.31,
      0.74,
      0.74,
      0.3,
      0.3,
      0.12
    ]
  }
};

/** O'yin keysining standart rasmi */
export const caseArt = (game: string | null | undefined, abs = false) =>
  (ART_GAMES as readonly string[]).includes(game ?? "") ? `${abs ? SITE_ORIGIN : ""}/case-art/${game}/case.webp` : null;

/** O'yin uchun tayyor sovrinlar to'plami (uch daraja) */
export function casePreset(game: string): Record<Risk, CasePrize[]> {
  const g = ((ART_GAMES as readonly string[]).includes(game) ? game : "pubg") as ArtGame;
  const mk = (r: Risk): CasePrize[] => LEVELS[r].n.map((n, i) => ({
    k: "jeton", n, w: LEVELS[r].w[i], name: ITEM_NAMES[g][i], r: ITEM_TIERS_IDX[i], img: `${SITE_ORIGIN}/case-art/${g}/item-${i + 1}.webp`,
  }));
  return { low: mk("low"), mid: mk("mid"), high: mk("high") };
}
