/**
 * Developer step-up re-authentication (PROJECT_SPEC §7.1, F10-T01).
 *
 * A DEVELOPER session must re-enter its developer password right before a sensitive change.
 * Success issues a grant that is:
 * - short-lived (5 minutes by default),
 * - scoped (e.g. `payment-mode:change`),
 * - bound to the account and the client IP hash,
 * - single-use: `consume` marks it used atomically, so a replay is rejected,
 * - exclusive: issuing a new grant voids the previous unused grants for the same scope.
 *
 * Only the SHA-256 hash of the grant token is stored. Passwords and tokens are never audited or logged.
 */
import type { StepUpScope } from "@hipmi/contracts";
import { AppError } from "../../http/app-error.js";
import { hashPassword, verifyPassword } from "../../auth/password.js";
import { createSessionToken, hashSessionToken } from "../../auth/session-crypto.js";
import type { Database } from "../../infrastructure/prisma.js";

export const PAYMENT_MODE_SCOPE: StepUpScope = "payment-mode:change";
export const BANK_SCOPE: StepUpScope = "payment-bank:change";
export const DEFAULT_GRANT_TTL_MS = 5 * 60 * 1000;

const dummyHash = hashPassword("step-up-dummy-password");

export interface StepUpRepository {
  /** Developer credential hash of an active DEVELOPER account, or null. */
  findDeveloperPasswordHash(adminId: string): Promise<string | null>;
  /** Voids unused grants of the account/scope, then stores the new one (one transaction). */
  replaceGrant(input: { adminId: string; tokenHash: string; scope: StepUpScope; ipHash: string; expiresAt: Date; now: Date }): Promise<void>;
  /** Atomically marks a matching, unused, unexpired grant as used. Returns false otherwise. */
  consumeGrant(input: { adminId: string; tokenHash: string; scope: StepUpScope; ipHash: string; now: Date }): Promise<boolean>;
}

export interface StepUpServiceOptions {
  repository: StepUpRepository;
  ttlMs?: number;
  now?: () => Date;
}

export class StepUpService {
  private readonly repository: StepUpRepository;
  private readonly ttlMs: number;
  private readonly now: () => Date;

  constructor(options: StepUpServiceOptions) {
    this.repository = options.repository;
    this.ttlMs = options.ttlMs ?? DEFAULT_GRANT_TTL_MS;
    this.now = options.now ?? (() => new Date());
  }

  /** Verifies the developer password and issues a scoped single-use grant. */
  async reauthenticate(input: { adminId: string; password: string; scope: StepUpScope; ipHash: string }) {
    const stored = await this.repository.findDeveloperPasswordHash(input.adminId);
    // Always run one scrypt verification so timing does not reveal whether a credential exists.
    const matches = await verifyPassword(input.password, stored ?? (await dummyHash));
    if (!stored || !matches) {
      throw new AppError({ status: 401, code: "REAUTH_INVALID", message: "Password developer salah." });
    }
    const token = createSessionToken();
    const now = this.now();
    const expiresAt = new Date(now.getTime() + this.ttlMs);
    await this.repository.replaceGrant({
      adminId: input.adminId,
      tokenHash: hashSessionToken(token),
      scope: input.scope,
      ipHash: input.ipHash,
      expiresAt,
      now
    });
    return { grantToken: token, scope: input.scope, expiresAt };
  }

  /** Consumes a grant exactly once. Missing, wrong, expired, replayed or foreign grants are rejected. */
  async consume(input: { adminId: string; grantToken: string | undefined; scope: StepUpScope; ipHash: string }): Promise<void> {
    const token = input.grantToken?.trim();
    const consumed =
      Boolean(token) &&
      (await this.repository.consumeGrant({
        adminId: input.adminId,
        tokenHash: hashSessionToken(token as string),
        scope: input.scope,
        ipHash: input.ipHash,
        now: this.now()
      }));
    if (!consumed) throw stepUpRequiredError();
  }
}

export class PrismaStepUpRepository implements StepUpRepository {
  constructor(private readonly db: Database) {}

  async findDeveloperPasswordHash(adminId: string): Promise<string | null> {
    const admin = await this.db.adminUser.findFirst({
      where: { id: adminId, role: "DEVELOPER", isActive: true },
      select: { developerCredential: { select: { passwordHash: true } } }
    });
    return admin?.developerCredential?.passwordHash ?? null;
  }

  async replaceGrant(input: { adminId: string; tokenHash: string; scope: StepUpScope; ipHash: string; expiresAt: Date; now: Date }): Promise<void> {
    await this.db.$transaction([
      this.db.stepUpGrant.updateMany({
        where: { adminId: input.adminId, scope: input.scope, usedAt: null },
        data: { usedAt: input.now }
      }),
      this.db.stepUpGrant.create({
        data: { adminId: input.adminId, tokenHash: input.tokenHash, scope: input.scope, ipHash: input.ipHash, expiresAt: input.expiresAt }
      })
    ]);
  }

  consumeGrant(input: { adminId: string; tokenHash: string; scope: StepUpScope; ipHash: string; now: Date }): Promise<boolean> {
    return consumeGrantIn(this.db, input);
  }
}

/**
 * Single conditional UPDATE: two concurrent requests cannot both see usedAt = NULL.
 * Accepts a transaction client so a grant can be consumed atomically with the change it authorizes
 * (if that change rolls back, the grant stays unused).
 */
export async function consumeGrantIn(
  client: Pick<Database, "stepUpGrant">,
  input: { adminId: string; tokenHash: string; scope: StepUpScope; ipHash: string; now: Date }
): Promise<boolean> {
  const result = await client.stepUpGrant.updateMany({
    where: {
      tokenHash: input.tokenHash,
      adminId: input.adminId,
      scope: input.scope,
      ipHash: input.ipHash,
      usedAt: null,
      expiresAt: { gt: input.now }
    },
    data: { usedAt: input.now }
  });
  return result.count === 1;
}

export function stepUpRequiredError(): AppError {
  return new AppError({
    status: 403,
    code: "STEP_UP_REQUIRED",
    message: "Konfirmasi password developer diperlukan atau sudah kedaluwarsa. Masukkan password developer lagi."
  });
}
