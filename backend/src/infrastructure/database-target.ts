/**
 * Database target allowlist shared by the Prisma CLI config, seed, admin provisioning, the dev
 * server and integration tests. Dependency-free so prisma.config.ts can import it.
 *
 * Rules:
 * - The production database (`novara_hipmi`) is never a development or test target.
 * - Development/test targets must be on loopback (local PostgreSQL or an SSH tunnel).
 * - Each purpose has an explicit allowlist; a test database can never be the dev database.
 * - Destructive schema commands (`migrate dev`, `migrate reset`, `db push`) run only on the
 *   disposable local Laragon databases, never on the shared VPS development database.
 */
export type DatabasePurpose = "development" | "test";
export type DatabaseTargetKind = "local-dev" | "vps-dev-tunnel" | "local-test";

export interface DatabaseTarget {
  kind: DatabaseTargetKind;
  purpose: DatabasePurpose;
  host: string;
  port: string;
  database: string;
  user: string;
  /** Safe for commands that can drop data (local disposable databases only). */
  disposable: boolean;
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
export const PRODUCTION_DATABASES = new Set(["novara_hipmi"]);

const ALLOWLIST: Array<Omit<DatabaseTarget, "host" | "user"> & { user?: string }> = [
  { kind: "local-dev", purpose: "development", port: "5433", database: "hipmi_padel_dev", disposable: true },
  { kind: "vps-dev-tunnel", purpose: "development", port: "15432", database: "novara_hipmi_dev", user: "novara_dev", disposable: false },
  { kind: "local-test", purpose: "test", port: "5433", database: "hipmi_padel_test", disposable: true }
];

export class DatabaseTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseTargetError";
  }
}

/** Parses without ever returning or logging the password. */
export function describeDatabaseUrl(url: string): { host: string; port: string; database: string; user: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new DatabaseTargetError("Database URL tidak valid.");
  }
  return {
    host: parsed.hostname,
    port: parsed.port || "5432",
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
    user: decodeURIComponent(parsed.username)
  };
}

export function safeLabel(url: string): string {
  const { user, host, port, database } = describeDatabaseUrl(url);
  return `${user}@${host}:${port}/${database}`;
}

/** Returns the allowlisted target for `purpose` or throws with a safe (password-free) message. */
export function assertDatabaseTarget(url: string | undefined, purpose: DatabasePurpose): DatabaseTarget {
  if (!url) throw new DatabaseTargetError(`URL database untuk ${purpose} belum diisi.`);
  const { host, port, database, user } = describeDatabaseUrl(url);
  const label = `${user}@${host}:${port}/${database}`;

  if (PRODUCTION_DATABASES.has(database)) {
    throw new DatabaseTargetError(`Ditolak: ${label} adalah database production. Gunakan novara_hipmi_dev atau database lokal.`);
  }
  if (!LOOPBACK.has(host)) {
    throw new DatabaseTargetError(`Ditolak: ${label} bukan host loopback. Akses database VPS hanya lewat SSH tunnel ke 127.0.0.1.`);
  }
  const match = ALLOWLIST.find(
    (entry) => entry.purpose === purpose && entry.port === port && entry.database === database && (!entry.user || entry.user === user)
  );
  if (!match) {
    const allowed = ALLOWLIST.filter((entry) => entry.purpose === purpose)
      .map((entry) => `${entry.user ? `${entry.user}@` : ""}127.0.0.1:${entry.port}/${entry.database}`)
      .join(", ");
    throw new DatabaseTargetError(`Ditolak: ${label} tidak ada di allowlist ${purpose} (${allowed}).`);
  }
  return { ...match, host, user };
}

/**
 * The reverse guard: a production backend (NODE_ENV=production) only ever talks to the production
 * database, so development/test data can never be served or mixed into production by a wrong URL.
 */
export function assertProductionDatabase(url: string | undefined): { database: string; label: string } {
  if (!url) throw new DatabaseTargetError("DATABASE_URL production belum diisi.");
  const { database } = describeDatabaseUrl(url);
  const label = safeLabel(url);
  if (!PRODUCTION_DATABASES.has(database)) {
    throw new DatabaseTargetError(
      `Ditolak: NODE_ENV=production tetapi ${label} bukan database production (${[...PRODUCTION_DATABASES].join(", ")}). Database development/test tidak boleh dipakai production.`
    );
  }
  return { database, label };
}

/** Prisma subcommands that may drop or rewrite data and therefore need a disposable target. */
export function isDestructivePrismaCommand(argv: string[]): boolean {
  const args = argv.map((arg) => arg.toLowerCase());
  const has = (word: string) => args.includes(word);
  return (has("migrate") && (has("dev") || has("reset"))) || (has("db") && (has("push") || has("execute")));
}

/** Prisma subcommands that do not touch the database at all. */
export function isOfflinePrismaCommand(argv: string[]): boolean {
  const args = argv.map((arg) => arg.toLowerCase());
  return args.includes("generate") || args.includes("validate") || args.includes("format") || args.includes("version") || args.includes("-v") || args.includes("--version");
}

/**
 * AGENT_ACCESS.md §4.2: before writing, confirm identity through the SAME connection that will write.
 * `query` runs `SELECT current_database(), current_user` on that connection.
 */
export async function verifyConnectedIdentity(
  query: () => Promise<Array<{ database: string; role: string }>>,
  target: DatabaseTarget
): Promise<{ database: string; role: string }> {
  const [row] = await query();
  if (!row || row.database !== target.database || row.role !== target.user) {
    throw new DatabaseTargetError(
      `Identitas koneksi tidak cocok: terhubung ke ${row?.role ?? "?"}@${row?.database ?? "?"}, diharapkan ${target.user}@${target.database}. Operasi dihentikan.`
    );
  }
  return row;
}

export const IDENTITY_SQL = "SELECT current_database() AS database, current_user AS role";

/** Owner decision 2026-12-06: 4 characters on every development target (overrides AGENT_ACCESS.md strong-password rule). */
export function minimumPasswordLength(target: DatabaseTarget): number {
  void target;
  return 4;
}
