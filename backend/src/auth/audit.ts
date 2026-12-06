export interface AuditEntry {
  actorId: string | null;
  eventType: string;
  entityType: string;
  entityId?: string;
  reason?: string;
  requestId?: string;
  ipHash?: string;
  oldValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
}

export interface AuditRecorder {
  record(entry: AuditEntry): Promise<void>;
}

/** Used only when no database is configured (unit tests / DB-less dev). */
export class MemoryAuditRecorder implements AuditRecorder {
  readonly entries: AuditEntry[] = [];

  record(entry: AuditEntry): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}
