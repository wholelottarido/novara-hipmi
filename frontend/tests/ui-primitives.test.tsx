import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "../src/components/ui/button";
import { Alert, StatusPill } from "../src/components/ui/feedback";
import { PasswordField, TextField } from "../src/components/ui/field";
import { loginErrorMessage } from "../src/lib/admin-auth";
import { apiRequest } from "../src/lib/api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TextField", () => {
  it("links label, hint and error to the input accessibly", () => {
    render(<TextField label="Email" hint="Gunakan email panitia." error="Alamat email tidak valid." />);
    const input = screen.getByLabelText("Email");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(describedBy).toHaveLength(2);
    const texts = describedBy.map((id) => document.getElementById(id)?.textContent);
    expect(texts).toEqual(["Gunakan email panitia.", "Alamat email tidak valid."]);
  });

  it("omits invalid state when there is no error", () => {
    render(<TextField label="Nama" />);
    expect(screen.getByLabelText("Nama").hasAttribute("aria-invalid")).toBe(false);
  });
});

describe("PasswordField", () => {
  it("toggles visibility with an accessible pressed button", () => {
    render(<PasswordField label="Password" />);
    const input = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button", { name: "Tampilkan password" });
    expect(input.getAttribute("type")).toBe("password");
    fireEvent.click(toggle);
    expect(input.getAttribute("type")).toBe("text");
    expect(screen.getByRole("button", { name: "Sembunyikan password" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("Button", () => {
  it("disables and announces busy state while loading", () => {
    const onClick = vi.fn();
    render(<Button loading loadingText="Memeriksa…" onClick={onClick}>Masuk</Button>);
    const button = screen.getByRole("button");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.textContent).toContain("Memeriksa…");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("feedback", () => {
  it("uses alert role for danger and status role otherwise, with text labels", () => {
    render(<><Alert tone="danger" title="Gagal" /><Alert tone="success" title="Berhasil" /><StatusPill tone="warning">Menunggu</StatusPill></>);
    expect(screen.getByRole("alert").textContent).toContain("Gagal");
    expect(screen.getByRole("status").textContent).toContain("Berhasil");
    expect(screen.getByText("Menunggu")).toBeTruthy();
  });
});

describe("login error mapping", () => {
  it("keeps credential errors generic and converts retry time to minutes", () => {
    expect(loginErrorMessage({ ok: false, status: 401, code: "INVALID_CREDENTIALS", message: "x" })).toBe("Email atau password salah. Periksa lagi lalu coba ulang.");
    expect(loginErrorMessage({ ok: false, status: 429, code: "RATE_LIMITED", message: "x", retryAfterSeconds: 610 })).toContain("11 menit");
    expect(loginErrorMessage({ ok: false, status: 404, code: "NOT_FOUND", message: "x" })).toContain("belum aktif");
  });
});

describe("apiRequest", () => {
  it("parses error envelopes and Retry-After", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(
      JSON.stringify({ error: { code: "RATE_LIMITED", message: "Terlalu banyak.", requestId: "r1" } }),
      { status: 429, headers: { "content-type": "application/json", "retry-after": "60" } }
    ))));
    const result = await apiRequest("/admin/auth/login", { method: "POST", body: {} });
    expect(result).toMatchObject({ ok: false, status: 429, code: "RATE_LIMITED", retryAfterSeconds: 60 });
  });

  it("reports network failures without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
    const result = await apiRequest("/admin/auth/session");
    expect(result).toMatchObject({ ok: false, code: "NETWORK_ERROR" });
  });

  it("maps proxy 5xx without an envelope to a service message", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("Internal Server Error", { status: 500 }))));
    const result = await apiRequest("/admin/auth/session");
    expect(result).toMatchObject({ ok: false, code: "SERVICE_UNAVAILABLE" });
  });
});
