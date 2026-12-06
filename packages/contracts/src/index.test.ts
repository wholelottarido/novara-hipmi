import { describe, expect, it } from "vitest";
import { categoryTypeSchema, healthResponseSchema, paymentModeSchema } from "./index.js";

describe("shared contracts", () => {
  it("accepts only supported event categories and payment modes", () => {
    expect(categoryTypeSchema.parse("TOURNAMENT")).toBe("TOURNAMENT");
    expect(paymentModeSchema.parse("MANUAL")).toBe("MANUAL");
    expect(paymentModeSchema.safeParse("CASH").success).toBe(false);
  });

  it("validates the minimal health response", () => {
    expect(healthResponseSchema.parse({ data: { status: "ok" } })).toEqual({
      data: { status: "ok" }
    });
  });
});
