import { AppError } from "../http/app-error.js";
import { verifyPassword } from "./password.js";
import {
  createCsrfToken,
  createSessionToken,
  hashSessionToken,
  verifyCsrfToken
} from "./session-crypto.js";

const dummyPasswordHash = import("./password.js").then(({ hashPassword }) =>
  hashPassword("non-login-dummy-password")
);

export type AdminRole = "ADMIN" | "DEVELOPER" | "SCANNER";

export interface AdminIdentity {
  id: string;
  email: string;
  passwordHash: string;
  role: AdminRole;
  isActive: boolean;
}

export interface StoredAdminSession {
  id: string;
  admin: Omit<AdminIdentity, "passwordHash">;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AuthRepository {
  findAdminByEmail(email: string): Promise<AdminIdentity | null>;
  createSession(input: {
    adminId: string;
    tokenHash: string;
    expiresAt: Date;
    ipHash?: string;
    userAgent?: string;
  }): Promise<{ id: string }>;
  findSessionByTokenHash(tokenHash: string): Promise<StoredAdminSession | null>;
  revokeSession(tokenHash: string, revokedAt: Date): Promise<boolean>;
}

export interface AuthServiceOptions {
  repository: AuthRepository;
  sessionSecret: string;
  sessionTtlMs?: number;
  now?: () => Date;
}

export class AuthService {
  private readonly repository: AuthRepository;
  private readonly sessionSecret: string;
  private readonly sessionTtlMs: number;
  private readonly now: () => Date;

  constructor(options: AuthServiceOptions) {
    if (options.sessionSecret.length < 32) {
      throw new Error("SESSION_SECRET minimal 32 karakter.");
    }

    this.repository = options.repository;
    this.sessionSecret = options.sessionSecret;
    this.sessionTtlMs = options.sessionTtlMs ?? 8 * 60 * 60 * 1000;
    this.now = options.now ?? (() => new Date());
  }

  async login(input: { email: string; password: string; ipHash?: string; userAgent?: string }) {
    const email = input.email.trim().toLowerCase();
    const admin = await this.repository.findAdminByEmail(email);
    const candidateHash = admin?.passwordHash ?? (await dummyPasswordHash);
    const passwordMatches = await verifyPassword(input.password, candidateHash);

    if (!admin || !admin.isActive || !passwordMatches) {
      throw new AppError({
        status: 401,
        code: "INVALID_CREDENTIALS",
        message: "Email atau password tidak valid."
      });
    }

    const token = createSessionToken();
    const expiresAt = new Date(this.now().getTime() + this.sessionTtlMs);
    const session = await this.repository.createSession({
      adminId: admin.id,
      tokenHash: hashSessionToken(token),
      expiresAt,
      ...(input.ipHash ? { ipHash: input.ipHash } : {}),
      ...(input.userAgent ? { userAgent: input.userAgent } : {})
    });

    return {
      token,
      csrfToken: createCsrfToken(session.id, this.sessionSecret),
      expiresAt,
      admin: { id: admin.id, email: admin.email, role: admin.role }
    };
  }

  async authenticate(token: string) {
    const session = await this.repository.findSessionByTokenHash(hashSessionToken(token));

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= this.now().getTime() ||
      !session.admin.isActive
    ) {
      throw new AppError({
        status: 401,
        code: "SESSION_INVALID",
        message: "Sesi tidak valid atau telah berakhir."
      });
    }

    return session;
  }

  csrfTokenFor(sessionId: string): string {
    return createCsrfToken(sessionId, this.sessionSecret);
  }

  verifyCsrf(sessionId: string, token: string): boolean {
    return verifyCsrfToken(sessionId, this.sessionSecret, token);
  }

  async logout(token: string): Promise<void> {
    await this.repository.revokeSession(hashSessionToken(token), this.now());
  }
}
