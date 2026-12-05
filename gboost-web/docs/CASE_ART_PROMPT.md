# UzzDrop — keys va sovrin rasmlari (boshqa chat uchun topshiriq)

Quyidagi matnni rasm yarata oladigan (Google Flow / Imagen / boshqa) va GitHub'ga yoza oladigan chatga to'liq nusxalab bering.

---

## TOPSHIRIQ

Sen UzzDrop o'yin-akkaunt saytining "keys" (case opening) bo'limi uchun rasmlar tayyorlaysan.
Har bir o'yin uchun **1 ta keys (sandiq) rasmi** va **6 ta sovrin buyumi rasmi** kerak. Jami 4 o'yin → 28 ta rasm.

### Saytning uslubi (hammasiga taalluqli)
- Fon: deyarli qora, issiq qizg'ish (#050303 … #1A0A0A). Asosiy aksent — oltin sariq **#FFC83D**, qo'shimcha — qizil **#FF4D6A**, binafsha **#A08BFF**, ko'k **#3D8BFF**.
- Uslub: yaltiroq, premium, "loot / case opening" estetikasi, kuchli rim-light, yumshoq glow, 3D render, mobil o'yin uslubi.
- **Fon SHAFFOF** bo'lsin (PNG, alpha). Agar generator shaffof fon bermasa — sof qora (#000) fonda yarat, keyin fonni olib tashla (remove background).
- Buyum markazda, kadrning ~80% ini egallasin, atrofida bo'sh joy, soyasiz yoki juda yengil soya.
- **Taqiqlangan:** o'yin logotiplari, brend nomlari, haqiqiy o'yindagi aniq skinlar/qurollarning nusxasi, matn, yozuv, suv belgisi. Faqat "shu o'yin ruhidagi" original dizayn.

### Nodirlik ranglari (sovrinlar 1→6)
1. Oddiy — kulrang-ko'k (#7F89B0), oddiy material
2. Kam — ko'k (#3D8BFF)
3. Noyob — binafsha (#A08BFF)
4. Epik — qizil-pushti (#FF4D6A), yorqin effekt
5. Afsonaviy — oltin (#FFC83D), kuchli nur
6. Mega — oltin + olovli/kosmik aura, eng hashamatli

### O'yinlar va buyumlar

**pubg** — harbiy battle-royale ruhi (original dizayn, logotipsiz)
- case: temir-harbiy yuk sandig'i, kamuflyaj panellar, oltin qulf, havo-tomchi (airdrop) uslubida parashyut tasmasi
- 1 Oddiy: harbiy dubulg'a (level 1)
- 2 Kam: taktik ryukzak
- 3 Noyob: avtomat-miltiq, binafsha skin
- 4 Epik: snayper miltiq, qizil neon skin
- 5 Afsonaviy: oltin skinli avtomat
- 6 Mega: oltin airdrop qutisi, ichidan nur chiqadi

**freefire** — yorqin, olovli, anime-shooter ruhi
- case: olov naqshli futuristik sandiq, to'q sariq-qizil
- 1 Oddiy: oddiy pistolet
- 2 Kam: ko'k skinli SMG
- 3 Noyob: binafsha pichoq (katana uslubi)
- 4 Epik: olovli shotgun
- 5 Afsonaviy: oltin ajdar naqshli avtomat
- 6 Mega: olovli feniks qanotlari tushgan emote-sandiq

**cs2** — taktik shooter, qurol skinlari va pichoqlar
- case: metall qurol keysi (weapon case), kulrang-po'lat, oltin chiziqlar
- 1 Oddiy: oddiy pistolet, kulrang
- 2 Kam: ko'k gradient avtomat
- 3 Noyob: binafsha snayper miltiq
- 4 Epik: qizil "karambit" uslubidagi egri pichoq
- 5 Afsonaviy: oltin "butterfly" uslubidagi buklanadigan pichoq
- 6 Mega: olmos qoplamali pichoq, kamalak yaltirashi

**standoff2** — mobil taktik shooter
- case: qora-oltin zirhli kontrabanda sandig'i
- 1 Oddiy: granata
- 2 Kam: ko'k skinli pistolet
- 3 Noyob: binafsha avtomat
- 4 Epik: qizil neon pichoq
- 5 Afsonaviy: oltin snayper miltiq
- 6 Mega: oltin-qizil "dragon" pichoq, olovli aura

### Har bir rasm uchun prompt shabloni
Keys uchun:
> Premium game loot case, {o'yin tavsifi}, centered, 3/4 front view, glossy 3D render, dramatic gold rim light (#FFC83D), soft glow, dark warm background, transparent background, no text, no logo, no watermark, high detail, 1024x1024

Sovrin uchun:
> Single game item icon: {buyum}, {nodirlik rangi} rarity glow, centered, slight 3/4 angle, glossy stylized 3D render, mobile game loot style, strong rim light, transparent background, no text, no logo, no watermark, high detail, 1024x1024

### Fayl talablari
- Format: **PNG (shaffof)**, 1024×1024 (kamida 768×768), har biri < 1.5 MB (kerak bo'lsa siqib qo'y).
- Nomlar aynan shunday:
  ```
  case-art/pubg/case.png
  case-art/pubg/item-1.png … item-6.png
  case-art/freefire/case.png, item-1.png … item-6.png
  case-art/cs2/case.png, item-1.png … item-6.png
  case-art/standoff2/case.png, item-1.png … item-6.png
  ```
- Har bir papkaga `names.txt` qo'y — 6 qator, har biri buyumning qisqa o'zbekcha nomi (masalan `Oltin pichoq`).

### GitHub'ga yuklash
- Repo: **safarovman/paket-**
- Tarmoq: **`case-art`** (yangi tarmoq och, `main`ga tegma)
- Papka: **`gboost-web/public/case-art/`** (yuqoridagi tuzilma bilan)
- Commit xabari: `Keys va sovrin rasmlari`
- Tugagach, push qilingan tarmoq nomini va fayllar ro'yxatini yoz.

---

## Qo'shimcha: "O'yinlar" bo'limi kartalari

**bombalar** — `case-art/hub/mines.png` (1024×1024, shaffof PNG)
> Stylized glossy black cartoon bomb with a lit sparkling fuse, red neon rim light (#FF4D6A), small golden card-shaped tokens with a star emblem flying around it, gold sparks, premium mobile game hero art, centered, 3/4 view, transparent background, no text, no logo, no watermark, high detail, 1024x1024

**keyslar** (ixtiyoriy, hozir maskot rasmi turibdi) — `case-art/hub/cases.png`
> Ornate black-and-gold treasure loot chest slightly open with golden light and glowing gold tokens bursting out, red rim light, premium mobile game hero art, centered, 3/4 view, transparent background, no text, no logo, no watermark, high detail, 1024x1024
