import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div>
          <p className="footer-mark">HIPMI PADEL</p>
          <p className="footer-meta">© 2026 HIPMI PT UNJ × Novara</p>
        </div>
        <p className="footer-note">
          Informasi resmi acara diumumkan melalui halaman ini.
        </p>
        <Link className="footer-admin" href="/admin/login">Masuk panitia</Link>
      </div>
    </footer>
  );
}
