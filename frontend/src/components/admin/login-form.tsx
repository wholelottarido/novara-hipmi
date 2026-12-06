"use client";

import { adminLoginRequestSchema, type AdminLoginRequest } from "@hipmi/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { PasswordField, TextField } from "@/components/ui/field";
import { loginAdmin, loginErrorMessage } from "@/lib/admin-auth";

export function AdminLoginForm() {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors, isSubmitting }
  } = useForm<AdminLoginRequest>({
    resolver: zodResolver(adminLoginRequestSchema),
    defaultValues: { email: "", password: "" },
    shouldFocusError: true
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const result = await loginAdmin(values);

    if (result.ok) {
      router.replace("/admin");
      return;
    }

    if (result.fieldErrors) {
      for (const [field, messages] of Object.entries(result.fieldErrors)) {
        if (field === "email" || field === "password") setError(field, { message: messages[0] ?? "Tidak valid." });
      }
    }
    setFormError(loginErrorMessage(result));
    resetField("password");
    setFocus("password");
  });

  return (
    <form className="form-stack" onSubmit={(event) => void onSubmit(event)} noValidate aria-describedby={formError ? "login-error" : undefined}>
      {formError ? (
        <div id="login-error">
          <Alert tone="danger" title="Login gagal">{formError}</Alert>
        </div>
      ) : null}
      <TextField
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        error={errors.email?.message}
        {...register("email")}
      />
      <PasswordField
        label="Password"
        autoComplete="current-password"
        required
        error={errors.password?.message}
        {...register("password")}
      />
      <Button type="submit" variant="accent" loading={isSubmitting} loadingText="Memeriksa…" icon={<ArrowRight aria-hidden="true" />} className="button-block">
        Masuk
      </Button>
    </form>
  );
}
