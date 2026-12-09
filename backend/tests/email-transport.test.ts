import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readConfig } from "../src/config.js";
import { AllowlistTransport, FileSinkTransport, transportFromConfig, type MailMessage, type MailTransport } from "../src/modules/email/mail-transport.js";
import { sanitizeError } from "../src/modules/email/outbox-worker.js";

const message = (to: string): MailMessage => ({
  to,
  subject: "Tiket",
  html: '<img src="cid:ticket-qr">',
  text: "Tiket",
  reference: "ticket_delivery-abc",
  attachments: [{ filename: "q.png", content: Buffer.from("png-bytes"), contentType: "image/png", cid: "ticket-qr" }]
});

let dir = "";
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = "";
});

describe("mail transports", () => {
  it("previews to a local HTML file with inline images as data URIs", async () => {
    dir = await mkdtemp(path.join(tmpdir(), "hipmi-mail-"));
    await expect(new FileSinkTransport(dir).send(message("peserta@example.test"))).resolves.toBe("preview");
    const [file] = await readdir(dir);
    const html = await readFile(path.join(dir, file ?? ""), "utf8");
    expect(file).toMatch(/ticket_delivery-abc\.html$/);
    expect(html).toContain(`data:image/png;base64,${Buffer.from("png-bytes").toString("base64")}`);
    expect(html).not.toContain("cid:ticket-qr");
  });

  it("sends for real only to allowlisted addresses (case-insensitive) outside production", async () => {
    const sent: string[] = [];
    const real: MailTransport = { send: (m) => (sent.push(`real:${m.to}`), Promise.resolve("smtp" as const)) };
    const preview: MailTransport = { send: (m) => (sent.push(`preview:${m.to}`), Promise.resolve("preview" as const)) };
    const transport = new AllowlistTransport(real, preview, [" Owner@Example.test ", ""]);
    await transport.send(message("owner@example.test"));
    await transport.send(message("peserta@example.test"));
    expect(sent).toEqual(["real:owner@example.test", "preview:peserta@example.test"]);
    // Several recipients (organizer notice): real only when every address is allowlisted.
    const both = new AllowlistTransport(real, preview, ["owner@example.test", "panitia@example.test"]);
    sent.length = 0;
    await both.send(message("owner@example.test, panitia@example.test"));
    await both.send(message("owner@example.test, orang-lain@example.test"));
    expect(sent).toEqual(["real:owner@example.test, panitia@example.test", "preview:owner@example.test, orang-lain@example.test"]);
  });

  it("reads ADMIN_NOTIFY_EMAILS as a normalized list and refuses invalid addresses", () => {
    expect(readConfig({ NODE_ENV: "test", ADMIN_NOTIFY_EMAILS: " Panitia@Example.test , kedua@example.test ," }).ADMIN_NOTIFY_EMAILS).toEqual(["panitia@example.test", "kedua@example.test"]);
    expect(readConfig({ NODE_ENV: "test" }).ADMIN_NOTIFY_EMAILS).toEqual([]);
    expect(() => readConfig({ NODE_ENV: "test", ADMIN_NOTIFY_EMAILS: "bukan-email" })).toThrow();
  });

  it("refuses unsafe configurations", () => {
    const base = { SMTP_HOST: "smtp.example.test", SMTP_PORT: 465, SMTP_SECURE: true, PRIVATE_UPLOAD_DIR: "./x" };
    expect(() => transportFromConfig({ ...base, NODE_ENV: "production", EMAIL_PROVIDER: "dev_outbox" })).toThrow(/production/);
    expect(() => transportFromConfig({ ...base, NODE_ENV: "production", EMAIL_PROVIDER: "smtp" })).toThrow(/SMTP_USER/);
    expect(transportFromConfig({ ...base, NODE_ENV: "development", EMAIL_PROVIDER: "smtp" }).description).toContain("pratinjau lokal");
    const dev = transportFromConfig({ ...base, NODE_ENV: "development", EMAIL_PROVIDER: "smtp", SMTP_USER: "u@example.test", SMTP_PASS: "app-password", EMAIL_DEV_ALLOWLIST: "a@example.test,b@example.test" });
    expect(dev.description).toContain("2 alamat allowlist");
    expect(dev.description).not.toContain("u@example.test");
    expect(dev.description).not.toContain("app-password");
  });

  it("strips email addresses from stored errors", () => {
    expect(sanitizeError(new Error("550 5.1.1 <peserta@gmail.com> mailbox not found"))).toBe("550 5.1.1 <[email]> mailbox not found");
  });
});
