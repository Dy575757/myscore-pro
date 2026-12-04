import "server-only";
import type { StrategyOutput } from "@/server/ai/output";
import type { CurrentUser } from "@/server/auth/session";
import { withUser } from "@/server/db";
import type { QcFinding } from "@/server/qc";
import { type CaseRow, loadCaseAsUser } from "./case";

/** Everything the case page shows, read as the signed-in user (row-level security applies). */
export type CaseView = Awaited<ReturnType<typeof loadCaseView>>;

export async function listCases(user: CurrentUser) {
  return withUser(user.id, async (c) => (await c.query<{
    id: string; stage: string; round: number; consumer_name: string; agent: string | null; tenant: string; created_at: string;
  }>(
    `select c.id, c.stage::text, c.round, k.first_name || ' ' || k.last_name as consumer_name, t.name as tenant,
            (select display_name from user_profiles p where p.user_id = c.assigned_agent_id) as agent, c.created_at::text
       from cases c join consumers k on k.id = c.consumer_id join tenants t on t.id = c.tenant_id
      where app.is_company_staff(c.tenant_id)
      order by c.created_at`)).rows);
}

export async function loadCaseView(user: CurrentUser, caseId: string) {
  return withUser(user.id, async (c) => {
    const kase: CaseRow = await loadCaseAsUser(c, caseId);
    const q = <T extends Record<string, unknown>>(sql: string, args: unknown[] = [kase.id]) => c.query<T>(sql, args).then((r) => r.rows);
    // Sequential: one pg client runs one query at a time.
    const seq = async <T extends unknown[]>(...fns: { [K in keyof T]: () => Promise<T[K]> }): Promise<T> => {
      const out: unknown[] = [];
      for (const f of fns) out.push(await f());
      return out as T;
    };
    const [accounts, findings, answers, intake, strategies, letters, items, scores, report] = await seq(
      () => q<{ id: string; bureau: string; creditor: string; account_ref_masked: string; account_type: string; status: string; balance_cents: string | null;
          first_delinquency: string | null; remarks: string | null }>(
        `select id, bureau, creditor, account_ref_masked, account_type, status, balance_cents, to_char(first_delinquency,'YYYY-MM-DD') first_delinquency, remarks
           from report_accounts where consumer_id = $1 order by bureau, creditor`, [kase.consumer_id]),
      () => q<{ report_account_id: string; issue: string; basis: string; priority: string; missing_evidence: string[]; generated_by: string }>(
        "select report_account_id, issue, basis::text, priority, missing_evidence, generated_by from audit_findings where case_id = $1"),
      () => q<{ report_account_id: string; answer: string; explanation: string | null }>(
        "select report_account_id, answer::text, explanation from intake_answers where case_id = $1"),
      () => q<{ identity_confirmed: boolean; authorization_confirmed: boolean; consumer_will_review: boolean }>(
        "select identity_confirmed, authorization_confirmed, consumer_will_review from case_intake where case_id = $1"),
      () => q<{ id: string; round: number; status: string; output: StrategyOutput; content_hash: string; generated_by: string; protocol_version: string; created_at: string;
          approved_by: string | null; approved_at: string | null }>(
        `select s.id, s.round, s.status, s.output, s.content_hash, s.generated_by, s.protocol_version, s.created_at::text,
                (select p.display_name from approvals a join user_profiles p on p.user_id = a.approved_by where a.strategy_id = s.id limit 1) approved_by,
                (select a.approved_at::text from approvals a where a.strategy_id = s.id limit 1) approved_at
           from strategies s where s.case_id = $1 and s.status <> 'superseded' order by s.round desc, s.created_at desc`),
      () => q<{ id: string; recipient: string; recipient_id: string; body: string; body_hash: string; status: string; round: number; qc_findings: QcFinding[];
          generated_by: string | null; approved_by: string | null; approved_at: string | null }>(
        `select l.id, l.recipient, l.recipient_id, l.body, l.body_hash, l.status::text, l.round, l.qc_findings, l.generated_by,
                (select p.display_name from approvals a join user_profiles p on p.user_id = a.approved_by
                  where a.letter_id = l.id and a.invalidated_at is null order by a.approved_at desc limit 1) approved_by,
                (select a.approved_at::text from approvals a where a.letter_id = l.id and a.invalidated_at is null order by a.approved_at desc limit 1) approved_at
           from letters l where l.case_id = $1 and l.status <> 'void' order by l.round desc, l.recipient`),
      () => q<{ id: string; letter_id: string | null; round: number; recipient: string; creditor: string | null; account_ref_masked: string | null; item_type: string;
          basis: string; strategy: string; citation_ids: string[]; status: string; method: string; actual_sent_at: string | null; actual_received_at: string | null;
          deadline_at: string | null; deadline_basis: string | null; result_date: string | null; next_action: string | null; disputed_fact: string }>(
        `select id, letter_id, round, recipient, creditor, account_ref_masked, item_type, basis::text, strategy::text, citation_ids, status::text, method::text,
                actual_sent_at::text, actual_received_at::text, deadline_at::text, deadline_basis, result_date::text, next_action, disputed_fact
           from dispute_items where case_id = $1 order by round desc, recipient, creditor`),
      () => q<{ bureau: string; score: number; score_model: string; source: string; as_of: string }>(
        "select bureau, score, score_model, source, as_of::text from score_snapshots where consumer_id = $1 order by bureau", [kase.consumer_id]),
      () => q<{ pulled_at: string; source: string }>("select pulled_at::text, source from reports where consumer_id = $1 order by pulled_at desc limit 1", [kase.consumer_id]),
    );
    const labels = new Map((await c.query<{ id: string; label: string; summary: string }>("select id, label, summary from legal_citations")).rows.map((r) => [r.id, r]));
    return { kase, accounts, findings, answers, intake: intake[0] ?? null, strategies, letters, items, scores, report: report[0] ?? null, labels };
  });
}

export async function loadAuditLog(user: CurrentUser) {
  return withUser(user.id, async (c) => (await c.query<{ at: string; actor: string | null; action: string; subject: string | null; meta: Record<string, unknown> }>(
    `select e.at::text, p.display_name as actor, e.action, e.subject, e.meta
       from audit_events e left join user_profiles p on p.user_id = e.actor_id
      order by e.id desc limit 200`)).rows);
}

export async function loadPortal(user: CurrentUser) {
  return withUser(user.id, async (c) => {
    const items = (await c.query<{ id: string; round: number; recipient: string; creditor: string | null; account_ref_masked: string | null; item_type: string;
      status: string; method: string; actual_sent_at: string | null; actual_received_at: string | null; result_date: string | null }>(
      "select id, round, recipient, creditor, account_ref_masked, item_type, status::text, method::text, actual_sent_at::text, actual_received_at::text, result_date::text from my_dispute_items order by round desc, recipient")).rows;
    const scores = (await c.query<{ bureau: string; score: number; score_model: string; source: string; as_of: string }>(
      "select s.bureau, s.score, s.score_model, s.source, s.as_of::text from score_snapshots s join consumers k on k.id = s.consumer_id where k.user_id = auth.uid() order by s.bureau")).rows;
    const kase = (await c.query<{ stage: string; round: number }>(
      "select c.stage::text, c.round from cases c join consumers k on k.id = c.consumer_id where k.user_id = auth.uid() limit 1")).rows[0] ?? null;
    return { items, scores, kase };
  });
}

/** Dashboard figures, all read as the signed-in user (an agent sees only their own cases' numbers). */
export async function loadDashboard(user: CurrentUser) {
  return withUser(user.id, async (c) => {
    const cases = (await c.query<{ stage: string; n: string }>(
      "select stage::text, count(*) n from cases where app.is_company_staff(tenant_id) group by stage")).rows;
    const items = (await c.query<{ status: string; n: string }>(
      "select status::text, count(*) n from dispute_items group by status")).rows;
    const sent = (await c.query<{ day: string; n: string }>(
      `select d::date::text as day, count(i.id) n
         from generate_series(current_date - 29, current_date, interval '1 day') d
         left join dispute_items i on i.actual_sent_at = d::date
        group by d order by d`)).rows;
    const scores = (await c.query<{ bureau: string; avg: string; n: string; latest: string }>(
      "select bureau, round(avg(score)) avg, count(*) n, max(as_of)::text latest from score_snapshots group by bureau order by bureau")).rows;
    const letters = (await c.query<{ status: string; n: string }>(
      "select status::text, count(*) n from letters where status <> 'void' group by status")).rows;
    const toMap = (rows: { n: string }[], key: string) => new Map(rows.map((r) => [(r as Record<string, string>)[key]!, Number(r.n)]));
    return {
      cases: toMap(cases, "stage"), items: toMap(items, "status"), letters: toMap(letters, "status"),
      sent: sent.map((s) => ({ day: s.day, n: Number(s.n) })),
      scores: scores.map((s) => ({ bureau: s.bureau, avg: Number(s.avg), n: Number(s.n), latest: s.latest })),
    };
  });
}
