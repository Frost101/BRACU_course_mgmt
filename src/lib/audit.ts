import type { BatchItem } from 'drizzle-orm/batch';
import { getDb, type Db } from '@/lib/db';
import { auditLog } from '@/lib/db/schema';
import { newId } from '@/lib/ids';

export type AuditEntry = {
  courseId: string | null;
  actorType: 'staff' | 'student' | 'system';
  actorId: string | null;
  action: string;
  summary: string;
};

/** Statement for use inside a batch, so the audit row commits with the change it describes. */
export function auditStmt(db: Db, entry: AuditEntry): BatchItem<'sqlite'> {
  return db.insert(auditLog).values({ id: newId(), ...entry, createdAt: new Date() });
}

/** Writes one audit row. Never throws: a failed log write must not fail the action. */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    await auditStmt(getDb(), entry);
  } catch (error) {
    console.error('Audit write failed', entry.action, error);
  }
}
