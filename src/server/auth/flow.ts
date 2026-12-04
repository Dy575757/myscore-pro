import "server-only";
import { readEnv } from "@/lib/env";
import { audit } from "@/server/audit";
import { type Tx, withService, withUser } from "@/server/db";
import { STEP_SECONDS, stepAt, totp, verifyTotp } from "./totp";

export const MAX_FAILED_CODES = 5;
export const LOCK_MINUTES = 15;

async function primaryTenant(c: Tx, uid: string): Promise<string | null> {
  const r = await c.query<{ tenant_id: string }>(
    `select tenant_id from memberships where user_id = $1 and revoked_at is null
     union all select tenant_id from consumers where user_id = $1 limit 1`, [uid]);
  return r.rows[0]?.tenant_id ?? null;
}

/** Demo-only first factor: choose a synthetic account. Real deployments use Supabase Auth (ADR-0011). */
export async function demoFirstFactor(uid: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (readEnv().APP_MODE !== "demo") return { ok: false, reason: "Demo sign-in is disabled outside demo mode." };
  const exists = await withService(async (c) =>
    (await c.query(`select 1 from user_profiles u join auth_factors f using (user_id) where u.user_id = $1`, [uid])).rowCount === 1);
  if (!exists) return { ok: false, reason: "Unknown demo account." };
  await withUser(uid, async (c) => audit(c, { tenantId: await primaryTenant(c, uid), action: "auth.first_factor", meta: { method: "demo_account" } }));
  return { ok: true };
}

/** Second factor: a 6-digit authenticator code, single use, with lockout after repeated failures. */
export async function secondFactor(uid: string, code: string, now = Date.now()): Promise<{ ok: true } | { ok: false; reason: string }> {
  const recentFailures = await withService(async (c) => Number((await c.query<{ n: string }>(
    `select count(*) n from audit_events where actor_id = $1 and action = 'auth.mfa_failed'
       and at > now() - make_interval(mins => $2)
       and at > coalesce((select max(at) from audit_events where actor_id = $1 and action = 'auth.mfa_verified'), '-infinity')`,
    [uid, LOCK_MINUTES])).rows[0]?.n ?? 0));
  if (recentFailures >= MAX_FAILED_CODES) {
    return { ok: false, reason: `Too many incorrect codes. Try again in ${LOCK_MINUTES} minutes.` };
  }
  const result = await withService(async (c) => {
    const f = await c.query<{ secret: string; last_step: string }>(
      "select secret, last_step from auth_factors where user_id = $1 for update", [uid]);
    const row = f.rows[0];
    if (!row) return { ok: false as const };
    const v = verifyTotp(row.secret, code.trim(), Number(row.last_step), now);
    if (v.ok) await c.query("update auth_factors set last_step = $2 where user_id = $1", [uid, v.step]);
    return v;
  });
  await withUser(uid, async (c) => audit(c, {
    tenantId: await primaryTenant(c, uid), action: result.ok ? "auth.mfa_verified" : "auth.mfa_failed", meta: { factor: "totp" },
  }));
  return result.ok ? { ok: true } : { ok: false, reason: "That code is not valid. Codes are single-use and change every 30 seconds." };
}

/** Demo helper: the current code for a synthetic account, so testers need no authenticator app. */
export async function demoCurrentCode(uid: string): Promise<string | null> {
  if (readEnv().APP_MODE !== "demo") return null;
  return withService(async (c) => {
    const r = await c.query<{ secret: string; last_step: string }>("select secret, last_step from auth_factors where user_id = $1", [uid]);
    if (!r.rows[0]) return null;
    // If the current code was already used, show the next one (codes are single use).
    const now = Date.now();
    const used = Number(r.rows[0].last_step) >= stepAt(now);
    return totp(r.rows[0].secret, used ? now + STEP_SECONDS * 1000 : now);
  });
}
