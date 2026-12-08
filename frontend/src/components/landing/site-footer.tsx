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
        <p className="footer-note">Informasi resmi acara diumumkan melalui halaman ini.</p>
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
