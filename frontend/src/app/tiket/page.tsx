import type { Metadata } from "next";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { PreviewUnavailable } from "@/components/preview/preview-unavailable";
import { TicketStatus } from "@/components/registration/ticket-status";
import { EVENT_NAME_TITLE } from "@/lib/brand";
import { PREVIEW_MODE } from "@/lib/preview";

export const metadata: Metadata = {
  title: `Tiket Saya · ${EVENT_NAME_TITLE}`,
  robots: { index: false, follow: false }
};

/** Private status page. Access comes from the link fragment (#akses=…) or the HttpOnly cookie set at registration. */
export default function TicketAccessPage() {
  if (PREVIEW_MODE) {
    return <PreviewUnavailable title="Tiket saya." description="Status pendaftaran dan tiket dinonaktifkan di versi preview dan tidak terhubung ke server." />;
  }
  return (
    <>
      <SiteHeader />
      <main id="main-content" className="closed-registration-page">
        <section className="shell closed-registration-panel ticket-page">
          <p className="status-pill">Akses privat</p>
          <h1>Tiket saya.</h1>
          <TicketStatus />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
