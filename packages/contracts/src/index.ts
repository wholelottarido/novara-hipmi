import { z } from "zod";

export const paymentModeSchema = z.enum(["MANUAL", "MIDTRANS"]);
export type PaymentMode = z.infer<typeof paymentModeSchema>;

export const categoryTypeSchema = z.enum(["TOURNAMENT", "FUN_MATCH"]);
export type CategoryType = z.infer<typeof categoryTypeSchema>;

export const delegationTypeSchema = z.enum(["HIPMI_PT", "EXTERNAL"]);
export type DelegationType = z.infer<typeof delegationTypeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())).optional()
  })
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export const healthResponseSchema = z.object({
  data: z.object({ status: z.literal("ok") })
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const adminRoleSchema = z.enum(["ADMIN", "DEVELOPER", "SCANNER"]);
export type AdminRole = z.infer<typeof adminRoleSchema>;

export const adminLoginRequestSchema = z.object({
  email: z.email("Alamat email tidak valid.").max(254),
  password: z.string().min(1, "Password wajib diisi.").max(256)
});
export type AdminLoginRequest = z.infer<typeof adminLoginRequestSchema>;

export const adminSessionResponseSchema = z.object({
  data: z.object({
    admin: z.object({ id: z.string(), email: z.string(), role: adminRoleSchema }),
    csrfToken: z.string(),
    expiresAt: z.iso.datetime()
  })
});
export type AdminSessionResponse = z.infer<typeof adminSessionResponseSchema>;
