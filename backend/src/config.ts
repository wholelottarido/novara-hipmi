import { z } from "zod";

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim().length > 0 ? value : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  FRONTEND_ORIGIN: z.url().default("http://localhost:3001"),
  DATABASE_URL: optionalString,
  SESSION_SECRET: optionalString.refine((value) => value === undefined || value.length >= 32, {
    message: "SESSION_SECRET minimal 32 karakter."
  }),
  ADMIN_SESSION_TTL_HOURS: z.coerce.number().positive().max(24).default(8),
  /** Provisional policy: how long a new registration holds its slot while payment is pending. */
  REGISTRATION_HOLD_HOURS: z.coerce.number().positive().max(24 * 14).default(24),
  /** Lifetime of the participant status cookie created from the private access link. */
  PARTICIPANT_SESSION_DAYS: z.coerce.number().int().positive().max(90).default(30),
  /** 32-byte base64 key that encrypts stored ticket tokens (required in production). */
  TICKET_ENCRYPTION_KEY: optionalString,
  /** dev_outbox: write emails as local preview files only. smtp: send through SMTP (e.g. Gmail + App Password). */
  EMAIL_PROVIDER: z.enum(["dev_outbox", "smtp"]).default("dev_outbox"),
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  /** true for port 465 (TLS), false for 587 (STARTTLS). */
  SMTP_SECURE: z.enum(["true", "false"]).default("true").transform((value) => value === "true"),
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  /** Sender shown to participants, e.g. "HIPMI Padel <alamat@gmail.com>". Defaults to SMTP_USER. */
  EMAIL_FROM: optionalString,
  /**
   * Outside production, real emails go ONLY to these comma-separated addresses; everything else is written to
   * the local preview folder (no real mail to participants during development/tests).
   */
  EMAIL_DEV_ALLOWLIST: optionalString,
  EMAIL_WORKER_INTERVAL_SECONDS: z.coerce.number().int().min(5).max(3600).default(15),
  /**
   * Organizer addresses notified when a transfer proof is uploaded (OWN-1209-2), comma-separated. Empty = no
   * notification. Kept in the private env, never in Git.
   */
  ADMIN_NOTIFY_EMAILS: z
    .string()
    .optional()
    .transform((value) => (value ?? "").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean))
    .pipe(z.array(z.email("ADMIN_NOTIFY_EMAILS berisi alamat email yang tidak valid.")).max(10)),
  /** Public site address used in email links (defaults to FRONTEND_ORIGIN). */
  PUBLIC_SITE_URL: optionalString,
  /** Private, non-public directory for payment proofs (persistent volume in production). */
  PRIVATE_UPLOAD_DIR: z.string().min(1).default("./.private-uploads"),
  /** Hops of trusted reverse proxy (EasyPanel/Traefik + Next.js rewrite) for request.ip. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1)
});

export type AppConfig = z.infer<typeof envSchema>;

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return envSchema.parse(env);
}
