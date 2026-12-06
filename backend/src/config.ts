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
  /** Hops of trusted reverse proxy (EasyPanel/Traefik + Next.js rewrite) for request.ip. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1)
});

export type AppConfig = z.infer<typeof envSchema>;

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return envSchema.parse(env);
}
