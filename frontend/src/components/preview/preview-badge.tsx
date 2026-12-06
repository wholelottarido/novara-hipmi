import { Eye } from "lucide-react";

/** Small fixed marker shown only in Client Review Mode. Non-interactive so it never blocks content. */
export function PreviewBadge() {
  return (
    <p className="preview-badge" role="note" aria-label="Versi preview untuk review klien, bukan situs final">
      <Eye aria-hidden="true" />
      <span>Preview</span>
    </p>
  );
}
