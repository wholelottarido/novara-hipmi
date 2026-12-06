/**
 * Client Review Mode.
 *
 * `NEXT_PUBLIC_PREVIEW_MODE=true` builds a static review site for the client:
 * public pages, assets and motion work without the backend; admin access and every
 * API request are disabled so no personal data, payment or credential is accepted.
 *
 * NEXT_PUBLIC_* values are inlined at build time, so the variable must be present
 * during `next build` (EasyPanel passes service env vars to the build).
 */
export function isPreviewMode(value: string | undefined = process.env.NEXT_PUBLIC_PREVIEW_MODE): boolean {
  return value === "true";
}

export const PREVIEW_MODE = isPreviewMode();

export const PREVIEW_DISABLED_MESSAGE =
  "Fitur ini belum tersedia di versi preview. Silakan tinjau tampilan dan alur halaman publik.";
