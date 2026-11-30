import Link from "next/link";
import Icon from "@/components/Icon";

export default function LoginCta({ text }: { text: string }) {
  return (
    <div className="wrap py-20 text-center">
      <img src="/mascot/login.webp" alt="" aria-hidden draggable={false} className="w-40 h-auto mx-auto -mb-6 relative z-10 drop-shadow-[0_18px_30px_rgba(0,0,0,.7)] select-none" />
      <div className="panel max-w-md mx-auto p-8 pt-9">
        <p className="font-extrabold text-lg mb-1">Tizimga kiring</p>
        <p className="text-muted text-sm mb-6">{text}</p>
        <Link href="/login" className="btn-accent w-full">Kirish / Ro&apos;yxatdan o&apos;tish</Link>
      </div>
    </div>
  );
}
