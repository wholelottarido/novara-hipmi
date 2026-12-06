import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function createSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function createCsrfToken(sessionId: string, secret: string): string {
  return createHmac("sha256", secret).update(`admin-session:${sessionId}`, "utf8").digest("base64url");
}

export function verifyCsrfToken(sessionId: string, secret: string, token: string): boolean {
  const expected = Buffer.from(createCsrfToken(sessionId, secret), "utf8");
  const actual = Buffer.from(token, "utf8");

  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
