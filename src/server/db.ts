import "server-only";
import { Pool, type PoolClient } from "pg";

/**
 * Database access. Every request on behalf of a person runs through withUser: it opens a
 * transaction, drops to the `authenticated` role and sets the user id the way Supabase does, so the
 * row-level security policies in supabase/migrations decide what the query may see or change.
 * withService is for system writes (AI output, QC results) and must only be used AFTER the caller's
 * access to the case has been confirmed through withUser.
 */
let pool: Pool | undefined;

function getPool(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
    pool = new Pool({ connectionString: url, max: 10 });
  }
  return pool;
}

export type Tx = PoolClient;

async function inTx<T>(setup: (c: PoolClient) => Promise<void>, fn: (c: Tx) => Promise<T>): Promise<T> {
  const c = await getPool().connect();
  try {
    await c.query("begin");
    await setup(c);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function withUser<T>(userId: string, fn: (c: Tx) => Promise<T>): Promise<T> {
  if (!UUID.test(userId)) throw new Error("invalid user id");
  return inTx(async (c) => {
    await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)",
      [userId, JSON.stringify({ sub: userId, role: "authenticated" })]);
    await c.query("set local role authenticated");
  }, fn);
}

export function withService<T>(fn: (c: Tx) => Promise<T>): Promise<T> {
  return inTx(async (c) => {
    await c.query("select set_config('request.jwt.claim.sub', '', true)");
  }, fn);
}

/** Friendly text for a database rule violation (our triggers raise "code: message"). */
export function ruleMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/row-level security|permission denied/.test(msg)) return "You do not have permission to do that.";
  const m = msg.match(/^[a-z_]+: (.*)$/);
  return m?.[1] ?? "The action could not be completed.";
}
