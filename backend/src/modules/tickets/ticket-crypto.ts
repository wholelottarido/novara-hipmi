/**
 * Ticket token handling (F07-T02).
 * - The QR payload is an opaque random token (no name, email or amount): `HPT1.<43 chars base64url>`.
 * - The database stores its SHA-256 hash (for scanner lookup) and an AES-256-GCM encrypted copy
 *   (so the participant can see the same QR again). The key never leaves the server.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

export const TICKET_PREFIX = "HPT1.";

export function newTicketToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashTicketToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export const ticketPayload = (token: string) => `${TICKET_PREFIX}${token}`;

/** Guest invitation QR (OWN-1207-11): different prefix so the scanner knows it is a guest, not a participant. */
export const GUEST_PREFIX = "HPG1.";
export const guestPayload = (token: string) => `${GUEST_PREFIX}${token}`;

export class TicketCrypto {
  private constructor(private readonly key: Buffer) {}

  /**
   * TICKET_ENCRYPTION_KEY must be 32 bytes, base64. Production refuses anything else.
   * Development without a valid key derives one from SESSION_SECRET (HKDF) so local work is not blocked.
   */
  static fromConfig(config: { NODE_ENV: string; TICKET_ENCRYPTION_KEY?: string | undefined; SESSION_SECRET?: string | undefined }): TicketCrypto {
    const raw = config.TICKET_ENCRYPTION_KEY ? Buffer.from(config.TICKET_ENCRYPTION_KEY, "base64") : null;
    if (raw && raw.length === 32) return new TicketCrypto(raw);
    if (config.NODE_ENV === "production") throw new Error("TICKET_ENCRYPTION_KEY wajib berisi 32 byte (base64) di production.");
    if (!config.SESSION_SECRET) throw new Error("TICKET_ENCRYPTION_KEY atau SESSION_SECRET diperlukan untuk tiket.");
    console.warn("TICKET_ENCRYPTION_KEY tidak valid/kosong: memakai kunci turunan khusus development.");
    return new TicketCrypto(Buffer.from(hkdfSync("sha256", config.SESSION_SECRET, "hipmi-ticket", "ticket-encryption-dev", 32)));
  }

  static forTests(key: Buffer): TicketCrypto {
    return new TicketCrypto(key);
  }

  /** iv (12) | tag (16) | ciphertext */
  encrypt(token: string): Uint8Array<ArrayBuffer> {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    return new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), body]));
  }

  decrypt(data: Uint8Array): string {
    const buffer = Buffer.from(data);
    const decipher = createDecipheriv("aes-256-gcm", this.key, buffer.subarray(0, 12));
    decipher.setAuthTag(buffer.subarray(12, 28));
    return Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString("utf8");
  }
}
