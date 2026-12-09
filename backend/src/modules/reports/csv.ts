/**
 * CSV for Excel (OWN-1208-2).
 * - UTF-8 with BOM so Excel shows Indonesian names correctly; CRLF line ends.
 * - Semicolon separator: Excel with Indonesian regional settings (decimal comma) splits on ";".
 * - Formula injection guard: a cell starting with = + - @ tab or CR is prefixed with an apostrophe, so a
 *   participant-supplied value like "=HYPERLINK(...)" is shown as text, never run as a formula.
 */
const SEPARATOR = ";";
const BOM = String.fromCharCode(0xfeff);
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "boolean" ? (value ? "Ya" : "Tidak") : String(value);
  // Numbers are our own values (amounts, counts): keep negatives as numbers.
  if (typeof value !== "number" && FORMULA_START.test(text)) text = `'${text}`;
  return /[";\r\n,]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(SEPARATOR));
  return BOM + lines.join("\r\n") + "\r\n";
}
