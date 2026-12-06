import type { Metadata } from "next";
import { Archivo_Black, DM_Sans } from "next/font/google";
import { PreviewBadge } from "@/components/preview/preview-badge";
import { PREVIEW_MODE } from "@/lib/preview";
import "./globals.css";

const display = Archivo_Black({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-loaded-display",
  display: "swap"
});

const body = DM_Sans({
  subsets: ["latin"],
  variable: "--font-loaded-body",
  display: "swap"
});

export const metadata: Metadata = {
  title: "HIPMI Padel × Novara",
  description: "Registrasi mini tournament dan fun match HIPMI PT UNJ.",
  // Client Review Mode must never be indexed; normal mode stays unindexed until launch is approved.
  ...(PREVIEW_MODE ? { robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } } } : {})
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${display.variable} ${body.variable}`}>
      <body>
        <a className="skip-link" href="#main-content">Lewati ke konten</a>
        {children}
        {PREVIEW_MODE ? <PreviewBadge /> : null}
      </body>
    </html>
  );
}
