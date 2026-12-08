/**
 * Private file storage for payment proofs (never served statically).
 * Files live under PRIVATE_UPLOAD_DIR with random names; the database keeps only the storage key.
 * Keys are validated so a stored key can never escape the base directory.
 */
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export type ProofKind = { mimeType: "image/png" | "image/jpeg" | "application/pdf"; extension: "png" | "jpg" | "pdf" };

/** Detects the real file type from its first bytes (magic numbers); returns null for anything else. */
export function detectProofKind(bytes: Buffer): ProofKind | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: "image/png", extension: "png" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("latin1") === "%PDF-") {
    return { mimeType: "application/pdf", extension: "pdf" };
  }
  return null;
}

const KEY_PATTERN = /^(proofs|qris|follows)\/[0-9a-f-]{36}\.(png|jpg|pdf)$/;

export class PrivateStorage {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolve(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error("Storage key tidak valid.");
    const full = path.resolve(this.baseDir, key);
    if (!full.startsWith(this.baseDir + path.sep)) throw new Error("Storage key tidak valid.");
    return full;
  }

  async saveProof(bytes: Buffer, kind: ProofKind): Promise<{ key: string; sha256: string }> {
    return this.save("proofs", bytes, kind);
  }

  /** Organizer QRIS images (PNG/JPEG only; the caller checks the kind). */
  async saveQris(bytes: Buffer, kind: ProofKind): Promise<{ key: string; sha256: string }> {
    return this.save("qris", bytes, kind);
  }

  /** Instagram follow screenshots (PNG/JPEG only; the caller checks the kind). */
  async saveFollowProof(bytes: Buffer, kind: ProofKind): Promise<{ key: string; sha256: string }> {
    return this.save("follows", bytes, kind);
  }

  private async save(folder: "proofs" | "qris" | "follows", bytes: Buffer, kind: ProofKind): Promise<{ key: string; sha256: string }> {
    const key = `${folder}/${randomUUID()}.${kind.extension}`;
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, bytes, { flag: "wx", mode: 0o600 });
    return { key, sha256: createHash("sha256").update(bytes).digest("hex") };
  }

  async open(key: string) {
    const full = this.resolve(key);
    const info = await stat(full);
    return { size: info.size, stream: createReadStream(full) };
  }

  async remove(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }
}
