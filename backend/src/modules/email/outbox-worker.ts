/**
 * Durable email outbox worker (F07-T03). Rows are written in the same transaction as the business change
 * (registration, rejection, ticket); this worker delivers them afterwards, so a mail failure never undoes a payment.
 * - Claim: QUEUED → PROCESSING with a conditional update (one worker wins a row; no double send from overlap).
 * - Retry with backoff; FAILED after MAX_ATTEMPTS. Rows stuck in PROCESSING (crash mid-send) are re-queued.
 * - Obsolete emails (state changed since queuing) are CANCELLED with a reason, not sent.
 * - Errors are stored without email addresses or credentials.
 */
import type { Database } from "../../infrastructure/prisma.js";
import type { RenderResult } from "./email-renderer.js";
import type { MailTransport } from "./mail-transport.js";

export const MAX_ATTEMPTS = 6;
const BACKOFF_MINUTES = [1, 5, 15, 60, 180];
const STUCK_MS = 10 * 60 * 1000;

export function sanitizeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[email]").slice(0, 300);
}

export interface WorkerResult {
  sent: number;
  preview: number;
  retried: number;
  failed: number;
  skipped: number;
}

export class OutboxWorker {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly db: Database,
    private readonly transport: MailTransport,
    private readonly renderer: { render(row: { id: string; kind: string; registrationId: string | null; guestId: string | null }): Promise<RenderResult> },
    private readonly options: { batchSize?: number; now?: () => Date; log?: (message: string) => void } = {}
  ) {}

  async runOnce(): Promise<WorkerResult> {
    const now = this.options.now?.() ?? new Date();
    const result: WorkerResult = { sent: 0, preview: 0, retried: 0, failed: 0, skipped: 0 };
    await this.db.emailOutbox.updateMany({ where: { status: "PROCESSING", updatedAt: { lt: new Date(now.getTime() - STUCK_MS) } }, data: { status: "QUEUED" } });

    const candidates = await this.db.emailOutbox.findMany({
      where: { status: "QUEUED", nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: "asc" },
      take: this.options.batchSize ?? 10,
      select: { id: true, kind: true, registrationId: true, guestId: true, attempts: true }
    });

    for (const row of candidates) {
      const claimed = await this.db.emailOutbox.updateMany({ where: { id: row.id, status: "QUEUED" }, data: { status: "PROCESSING" } });
      if (claimed.count !== 1) continue;
      const attempts = row.attempts + 1;
      try {
        const rendered = await this.renderer.render(row);
        if ("skip" in rendered) {
          await this.db.emailOutbox.update({ where: { id: row.id }, data: { status: "CANCELLED", lastError: `Dilewati: ${rendered.skip}` } });
          result.skipped += 1;
          continue;
        }
        const channel = await this.transport.send(rendered.message);
        await this.db.emailOutbox.update({
          where: { id: row.id },
          data: { status: "SENT", sentAt: new Date(), attempts, lastError: channel === "preview" ? "Pratinjau lokal (tidak terkirim)" : null }
        });
        if (channel === "preview") result.preview += 1;
        else result.sent += 1;
      } catch (error) {
        const failed = attempts >= MAX_ATTEMPTS;
        const delay = BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)] ?? 60;
        await this.db.emailOutbox.update({
          where: { id: row.id },
          data: {
            status: failed ? "FAILED" : "QUEUED",
            attempts,
            lastError: sanitizeError(error),
            nextAttemptAt: new Date(now.getTime() + delay * 60 * 1000)
          }
        });
        if (failed) result.failed += 1;
        else result.retried += 1;
        this.options.log?.(`email ${row.kind} ${row.id.slice(0, 8)} gagal (percobaan ${attempts}): ${sanitizeError(error)}`);
      }
    }
    return result;
  }

  start(intervalMs: number): void {
    if (this.timer) return;
    const tick = async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.runOnce();
      } catch (error) {
        this.options.log?.(`outbox worker error: ${sanitizeError(error)}`);
      } finally {
        this.running = false;
      }
    };
    this.timer = setInterval(() => void tick(), intervalMs);
    void tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
