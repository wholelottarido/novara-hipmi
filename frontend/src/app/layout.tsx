import type { Metadata } from "next";
import { Archivo_Black, DM_Sans } from "next/font/google";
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
  description: "Registrasi mini tournament dan fun match HIPMI PT UNJ."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${display.variable} ${body.variable}`}>
      <body>
        <a className="skip-link" href="#main-content">Lewati ke konten</a>
        {children}
      </body>
    </html>
  );
}
