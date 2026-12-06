import { Lock } from "lucide-react";
import Link from "next/link";

/** Replaces backend-dependent screens (admin login/panel) in Client Review Mode. */
export function PreviewUnavailable({ title, description }: { title: string; description: string }) {
  return (
    <main id="main-content" className="admin-login-page">
      <section className="admin-login-panel" aria-labelledby="preview-unavailable-title">
        <div className="admin-login-brand" aria-hidden="true">
          <span className="wordmark-mark" />
          <span>HIPMI PADEL · PREVIEW</span>
        </div>
        <p className="status-pill preview-pill">
          <Lock aria-hidden="true" /> Coming soon
        </p>
        <h1 id="preview-unavailable-title">{title}</h1>
        <p className="admin-login-lead">{description}</p>
        <Link className="button button-blue button-block" href="/">
          Kembali ke beranda
        </Link>
      </section>
    </main>
  );
}
