import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

/**
 * Wallet concurrency against a real Postgres (blueprint §19 "wallet concurrency").
 * Requires DATABASE_URL to a database with the shim + migrations applied (scripts/test-db.sh).
 * Uses separate connections so requests genuinely race.
 */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for DB tests; this suite is not silently skipped.");

const T = "00000000-0000-0000-0000-00000000aaaa";
const CASE = "00000000-0000-0000-0000-00000000cccc";
const AGENT = "00000000-0000-0000-0000-00000000a9e7";
const pool = new pg.Pool({ connectionString: url, max: 25 });

async function letter(i: number): Promise<string> {
  const { rows } = await pool.query(
    `insert into letters (tenant_id, case_id, recipient, body, status) values ($1,$2,'CRA',$3,'qc_passed') returning id, body_hash`,
    [T, CASE, `Letter ${i} ${Math.random()}`]);
  await pool.query(
    `insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by) values ($1,'letter_final',$2,$3,$4,$5)`,
    [T, CASE, rows[0].id, rows[0].body_hash, AGENT]);
  return rows[0].id;
}

async function wallet() {
  const { rows } = await pool.query(`select available_cents::int a, reserved_cents::int r from wallets where tenant_id=$1`, [T]);
  return rows[0] as { a: number; r: number };
}

beforeAll(async () => {
  await pool.query(`delete from approvals where tenant_id=$1`, [T]);
  await pool.query(`delete from mail_orders where tenant_id=$1`, [T]);
  await pool.query(`alter table wallet_ledger disable trigger wallet_ledger_append_only`);
  await pool.query(`delete from wallet_ledger where tenant_id=$1`, [T]);
  await pool.query(`alter table wallet_ledger enable trigger wallet_ledger_append_only`);
  await pool.query(`delete from wallets where tenant_id=$1`, [T]);
  await pool.query(`delete from letters where tenant_id=$1`, [T]);
  await pool.query(`delete from cases where tenant_id=$1`, [T]);
  await pool.query(`delete from consumers where tenant_id=$1`, [T]);
  await pool.query(`delete from memberships where tenant_id=$1`, [T]);
  await pool.query(`delete from tenants where id=$1`, [T]);
  await pool.query(`insert into tenants (id, kind, name, plan_code) values ($1,'company','Race Co','enterprise')`, [T]);
  await pool.query(`insert into memberships (tenant_id, user_id, role) values ($1,$2,'credit_agent')`, [T, AGENT]);
  const { rows } = await pool.query(`insert into consumers (tenant_id, first_name, last_name) values ($1,'Race','Test') returning id`, [T]);
  await pool.query(`insert into cases (id, tenant_id, consumer_id, assigned_agent_id) values ($1,$2,$3,$4)`, [CASE, T, rows[0].id, AGENT]);
  await pool.query(`select app.wallet_top_up($1, 1000, 'race-topup')`, [T]);
});
afterAll(() => pool.end());

describe("wallet under concurrency", () => {
  it("20 simultaneous $2.50 reservations against $10.00 → exactly 4 succeed, never negative", async () => {
    const letters = await Promise.all(Array.from({ length: 20 }, (_, i) => letter(i)));
    const results = await Promise.allSettled(letters.map((id, i) =>
      pool.query(`select app.mail_reserve($1,$2,'first_class',250,'mock',$3) id`, [T, id, `race-${i}`])));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const insufficient = results.filter((r) => r.status === "rejected" && /insufficient_credits/.test(String(r.reason))).length;
    expect(ok).toBe(4);
    expect(insufficient).toBe(16);
    expect(await wallet()).toEqual({ a: 0, r: 1000 });
  });

  it("10 concurrent retries with one idempotency key create one order and one debit", async () => {
    await pool.query(`select app.wallet_top_up($1, 250, 'race-topup-2')`, [T]);
    const id = await letter(99);
    const results = await Promise.allSettled(Array.from({ length: 10 }, () =>
      pool.query(`select app.mail_reserve($1,$2,'first_class',250,'mock','same-key') id`, [T, id])));
    const ids = new Set(results.filter((r): r is PromiseFulfilledResult<pg.QueryResult> => r.status === "fulfilled").map((r) => r.value.rows[0].id));
    const { rows } = await pool.query(`select count(*)::int n from mail_orders where tenant_id=$1 and idempotency_key='same-key'`, [T]);
    expect(rows[0].n).toBe(1);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    expect(ids.size).toBe(1);
    expect(await wallet()).toEqual({ a: 0, r: 1250 });
  });

  it("10 concurrent duplicate acceptance webhooks settle once", async () => {
    const { rows: [order] } = await pool.query(`select id from mail_orders where tenant_id=$1 and status='reserved' limit 1`, [T]);
    const results = await Promise.all(Array.from({ length: 10 }, () =>
      pool.query(`select app.mail_finalize($1, true, 'prov') done`, [order.id])));
    expect(results.filter((r) => r.rows[0].done).length).toBe(1);
    const { rows } = await pool.query(`select count(*)::int n from wallet_ledger where mail_order_id=$1 and entry='settle'`, [order.id]);
    expect(rows[0].n).toBe(1);
  });

  it("ledger reconciles exactly after the race", async () => {
    const { rows } = await pool.query(`select * from app.wallet_reconcile() where tenant_id=$1`, [T]);
    expect(rows).toEqual([]);
  });
});
