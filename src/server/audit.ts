import "server-only";
import { containsRawSsn } from "@/lib/mask";
import type { Tx } from "@/server/db";

/**
 * Audit writer. Runs inside the user's own transaction (withUser), so the event commits or rolls
 * back with the change it describes, and the database stamps the actor from the session (app.audit).
 * meta must hold ids, codes and counts only: never names, addresses, SSNs, DOBs or letter text.
 */
const FORBIDDEN_KEYS = /name|address|ssn|dob|birth|body|email|phone/i;

export async function audit(tx: Tx, e: { tenantId: string | null; action: string; subject?: string; meta?: Record<string, unknown> }): Promise<void> {
  const meta = e.meta ?? {};
  for (const [k, v] of Object.entries(meta)) {
    if (FORBIDDEN_KEYS.test(k)) throw new Error(`audit meta key "${k}" may carry PII`);
    if (typeof v === "string" && containsRawSsn(v)) throw new Error("audit meta contains an SSN-shaped value");
  }
  await tx.query("select app.audit($1, $2, $3, $4::jsonb)", [e.tenantId, e.action, e.subject ?? null, JSON.stringify(meta)]);
}
