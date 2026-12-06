import type { Metadata } from "next";
import Link from "next/link";
import { AdminLoginForm } from "@/components/admin/login-form";

export const metadata: Metadata = {
  title: "Masuk panitia · HIPMI Padel",
  robots: { index: false, follow: false }
};

export default function AdminLoginPage() {
  return (
    <main id="main-content" className="admin-login-page">
      <section className="admin-login-panel" aria-labelledby="admin-login-title">
        <div className="admin-login-brand" aria-hidden="true">
          <span className="wordmark-mark" />
          <span>HIPMI PADEL · PANITIA</span>
        </div>
        <h1 id="admin-login-title">Masuk panitia.</h1>
        <p className="admin-login-lead">
          Khusus akun panitia yang dibuat oleh pengembang. Tidak ada pendaftaran akun atau
          credential demo.
        </p>
        <AdminLoginForm />
        <p className="admin-login-foot">
          Lupa password? Minta pengembang mengatur ulang akun Anda.
        </p>
      </section>
      <Link className="admin-login-back" href="/">← Kembali ke beranda</Link>
    </main>
  );
}
