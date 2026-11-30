# UzzDrop — 2-to'plam rasmlar (Google Flow)

Bu topshiriq boshqa chat uchun: Google Flow'da rasmlarni yaratib, GitHub'ga yuklash.

## Umumiy qoidalar
- Repo: `safarovman/paket-`, branch: **`rasmlar`** (yo'q bo'lsa `main` dan yarating). Kodga TEGMANG, faqat rasm fayllarini qo'shing.
- Format: **PNG, 1024×1024, SHAFFOF fon** (alpha). Flow shaffof fon bermasa — qora fonda yarating va fonni olib tashlab, shaffof PNG qilib saqlang.
- Personaj har rasmda AYNAN BIR XIL bo'lsin (pastdagi "PERSONAJ" matnini har promptning boshiga qo'shing). Mavjud namuna: `gboost-web/public/mascot/wave.png`.
- Personaj kadrga to'liq sig'sin (bosh tepada kesilmasin), atrofida ozgina bo'sh joy.
- Rasmda yozuv/logo/watermark bo'lmasin (faqat olmos kartasidagi "OLMOS" yozuvidan tashqari).

## PERSONAJ (har promptga qo'shiladi)
> Stylized 3D game character render, the same mascot every time: a mysterious figure in a black zip-up hoodie with the hood up, the inner hood lining is golden yellow, red drawstrings, dark brown leather backpack straps with metal buckles, golden chevron rank patches on both sleeves, black leather gloves. Face hidden by a smooth white porcelain mask with thin glowing red-orange eyes, a calm confident smile, and a glowing yellow "U" symbol on the forehead. Cinematic rim lighting in red and gold, high detail, soft shadows, premium game-store mascot style. Transparent background, isolated character, square 1024x1024, full figure or waist-up fits fully inside the frame.

## OLMOS (token) — 1 olmos kartasi
> A single premium collectible card called "OLMOS": portrait card with rounded corners, deep black and dark crimson body, thin glowing gold border with small ornamental corners, a large brilliant-cut light-blue diamond floating in the center with sparkles and soft cyan glow, the word "OLMOS" in bold golden letters at the bottom. Slight 3/4 angle, 3D render, glossy, high detail. Transparent background, isolated object.

---

## Fayllar ro'yxati (nom va joyi aniq shunday bo'lsin)

### A) Olmos rasmlari → `gboost-web/public/olmos/`
| Fayl | Prompt (OLMOS matni + quyidagisi) |
|---|---|
| `olmos-card.png` | Bitta karta, yuqoridagi OLMOS tavsifi o'zi. |
| `olmos-icon.png` | Only the light-blue brilliant-cut diamond from the card (no card), centered, glowing, simple and readable at small size, transparent background. |
| `olmos-stack.png` | A fanned hand of five OLMOS cards spread like playing cards, slightly overlapping, golden glow and sparkles around. |
| `olmos-pile.png` | A big heap of OLMOS cards and loose light-blue diamonds piled up, sparkling, treasure-pile feeling. |

### B) Personaj — har bir bo'lim uchun → `gboost-web/public/mascot/`
Har birida: PERSONAJ matni + quyidagi sahna.

| Fayl | Bo'lim | Sahna (PERSONAJ + ...) |
|---|---|---|
| `wallet.png` | Balans | holding a fanned hand of glowing OLMOS cards (black-crimson cards with gold border and a light-blue diamond) in one hand, showing them proudly to the viewer, a few cards and small diamonds floating around. |
| `wallet-dive.png` | Balans (2-variant) | diving happily into a huge pile of OLMOS cards and light-blue diamonds, cards flying in the air, only upper body visible above the pile. |
| `auction.png` | Auksion | standing behind a dark wooden auction podium with a golden trim, raising a golden auctioneer gavel in one hand, the other hand pointing forward as if accepting a bid, a small glowing "SOLD"-style spotlight feeling (no text). |
| `sell.png` | Sotish | holding a smartphone that shows a glowing game screen, offering it forward to the viewer with one hand, the other hand giving a thumbs up, a couple of OLMOS cards floating above the phone. |
| `orders.png` | Arizalar | holding a glowing holographic checklist panel with three items and green checkmarks, tapping it with one finger, attentive pose. |
| `spin.png` | Spin | standing next to an ornate glowing loot case (black and gold chest with red light leaking from the lid), one hand on the lid about to open it, excited pose. |
| `profile.png` | Profil | arms crossed, relaxed confident pose, slight head tilt, small golden chevron badge glow. |
| `login.png` | Kirish | holding a big glowing golden key in front of the chest, as if inviting the viewer to unlock and enter. |
| `empty.png` | Bo'sh holat ("hech narsa topilmadi") | shrugging with both palms up, looking into an empty open box, playful confused pose. |
| `support.png` | Telegram / yordam | holding a smartphone to the ear like on a call, other hand waving, friendly helpful pose, a small paper-plane icon glow near the phone. |

---

## Yuklash
1. 14 ta faylni yuqoridagi nomlar va papkalar bilan `rasmlar` branch'iga commit qiling:
   - `gboost-web/public/olmos/olmos-card.png`, `olmos-icon.png`, `olmos-stack.png`, `olmos-pile.png`
   - `gboost-web/public/mascot/wallet.png`, `wallet-dive.png`, `auction.png`, `sell.png`, `orders.png`, `spin.png`, `profile.png`, `login.png`, `empty.png`, `support.png`
2. Commit xabari: `Rasmlar: olmos kartalari va bo'limlar uchun avatar`
3. Push qiling va oxirida yuklangan fayllar ro'yxatini yozing.
