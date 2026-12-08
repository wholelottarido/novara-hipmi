/**
 * Public event name (owner decision 2026-12-08: "HIPMI BEYOND THE COURT", replaces "BREAK THE COURT: VOLUME 1"). The hero and page metadata use this constant so the
 * Client Review Mode (no backend) shows it too; tickets, emails and registration pages use `Event.title`,
 * which admins edit in Pengaturan acara → "Nama & jadwal acara".
 */
export const EVENT_NAME = "HIPMI BEYOND THE COURT";
export const EVENT_NAME_TITLE = "HIPMI Beyond the Court";
export const EVENT_HOSTS = "HIPMI PT UNJ × Novara";

export interface BrandLogo {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Mostly white artwork: needs a thin outline on light backgrounds. */
  light?: boolean;
  /** Black artwork: inverted on dark backgrounds. */
  ink?: boolean;
}

/** Organizers, left to right as requested by the owner. Backgrounds removed from the supplied files. */
export const PRESENTER_LOGOS: BrandLogo[] = [
  { src: "/assets/logos/transparent/logo_hipmiptunj.webp", alt: "HIPMI PT UNJ", width: 508, height: 512 },
  { src: "/assets/logos/transparent/logo_hipmijaya.webp", alt: "HIPMI Jaya", width: 361, height: 454, light: true },
  { src: "/assets/logos/transparent/logo_hipmiptjaya.webp", alt: "HIPMI PT Jaya", width: 429, height: 512, light: true },
  { src: "/assets/logos/transparent/logo_skitrawyouthdept.webp", alt: "Skitraw Youth Department", width: 512, height: 382, ink: true }
];

export const POWERED_BY_LOGO: BrandLogo = { src: "/assets/logos/transparent/logo_novara.webp", alt: "Novara", width: 256, height: 256 };
