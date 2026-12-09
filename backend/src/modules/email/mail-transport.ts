/**
 * Mail transports (F07-T03).
 * - SmtpTransport: real delivery (e.g. Gmail with an App Password). Credentials come from env only.
 * - FileSinkTransport: development preview — writes each email as a standalone HTML file (inline images as data URIs).
 * - AllowlistTransport: outside production, only allowlisted recipients reach the real transport; all others go
 *   to the file sink, so development and tests never email real participants.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  /** Inline image referenced as `cid:<cid>` in the HTML. */
  cid: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments: MailAttachment[];
  /** For file names / logs only (never personal data). */
  reference: string;
}

export interface MailTransport {
  /** Resolves with where the message went ("smtp" | "preview"); rejects on delivery failure. */
  send(message: MailMessage): Promise<"smtp" | "preview">;
}

export class SmtpTransport implements MailTransport {
  private readonly transporter;

  constructor(
    options: { host: string; port: number; secure: boolean; user: string; pass: string },
    private readonly from: string
  ) {
    this.transporter = nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.secure,
      auth: { user: options.user, pass: options.pass },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000
    });
  }

  async send(message: MailMessage): Promise<"smtp"> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      attachments: message.attachments.map((item) => ({ filename: item.filename, content: item.content, contentType: item.contentType, cid: item.cid }))
    });
    return "smtp";
  }
}

const escapeAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export class FileSinkTransport implements MailTransport {
  constructor(private readonly directory: string) {}

  async send(message: MailMessage): Promise<"preview"> {
    await mkdir(this.directory, { recursive: true });
    let html = message.html;
    for (const item of message.attachments) {
      html = html.split(`cid:${item.cid}`).join(`data:${item.contentType};base64,${item.content.toString("base64")}`);
    }
    const header = `<!-- Pratinjau email lokal (tidak terkirim). Kepada: ${escapeAttr(message.to)} | Subjek: ${escapeAttr(message.subject)} -->\n`;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    await writeFile(path.join(this.directory, `${stamp}-${message.reference}.html`), header + html, { mode: 0o600 });
    return "preview";
  }
}

export class AllowlistTransport implements MailTransport {
  private readonly allowed: Set<string>;

  constructor(
    private readonly real: MailTransport,
    private readonly preview: MailTransport,
    allowlist: string[]
  ) {
    this.allowed = new Set(allowlist.map((item) => item.trim().toLowerCase()).filter(Boolean));
  }

  send(message: MailMessage): Promise<"smtp" | "preview"> {
    // Several recipients (organizer notices): real mail only when every one of them is allowlisted.
    const recipients = message.to.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
    return recipients.length > 0 && recipients.every((item) => this.allowed.has(item)) ? this.real.send(message) : this.preview.send(message);
  }
}

/** Builds the transport from config; production refuses to run without real SMTP settings. */
export function transportFromConfig(config: {
  NODE_ENV: string;
  EMAIL_PROVIDER: "dev_outbox" | "smtp";
  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_SECURE: boolean;
  SMTP_USER?: string | undefined;
  SMTP_PASS?: string | undefined;
  EMAIL_FROM?: string | undefined;
  EMAIL_DEV_ALLOWLIST?: string | undefined;
  PRIVATE_UPLOAD_DIR: string;
}): { transport: MailTransport; description: string } {
  const preview = new FileSinkTransport(path.join(config.PRIVATE_UPLOAD_DIR, "outbox-preview"));
  if (config.EMAIL_PROVIDER === "dev_outbox") {
    if (config.NODE_ENV === "production") throw new Error("EMAIL_PROVIDER=dev_outbox tidak boleh dipakai di production.");
    return { transport: preview, description: "pratinjau lokal (tidak ada email terkirim)" };
  }
  if (!config.SMTP_USER || !config.SMTP_PASS) {
    if (config.NODE_ENV === "production") throw new Error("EMAIL_PROVIDER=smtp membutuhkan SMTP_USER dan SMTP_PASS.");
    // Development: keep the backend running; emails stay local until the App Password is filled in.
    return { transport: preview, description: "SMTP belum lengkap (SMTP_USER/SMTP_PASS kosong) — sementara pratinjau lokal" };
  }
  const smtp = new SmtpTransport(
    { host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_SECURE, user: config.SMTP_USER, pass: config.SMTP_PASS },
    config.EMAIL_FROM ?? config.SMTP_USER
  );
  if (config.NODE_ENV === "production") return { transport: smtp, description: `SMTP ${config.SMTP_HOST}` };
  const allowlist = (config.EMAIL_DEV_ALLOWLIST ?? "").split(",");
  const count = allowlist.filter((item) => item.trim()).length;
  return {
    transport: new AllowlistTransport(smtp, preview, allowlist),
    description: `SMTP ${config.SMTP_HOST} hanya untuk ${count} alamat allowlist; lainnya pratinjau lokal`
  };
}
