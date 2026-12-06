import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../src/lib/api";
import { isPreviewMode } from "../src/lib/preview";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Client Review Mode flag", () => {
  it("is enabled only by the exact string 'true'", () => {
    expect(isPreviewMode("true")).toBe(true);
    for (const value of [undefined, "", "false", "TRUE", "1", "yes"]) expect(isPreviewMode(value)).toBe(false);
  });
});

describe("apiRequest in preview mode", () => {
  it("never calls the network and returns a safe PREVIEW_MODE error", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const result = await apiRequest(
      "/admin/auth/login",
      { method: "POST", body: { email: "x@example.test", password: "secret-value" } },
      { preview: true }
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: false, status: 503, code: "PREVIEW_MODE" });
    expect(JSON.stringify(result)).not.toContain("secret-value");
  });

  it("still calls the backend when preview is off", async () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ data: { status: "ok" } }), { status: 200 })));
    vi.stubGlobal("fetch", fetchSpy);
    const result = await apiRequest("/health", {}, { preview: false });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, data: { status: "ok" } });
  });
});
