import { describe, expect, it } from "vitest";
import {
  assertDatabaseTarget,
  assertProductionDatabase,
  isDestructivePrismaCommand,
  isOfflinePrismaCommand,
  minimumPasswordLength,
  safeLabel,
  verifyConnectedIdentity
} from "../src/infrastructure/database-target.js";

const LOCAL_DEV = "postgresql://hipmi_dev:secret-a@127.0.0.1:5433/hipmi_padel_dev";
const LOCAL_TEST = "postgresql://hipmi_dev:secret-a@127.0.0.1:5433/hipmi_padel_test";
const VPS_DEV = "postgresql://novara_dev:secret-b@127.0.0.1:15432/novara_hipmi_dev?schema=public";
const PROD_VIA_TUNNEL = "postgresql://novara_dev:secret-c@127.0.0.1:15432/novara_hipmi";
const PROD_INTERNAL = "postgresql://postgres:secret-d@hipmi-padel_postgres:5432/novara_hipmi";

describe("database target allowlist", () => {
  it("accepts the local and the VPS (SSH tunnel) development databases", () => {
    expect(assertDatabaseTarget(LOCAL_DEV, "development")).toMatchObject({ kind: "local-dev", disposable: true });
    expect(assertDatabaseTarget(VPS_DEV, "development")).toMatchObject({ kind: "vps-dev-tunnel", disposable: false });
  });

  it("accepts only the local disposable test database for tests", () => {
    expect(assertDatabaseTarget(LOCAL_TEST, "test")).toMatchObject({ kind: "local-test", disposable: true });
    expect(() => assertDatabaseTarget(VPS_DEV, "test")).toThrow(/allowlist test/);
    expect(() => assertDatabaseTarget(LOCAL_DEV, "test")).toThrow(/allowlist test/);
  });

  it("never accepts a test database as development", () => {
    expect(() => assertDatabaseTarget(LOCAL_TEST, "development")).toThrow(/allowlist development/);
  });

  it("refuses the production database for every purpose, even through the tunnel", () => {
    for (const url of [PROD_VIA_TUNNEL, PROD_INTERNAL]) {
      expect(() => assertDatabaseTarget(url, "development")).toThrow(/production/);
      expect(() => assertDatabaseTarget(url, "test")).toThrow(/production/);
    }
  });

  it("refuses non-loopback hosts and unknown users or ports", () => {
    expect(() => assertDatabaseTarget("postgresql://novara_dev:x@203.0.113.10:5432/novara_hipmi_dev", "development")).toThrow(/loopback/);
    expect(() => assertDatabaseTarget("postgresql://postgres:x@127.0.0.1:15432/novara_hipmi_dev", "development")).toThrow(/allowlist/);
    expect(() => assertDatabaseTarget("postgresql://novara_dev:x@127.0.0.1:5432/novara_hipmi_dev", "development")).toThrow(/allowlist/);
    expect(() => assertDatabaseTarget(undefined, "development")).toThrow(/belum diisi/);
  });

  it("never includes the password in labels or errors", () => {
    expect(safeLabel(VPS_DEV)).toBe("novara_dev@127.0.0.1:15432/novara_hipmi_dev");
    try {
      assertDatabaseTarget(PROD_VIA_TUNNEL, "development");
    } catch (error) {
      expect(String(error)).not.toContain("secret-c");
    }
  });
});

describe("production backend database guard", () => {
  it("accepts only the production database", () => {
    expect(assertProductionDatabase(PROD_INTERNAL).database).toBe("novara_hipmi");
  });

  it("refuses development, test or missing databases in production", () => {
    for (const url of [VPS_DEV, LOCAL_DEV, LOCAL_TEST, "postgresql://u:p@hipmi-padel_postgres:5432/novara_hipmi_dev"]) {
      expect(() => assertProductionDatabase(url)).toThrow(/bukan database production/);
    }
    expect(() => assertProductionDatabase(undefined)).toThrow(/belum diisi/);
    expect(() => assertProductionDatabase("postgresql://u:secret-z@hipmi-padel_postgres:5432/novara_hipmi_dev")).not.toThrow(/secret-z/);
  });
});

describe("Prisma command classification", () => {
  it("flags commands that can drop data", () => {
    expect(isDestructivePrismaCommand(["migrate", "dev"])).toBe(true);
    expect(isDestructivePrismaCommand(["migrate", "reset", "--force"])).toBe(true);
    expect(isDestructivePrismaCommand(["db", "push"])).toBe(true);
    expect(isDestructivePrismaCommand(["db", "execute", "--file", "x.sql"])).toBe(true);
    expect(isDestructivePrismaCommand(["migrate", "deploy"])).toBe(false);
    expect(isDestructivePrismaCommand(["migrate", "status"])).toBe(false);
    expect(isDestructivePrismaCommand(["studio"])).toBe(false);
  });

  it("recognises offline commands", () => {
    expect(isOfflinePrismaCommand(["generate"])).toBe(true);
    expect(isOfflinePrismaCommand(["validate"])).toBe(true);
    expect(isOfflinePrismaCommand(["migrate", "status"])).toBe(false);
  });
});

describe("connection identity preflight (AGENT_ACCESS.md §4.2)", () => {
  const target = assertDatabaseTarget(VPS_DEV, "development");

  it("passes when the live connection is the expected database and role", async () => {
    await expect(verifyConnectedIdentity(() => Promise.resolve([{ database: "novara_hipmi_dev", role: "novara_dev" }]), target)).resolves.toEqual({
      database: "novara_hipmi_dev",
      role: "novara_dev"
    });
  });

  it("stops when the tunnel points at another database or role", async () => {
    await expect(verifyConnectedIdentity(() => Promise.resolve([{ database: "novara_hipmi", role: "novara_dev" }]), target)).rejects.toThrow(/tidak cocok/);
    await expect(verifyConnectedIdentity(() => Promise.resolve([{ database: "novara_hipmi_dev", role: "postgres" }]), target)).rejects.toThrow(/tidak cocok/);
    await expect(verifyConnectedIdentity(() => Promise.resolve([]), target)).rejects.toThrow(/tidak cocok/);
  });
});

describe("minimum admin password length per target", () => {
  it("uses the owner's 4-character minimum on every development target", () => {
    expect(minimumPasswordLength(assertDatabaseTarget(VPS_DEV, "development"))).toBe(4);
    expect(minimumPasswordLength(assertDatabaseTarget(LOCAL_DEV, "development"))).toBe(4);
  });
});
