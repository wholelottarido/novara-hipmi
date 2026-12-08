import { Instagram, Linkedin, Mail } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { EVENT_NAME, POWERED_BY_LOGO, PRESENTER_LOGOS } from "@/lib/brand";
import { PREVIEW_MODE } from "@/lib/preview";
import { BrandLogos } from "./brand-logos";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div>
          <p className="footer-mark">{EVENT_NAME}</p>
          <p className="footer-meta">HIPMI PT UNJ / 2026 · © 2026 HIPMI PT UNJ × Novara</p>
        </div>
        <div className="footer-contact">
          <p className="footer-tagline">Pengusaha Pejuang, Pejuang Pengusaha</p>
          <ul className="footer-contact-list" aria-label="Kontak panitia">
            <li><a href="mailto:hipmiptunj2026@gmail.com"><Mail aria-hidden="true" />hipmiptunj2026@gmail.com</a></li>
            <li><a href="https://www.instagram.com/hipmi_unj/" target="_blank" rel="noopener noreferrer"><Instagram aria-hidden="true" />@hipmi_unj<span className="sr-only"> di Instagram</span></a></li>
            <li><span><Linkedin aria-hidden="true" />HIPMI PT UNJ<span className="sr-only"> di LinkedIn</span></span></li>
          </ul>
        </div>
        {PREVIEW_MODE ? <span className="footer-admin" aria-hidden="true" /> : <Link className="footer-admin" href="/admin/login">Masuk panitia</Link>}
      </div>
      <div className="shell footer-partners">
        <div className="footer-partner">
          <p className="footer-partner-label">Presented by:</p>
          <BrandLogos logos={PRESENTER_LOGOS} surface="dark" className="footer-logos" />
        </div>
        <div className="footer-partner footer-partner-powered">
          <p className="footer-partner-label">Powered by:</p>
          <span className="brand-logos footer-logos">
            <Image src={POWERED_BY_LOGO.src} alt={POWERED_BY_LOGO.alt} width={POWERED_BY_LOGO.width} height={POWERED_BY_LOGO.height} sizes="96px" className="brand-logo" />
          </span>
        </div>
      </div>
    </footer>
  );
}
