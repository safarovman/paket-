"use client";
/**
 * Keys ovozlari — fayl yuklamasdan, brauzerda WebAudio bilan sintez qilinadi.
 * Ovoz o'chirilgan/yoqilganligi localStorage'da saqlanadi.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const KEY = "uzz-sound";

export function soundOn(): boolean {
  try { return localStorage.getItem(KEY) !== "0"; } catch { return true; }
}
export function setSoundOn(v: boolean) {
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* ignore */ }
  if (master) master.gain.value = v ? 0.55 : 0;
}

/** Foydalanuvchi bosganda chaqiring (brauzerlar ovozni faqat shundan keyin ruxsat beradi) */
export function unlockAudio() {
  if (typeof window === "undefined") return;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = soundOn() ? 0.55 : 0;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
}

/** Rejalashtirilgan barcha ovozlarni darhol to'xtatish (masalan, sahnani o'tkazib yuborganda) */
export function stopAll() {
  if (!ctx || !master) return;
  const old = master;
  old.gain.setValueAtTime(old.gain.value, ctx.currentTime);
  old.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.05);
  setTimeout(() => old.disconnect(), 100);
  master = ctx.createGain();
  master.gain.value = soundOn() ? 0.55 : 0;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp); comp.connect(ctx.destination);
}

const ready = () => (ctx && master && soundOn() ? { c: ctx, out: master } : null);

function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; at?: number; to?: number; attack?: number } = {}) {
  const r = ready(); if (!r) return;
  const { c, out } = r; const t = c.currentTime + (opts.at ?? 0);
  const o = c.createOscillator(); const g = c.createGain();
  o.type = opts.type ?? "sine";
  o.frequency.setValueAtTime(freq, t);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  const v = opts.vol ?? 0.3, a = opts.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
}

let noiseBuf: AudioBuffer | null = null;
function noise(dur: number, opts: { at?: number; vol?: number; type?: BiquadFilterType; freq?: number; to?: number; q?: number; attack?: number } = {}) {
  const r = ready(); if (!r) return;
  const { c, out } = r; const t = c.currentTime + (opts.at ?? 0);
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = c.createBufferSource(); s.buffer = noiseBuf;
  const f = c.createBiquadFilter(); f.type = opts.type ?? "bandpass"; f.Q.value = opts.q ?? 1;
  f.frequency.setValueAtTime(opts.freq ?? 2000, t);
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  const g = c.createGain(); const v = opts.vol ?? 0.3;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + (opts.attack ?? 0.004));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.05);
}

// ---------- Oddiy spin ----------
/** Lentadagi har katak o'tganda "chiq" */
export function sfxTick(speed = 1) {
  tone(1800 + Math.random() * 300, 0.035, { type: "square", vol: 0.05 + 0.05 * Math.min(1, speed) });
  noise(0.025, { freq: 4500, vol: 0.06, q: 4 });
}
/** Ochish bosilganda */
export function sfxOpen() {
  noise(0.5, { type: "bandpass", freq: 400, to: 3000, vol: 0.18, attack: 0.05 });
  tone(220, 0.25, { type: "triangle", vol: 0.15, to: 440 });
}
/** Kichik yutuq (olmos/jeton) */
export function sfxWin(big = false) {
  const notes = big ? [784, 988, 1175, 1568] : [880, 1175, 1397];
  notes.forEach((f, i) => tone(f, 0.35, { type: "triangle", vol: 0.16, at: i * 0.07 }));
  notes.forEach((f, i) => tone(f * 2, 0.2, { type: "sine", vol: 0.05, at: i * 0.07 + 0.02 }));
}

// ---------- Akkaunt tushganda (10 soniyalik sahna) ----------
/** Keys uchib kelishi */
export function sfxWhoosh(at = 0) {
  noise(0.9, { at, type: "bandpass", freq: 200, to: 2400, q: 0.8, vol: 0.25, attack: 0.3 });
  tone(55, 1.2, { at: at + 0.6, type: "sine", vol: 0.35, to: 40, attack: 0.02 });
}
/** Kuchayib boruvchi kuchlanish (gul-gul titrash) */
export function sfxRiser(at: number, dur: number) {
  const r = ready(); if (!r) return;
  const { c, out } = r; const t = c.currentTime + at;
  [1, 1.5, 2.01].forEach((m, i) => {
    const o = c.createOscillator(); const g = c.createGain(); const lfo = c.createOscillator(); const lg = c.createGain();
    o.type = i === 0 ? "sawtooth" : "triangle";
    o.frequency.setValueAtTime(90 * m, t); o.frequency.exponentialRampToValueAtTime(520 * m, t + dur);
    lfo.frequency.setValueAtTime(4, t); lfo.frequency.linearRampToValueAtTime(18, t + dur); lg.gain.value = 0.5;
    const tg = c.createGain(); tg.gain.value = 0.5;
    lfo.connect(lg); lg.connect(tg.gain);
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5000, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(i === 0 ? 0.09 : 0.05, t + dur * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    o.connect(tg); tg.connect(f); f.connect(g); g.connect(out);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
  });
  noise(dur, { at, type: "highpass", freq: 800, to: 6000, vol: 0.08, attack: dur * 0.8 });
}
/** Yurak urishi — sekinlashgan zarba */
export function sfxThump(at: number, vol = 0.5) {
  tone(70, 0.28, { at, type: "sine", vol, to: 38 });
  noise(0.08, { at, type: "lowpass", freq: 300, vol: vol * 0.4 });
}
/** Yoriq */
export function sfxCrack(at: number) {
  noise(0.18, { at, type: "highpass", freq: 2500, vol: 0.4, q: 0.7 });
  noise(0.06, { at, type: "bandpass", freq: 900, vol: 0.5, q: 3 });
  tone(140, 0.15, { at, type: "square", vol: 0.12, to: 60 });
}
/** Shisha sinishi + portlash */
export function sfxShatter(at: number) {
  // portlash bass
  tone(90, 1.6, { at, type: "sine", vol: 0.8, to: 28, attack: 0.003 });
  noise(1.4, { at, type: "lowpass", freq: 1800, to: 120, vol: 0.7, q: 0.5 });
  // shisha bo'laklari — ko'plab yuqori chastotali jaranglash
  for (let i = 0; i < 26; i++) {
    const d = at + 0.02 + Math.random() * 0.9;
    tone(2600 + Math.random() * 4200, 0.12 + Math.random() * 0.25, { at: d, type: "sine", vol: 0.04 + Math.random() * 0.05 });
  }
  noise(0.9, { at, type: "highpass", freq: 5000, vol: 0.35, q: 0.6 });
}
/** G'alaba fanfarasi */
export function sfxFanfare(at: number) {
  const chord = (fs: number[], t: number, d: number, v = 0.12) => fs.forEach(f => {
    tone(f, d, { at: t, type: "sawtooth", vol: v * 0.45, attack: 0.02 });
    tone(f, d, { at: t, type: "triangle", vol: v, attack: 0.01 });
  });
  chord([523, 659, 784], at, 0.25);
  chord([587, 740, 880], at + 0.22, 0.25);
  chord([659, 831, 988, 1319], at + 0.44, 1.8, 0.14);
  [1568, 1976, 2349, 2637, 3136].forEach((f, i) => tone(f, 0.5, { at: at + 0.5 + i * 0.09, type: "sine", vol: 0.05 }));
  // yaltirash
  for (let i = 0; i < 14; i++) tone(3000 + Math.random() * 3000, 0.3, { at: at + 0.8 + i * 0.12, type: "sine", vol: 0.025 });
}

// ---------- Bombalar o'yini ----------
/** Xavfsiz katak (olmos) — har keyingisi biroz balandroq */
export function sfxGem(step = 0) {
  const f = 660 * Math.pow(2, Math.min(step, 14) / 12);
  tone(f, 0.18, { type: "triangle", vol: 0.16 });
  tone(f * 1.5, 0.22, { type: "sine", vol: 0.07, at: 0.04 });
  noise(0.05, { freq: 6000, vol: 0.05, q: 3 });
}
/** Bomba portlashi */
export function sfxBoom() {
  tone(110, 1.1, { type: "sine", vol: 0.8, to: 30, attack: 0.003 });
  noise(0.9, { type: "lowpass", freq: 2200, to: 90, vol: 0.75, q: 0.4 });
  noise(0.25, { type: "highpass", freq: 3500, vol: 0.3, q: 0.6 });
}
/** Yutuqni olish */
export function sfxCash() {
  [988, 1319, 1568, 1976].forEach((f, i) => tone(f, 0.3, { type: "triangle", vol: 0.14, at: i * 0.06 }));
  noise(0.4, { at: 0.05, type: "highpass", freq: 7000, vol: 0.08 });
}
