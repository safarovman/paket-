"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { supabase, errText } from "@/lib/supabase";
import { game, som, type Case } from "@/lib/uzdrop";
import { uploadImage } from "@/lib/upload";
import AddAccountTab from "./AddAccountTab";
import type { AdminOpt, Rpc } from "./shared";

interface Draft { id: string; game: string | null; title: string | null; price: number | null; file_size: number | null; duration: number | null; created_at: string;
  file_id?: string | null; description?: string | null; photos?: string[] | null; }
interface Frame { t: number; score: number; sharp: number; thumb: string; sig: Float32Array; }

const SAMPLES = 28;
const TG_MAX = 20 * 1024 * 1024; // bot shu hajmgacha yuklab oladi; kattasi telefondan tanlanadi
const LOCAL = "local";

/** Videoni berilgan soniyaga o'tkazadi */
function seek(v: HTMLVideoElement, t: number) {
  return new Promise<void>((ok, bad) => {
    const done = () => { v.removeEventListener("seeked", done); v.removeEventListener("error", fail); ok(); };
    const fail = () => { v.removeEventListener("seeked", done); v.removeEventListener("error", fail); bad(new Error("Videoni o'qib bo'lmadi")); };
    v.addEventListener("seeked", done); v.addEventListener("error", fail);
    v.currentTime = t;
  });
}

/** Kadr sifati: Laplasian dispersiyasi (aniqlik) × yorug'lik koeffitsienti + 12×12 imzo (bir xil kadrlarni ajratish) */
function analyse(v: HTMLVideoElement, c: HTMLCanvasElement) {
  const W = 240, H = Math.max(1, Math.round(W * v.videoHeight / v.videoWidth));
  c.width = W; c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(v, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const gray = new Float32Array(W * H);
  let sum = 0;
  for (let i = 0; i < W * H; i++) { const y = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; gray[i] = y; sum += y; }
  const mean = sum / (W * H);
  let m = 0, m2 = 0, n = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const l = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - W] - gray[i + W];
    m += l; m2 += l * l; n++;
  }
  const sharp = n ? m2 / n - (m / n) ** 2 : 0;
  const light = mean < 30 ? 0.15 : mean < 55 ? 0.6 : mean > 235 ? 0.3 : 1;
  const S = 12, sig = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) sig[y * S + x] = gray[Math.floor((y + 0.5) * H / S) * W + Math.floor((x + 0.5) * W / S)];
  return { sharp, score: sharp * light, sig, thumb: c.toDataURL("image/jpeg", 0.7) };
}
const diff = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

/** Eng yaxshi 2 ta: avval eng aniq kadr, keyin undan farqli (boshqa sahna) eng aniq kadr */
function pickBest(fr: Frame[], dur: number, k = 2) {
  const order = [...fr].sort((a, b) => b.score - a.score);
  const out: Frame[] = [];
  const good = (order[0]?.score ?? 0) * 0.5; // xira kadrlar boshqa sahna bo'lsa ham olinmaydi
  for (const f of order) {
    if (out.length >= k || f.score < good) break;
    if (out.every(o => Math.abs(o.t - f.t) > dur / 8 && diff(o.sig, f.sig) > 8)) out.push(f);
  }
  // Farqli sahna topilmasa — aniq kadrlardan vaqt bo'yicha uzoqrog'i
  for (const f of order) { if (out.length >= k || f.score < good) break; if (out.every(o => Math.abs(o.t - f.t) > dur / 8)) out.push(f); }
  for (const f of order) { if (out.length >= k) break; if (!out.includes(f)) out.push(f); }
  return out.map(f => f.t);
}

export default function VideoTab({ cases, admins, me, myTelegram, busy, rpc, after, openId }: {
  cases: Case[]; admins: AdminOpt[]; me: string; myTelegram: string | null; busy: boolean; rpc: Rpc; openId?: string | null;
  after: (ok: boolean, text: string) => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [cur, setCur] = useState<Draft | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [stage, setStage] = useState<"" | "load" | "pick" | "scan" | "upload" | "form">("");
  const [progress, setProgress] = useState(0);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [sel, setSel] = useState<number[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const vRef = useRef<HTMLVideoElement>(null);
  const opened = useRef(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from("tg_video_drafts").select("id,game,title,price,file_size,duration,created_at,file_id,description,photos")
      .eq("status", "ready").order("created_at", { ascending: false }).limit(50);
    setDrafts((data ?? []) as Draft[]);
    return (data ?? []) as Draft[];
  }, []);

  const close = () => { if (src) URL.revokeObjectURL(src); setSrc(null); setCur(null); setFrames([]); setSel([]); setImages([]); setStage(""); setErr(""); };

  /** Botga yuborilgan rasmlarni Telegramdan olib, saytga yuklaydi */
  const uploadPhotos = async (d: Draft, max: number) => {
    const urls: string[] = [];
    const n = Math.min(d.photos?.length ?? 0, max);
    for (let i = 0; i < n; i++) {
      const { data, error } = await supabase.functions.invoke("tg-bot", { body: { action: "photo", id: d.id, i } });
      if (error || !(data instanceof Blob)) throw new Error(error ? errText(error) : `${i + 1}-rasmni Telegramdan olib bo'lmadi`);
      urls.push(await uploadImage(new File([data], `rasm-${i + 1}.jpg`, { type: "image/jpeg" })));
    }
    return urls;
  };

  const open = async (d: Draft) => {
    close(); setCur(d); setErr("");
    // Faqat rasmlar (video yo'q) → darhol yuklab, formaga
    if (d.id !== LOCAL && !d.file_id) {
      setStage("upload");
      try { setImages(await uploadPhotos(d, 8)); setStage("form"); }
      catch (e: any) { setErr(e?.message || "Rasmlarni yuklab bo'lmadi"); setStage(""); }
      return;
    }
    // Katta video: Telegram bot yuklab ololmaydi → faylni telefondan tanlash (hajm cheklovi yo'q, brauzerda ishlanadi)
    if (d.id === LOCAL || (d.file_size ?? 0) > TG_MAX) { setStage("pick"); return; }
    setStage("load");
    const { data, error } = await supabase.functions.invoke("tg-bot", { body: { action: "video", id: d.id } });
    if (error || !(data instanceof Blob)) { setStage("pick"); setErr((error ? errText(error) : "Videoni Telegramdan olib bo'lmadi") + " — videoni telefondan tanlang"); return; }
    setSrc(URL.createObjectURL(new Blob([data], { type: "video/mp4" })));
    setStage("scan");
  };

  // Video yuklangach — kadrlarni tahlil qilish
  useEffect(() => {
    if (stage !== "scan" || !src || !vRef.current) return;
    const v = vRef.current;
    let stop = false;
    (async () => {
      try {
        if (v.readyState < 1) await new Promise<void>((ok, bad) => { v.onloadedmetadata = () => ok(); v.onerror = () => bad(new Error("Brauzer bu videoni ocha olmadi")); });
        const dur = v.duration;
        if (!isFinite(dur) || dur <= 0) throw new Error("Video uzunligini aniqlab bo'lmadi");
        const c = document.createElement("canvas");
        const out: Frame[] = [];
        for (let i = 0; i < SAMPLES && !stop; i++) {
          const t = dur * (0.03 + 0.94 * (i + 0.5) / SAMPLES);
          await seek(v, t);
          out.push({ t, ...analyse(v, c) });
          setProgress(Math.round((i + 1) / SAMPLES * 100));
        }
        if (stop) return;
        setFrames(out);
        setSel(pickBest(out, dur));
        setStage("");
      } catch (e: any) { if (!stop) { setErr(e?.message || "Videoni tahlil qilib bo'lmadi"); setStage(""); } }
    })();
    return () => { stop = true; };
  }, [stage, src]);

  // Bot havolasi: ?video=<id> → shu qoralamani darhol ochish
  useEffect(() => {
    load().then(list => {
      if (opened.current || !openId) return;
      opened.current = true;
      const d = list.find(x => x.id === openId);
      if (d) open(d); else setErr("Bu video qoralamasi topilmadi yoki allaqachon joylangan");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, openId]);

  const toggle = (t: number) => setSel(s => s.includes(t) ? s.filter(x => x !== t) : s.length >= 8 ? s : [...s, t]);

  const uploadFrames = async () => {
    const v = vRef.current;
    const nPhotos = cur?.photos?.length ?? 0;
    if (!v || (!sel.length && !nPhotos)) return;
    setStage("upload"); setErr("");
    try {
      const c = document.createElement("canvas");
      const urls: string[] = [];
      for (const t of [...sel].sort((a, b) => a - b)) {
        await seek(v, t);
        c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext("2d")!.drawImage(v, 0, 0);
        const blob = await new Promise<Blob>((ok, bad) => c.toBlob(b => b ? ok(b) : bad(new Error("Kadrni saqlab bo'lmadi")), "image/jpeg", 0.92));
        urls.push(await uploadImage(new File([blob], `kadr-${Math.round(t * 10)}.jpg`, { type: "image/jpeg" })));
      }
      if (cur && nPhotos) urls.push(...await uploadPhotos(cur, 8 - urls.length));
      setImages(urls); setStage("form");
    } catch (e: any) { setErr(errText(e) || "Kadrlarni yuklab bo'lmadi"); setStage(""); }
  };

  const discard = async (d: Draft) => {
    if (!confirm(`"${d.title}" qoralamasi o'chirilsinmi?`)) return;
    await supabase.from("tg_video_drafts").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", d.id);
    if (cur?.id === d.id) close();
    load();
  };

  const pickFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name)) { setErr("Video fayl tanlang"); return; }
    if (src) URL.revokeObjectURL(src);
    setErr(""); setFrames([]); setSel([]);
    setSrc(URL.createObjectURL(file)); setStage("scan");
  };

  const saved = async (accountId: string) => {
    if (cur && cur.id !== LOCAL) await supabase.from("tg_video_drafts").update({ status: "done", account_id: accountId, updated_at: new Date().toISOString() }).eq("id", cur.id);
    close(); load();
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="panel p-4 text-sm text-muted">
        🎬 Akkaunt videosini Telegram botga yuboring yoki forward qiling — bot o&apos;yin, sarlavha va narxni so&apos;raydi.
        Video <b>20 MB dan katta</b> bo&apos;lsa ham bo&apos;laveradi: ochganingizda videoni telefondan tanlaysiz (siqish shart emas).
        Bu yerda videodan <b>2 ta eng aniq kadr</b> avtomatik tanlanadi — xohlasangiz boshqasini belgilaysiz, keyin login/parolni kiritib joylaysiz.
      </div>
      {err && <p className="text-lose text-sm font-bold">{err}</p>}

      {!cur && (
        <div className="panel p-4 space-y-2">
          <button type="button" className="btn-accent w-full" onClick={() => open({ id: LOCAL, game: null, title: "Telefondagi video", price: null, file_size: null, duration: null, created_at: new Date().toISOString() })}>
            📁 Telefondan video tanlash (hajm cheklanmagan)
          </button>
          <p className="label !mb-0 pt-2">Botdan kelgan videolar ({drafts.length})</p>
          {!drafts.length && <p className="text-sm text-muted">Hozircha yo&apos;q. Botga akkaunt videosini yuboring.</p>}
          {drafts.map(d => (
            <div key={d.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
              <span className="text-xl">{d.file_id ? "🎬" : "🖼"}{game(d.game).icon}</span>
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">{d.title}</p>
                <p className="text-xs text-muted">{game(d.game).name} • {d.price ? som(d.price) : "—"} • {new Date(d.created_at).toLocaleString("uz-UZ")}</p>
              </div>
              <button className="btn-accent !py-2 !px-3 !text-xs" onClick={() => open(d)}>Ochish</button>
              <button className="btn-ghost !py-2 !px-3 !text-xs" onClick={() => discard(d)}>✕</button>
            </div>
          ))}
        </div>
      )}

      {cur && (
        <div className="panel p-4 space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-xl">{game(cur.game).icon}</span>
            <b className="flex-1 truncate">{cur.title}</b>
            <button className="btn-ghost !py-1.5 !px-3 !text-xs" onClick={close}>⬅️ Ro&apos;yxat</button>
          </div>
          {src && <video ref={vRef} src={src} muted playsInline preload="auto" controls={stage !== "scan"} className="w-full max-h-[50vh] rounded-xl bg-black" />}
          {stage === "load" && <p className="text-sm font-bold">⏳ Video Telegramdan olinmoqda…</p>}
          {stage === "upload" && !frames.length && <p className="text-sm font-bold">⏳ Rasmlar Telegramdan olinib, saytga yuklanmoqda…</p>}
          {stage === "pick" && (
            <label className="block rounded-xl border-2 border-dashed border-accent/60 bg-accent/5 p-5 text-center cursor-pointer">
              <input type="file" accept="video/*" className="hidden" onChange={e => pickFile(e.target.files?.[0])} />
              <span className="block text-3xl">📁</span>
              <b className="block mt-1">Videoni telefondan tanlang</b>
              <span className="block text-xs text-muted mt-1">
                {cur.id === LOCAL ? "Istalgan hajmdagi video." : "Video 20 MB dan katta — bot yuklab ololmaydi."} Video hech qayerga yuklanmaydi:
                kadrlar shu brauzerda olinadi, saytga faqat 2 ta rasm chiqadi. Telegramdagi videoni avval «Galereyaga saqlash» qiling.
              </span>
            </label>
          )}
          {stage === "scan" && <p className="text-sm font-bold">🔍 Kadrlar tahlil qilinmoqda… {progress}%</p>}
          {!!frames.length && stage !== "form" && (
            <>
              <p className="text-xs text-muted">Belgilangan kadrlar ({sel.length}) rasm bo&apos;ladi. Boshqasini bosib tanlang (8 tagacha).
                {cur.photos?.length ? <b className="text-accent"> + botdan {cur.photos.length} ta rasm qo&apos;shiladi.</b> : null}</p>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {[...frames].sort((a, b) => b.score - a.score).slice(0, 12).map(f => (
                  <button key={f.t} type="button" onClick={() => toggle(f.t)}
                    className={clsx("relative rounded-lg overflow-hidden border-2 transition", sel.includes(f.t) ? "border-accent" : "border-transparent opacity-70 hover:opacity-100")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.thumb} alt="" className="w-full aspect-video object-cover" />
                    <span className="absolute bottom-1 left-1 text-[10px] font-bold bg-black/70 rounded px-1">{f.t.toFixed(1)}s</span>
                    {sel.includes(f.t) && <span className="absolute top-1 right-1 text-[11px] font-black bg-accent text-[#1B1400] rounded px-1.5">{[...sel].sort((a, b) => a - b).indexOf(f.t) + 1}</span>}
                  </button>
                ))}
              </div>
              <button className="btn-accent w-full" disabled={(!sel.length && !cur.photos?.length) || stage === "upload"} onClick={uploadFrames}>
                {stage === "upload" ? "Yuklanmoqda…" : `✅ ${sel.length} ta kadr${cur.photos?.length ? ` + ${cur.photos.length} ta rasm` : ""} bilan davom etish`}
              </button>
            </>
          )}
        </div>
      )}

      {cur && stage === "form" && (
        <AddAccountTab key={cur.id} cases={cases} admins={admins} me={me} myTelegram={myTelegram} busy={busy} rpc={rpc} after={after}
          initial={{ game: cur.game ?? undefined, title: cur.id === LOCAL ? "" : cur.title ?? "", description: cur.description ?? "", price: cur.price ? String(cur.price) : "", images }}
          onSaved={saved} />
      )}
    </div>
  );
}
