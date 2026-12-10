import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import LiveFeed from "@/components/LiveFeed";
import { UserProvider } from "@/components/UserProvider";
import Snow from "@/components/Snow";
import { NEW_YEAR } from "@/lib/uzdrop";

// Yangi yil bezagi faqat asosiy saytda (admin panelda emas)
const FESTIVE = NEW_YEAR && process.env.NEXT_PUBLIC_SITE !== "admin";

export const metadata: Metadata = {
  metadataBase: new URL("https://uzzdrop.com"),
  title: "UzzDrop — o'yin akkauntlari, keyslar va o'yinlar",
  description: "UzzDrop — PUBG, Free Fire, Standoff 2, MLBB va CS2 akkauntlarini xavfsiz sotib oling va soting. Keys oching, Bombalar o'ynang, jeton yuting.",
  keywords: ["uzzdrop", "akkaunt sotish", "pubg akkaunt", "free fire akkaunt", "standoff 2 akkaunt", "mlbb akkaunt", "keys ochish", "o'yin akkauntlari"],
  openGraph: {
    type: "website", url: "https://uzzdrop.com", siteName: "UzzDrop", locale: "uz_UZ",
    title: "UzzDrop — o'yin akkauntlari, keyslar va o'yinlar",
    description: "O'yin akkauntlarini xavfsiz sotib oling va soting. Keys oching va yuting.",
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz" className={FESTIVE ? "ny" : undefined}>
      <head>
        {/* Sayt o'zi qorong'i — telefon "majburiy qorong'i rejimi" ranglarni buzmasin */}
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content="#070505" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-screen flex flex-col pb-[calc(3rem+env(safe-area-inset-bottom))] md:pb-0">
        <UserProvider>
          {FESTIVE && <Snow />}
          <LiveFeed />
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </UserProvider>
      </body>
    </html>
  );
}
