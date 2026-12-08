import type { StepUpScope } from "@hipmi/contracts";
import type { StepUpRepository } from "../../src/modules/step-up/step-up.js";

export interface MemoryGrant {
  adminId: string;
  tokenHash: string;
  scope: StepUpScope;
  ipHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

/** In-memory StepUpRepository for DB-independent tests. Never used at runtime. */
export class MemoryStepUpRepository implements StepUpRepository {
  readonly credentials = new Map<string, string>();
  readonly grants: MemoryGrant[] = [];

  setDeveloperPassword(adminId: string, passwordHash: string) {
    this.credentials.set(adminId, passwordHash);
  }

  findDeveloperPasswordHash(adminId: string) {
    return Promise.resolve(this.credentials.get(adminId) ?? null);
  }

  replaceGrant(input: { adminId: string; tokenHash: string; scope: StepUpScope; ipHash: string; expiresAt: Date; now: Date }) {
    for (const grant of this.grants) {
      if (grant.adminId === input.adminId && grant.scope === input.scope && !grant.usedAt) grant.usedAt = input.now;
    }
    this.grants.push({ adminId: input.adminId, tokenHash: input.tokenHash, scope: input.scope, ipHash: input.ipHash, expiresAt: input.expiresAt, usedAt: null });
    return Promise.resolve();
  }

  consumeGrant(input: { adminId: string; tokenHash: string; scope: StepUpScope; ipHash: string; now: Date }) {
    const grant = this.grants.find(
      (candidate) =>
        candidate.tokenHash === input.tokenHash &&
        candidate.adminId === input.adminId &&
        candidate.scope === input.scope &&
        candidate.ipHash === input.ipHash &&
        !candidate.usedAt &&
        candidate.expiresAt.getTime() > input.now.getTime()
    );
    if (!grant) return Promise.resolve(false);
    grant.usedAt = input.now;
    return Promise.resolve(true);
  }
}
