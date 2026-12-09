import { describe, expect, it } from "vitest";
import { canOfferUndo } from "../src/lib/admin-check-in";

describe("canOfferUndo (OWN-1209-3)", () => {
  const at = "2026-12-20T08:00:00.000Z";
  const now = Date.parse(at);
  const mine = { at, by: "scanner@example.test" };

  it("never offers an undo when there is no check-in", () => {
    expect(canOfferUndo("ADMIN", "admin@example.test", null, 5, now)).toBe(false);
  });

  it("lets organizers undo any check-in at any time", () => {
    expect(canOfferUndo("ADMIN", "admin@example.test", mine, 5, now + 3 * 60 * 60_000)).toBe(true);
    expect(canOfferUndo("DEVELOPER", "dev@example.test", mine, 5, now)).toBe(true);
  });

  it("limits a scanner to its own check-in within the window", () => {
    expect(canOfferUndo("SCANNER", "scanner@example.test", mine, 5, now + 5 * 60_000)).toBe(true);
    expect(canOfferUndo("SCANNER", "scanner@example.test", mine, 5, now + 5 * 60_000 + 1)).toBe(false);
    expect(canOfferUndo("SCANNER", "other@example.test", mine, 5, now)).toBe(false);
  });
});
