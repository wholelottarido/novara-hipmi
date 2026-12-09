import { describe, expect, it } from "vitest";
import { adminNavItems } from "../src/lib/admin-nav";

describe("admin navigation by session role", () => {
  it("hides the payment method page from ADMIN sessions (normal password)", () => {
    const keys = adminNavItems("ADMIN").map((item) => item.key);
    expect(keys).not.toContain("payment-method");
    expect(keys).toEqual(["overview", "participants", "payments", "tickets", "scanner", "guests", "reports", "event-settings"]);
  });

  it("links the guest list for every committee role", () => {
    for (const role of ["ADMIN", "DEVELOPER", "SCANNER"] as const) {
      expect(adminNavItems(role).find((item) => item.key === "guests")?.href).toBe("/admin/guests");
    }
  });

  it("shows the payment method page to DEVELOPER sessions (developer password) on top of the admin menu", () => {
    const items = adminNavItems("DEVELOPER");
    expect(items.map((item) => item.key)).toEqual(["overview", "participants", "payments", "tickets", "scanner", "guests", "reports", "event-settings", "payment-method"]);
    expect(items.find((item) => item.key === "payment-method")?.href).toBe("/admin/settings/payment");
  });

  it("hides organizer settings from SCANNER sessions", () => {
    const keys = adminNavItems("SCANNER").map((item) => item.key);
    expect(keys).not.toContain("event-settings");
    expect(keys).not.toContain("reports");
    expect(keys).not.toContain("payment-method");
    expect(adminNavItems("ADMIN").find((item) => item.key === "event-settings")?.href).toBe("/admin/settings/event");
  });

  it("links the scanner for every committee role but keeps participant data from SCANNER sessions", () => {
    for (const role of ["ADMIN", "DEVELOPER", "SCANNER"] as const) {
      expect(adminNavItems(role).find((item) => item.key === "scanner")?.href).toBe("/admin/scanner");
    }
    expect(adminNavItems("SCANNER").map((item) => item.key)).not.toContain("participants");
    expect(adminNavItems("SCANNER").map((item) => item.key)).not.toContain("tickets");
    expect(adminNavItems("ADMIN").find((item) => item.key === "tickets")?.href).toBe("/admin/tickets");
    expect(adminNavItems("ADMIN").find((item) => item.key === "participants")?.href).toBe("/admin/participants");
  });
});
