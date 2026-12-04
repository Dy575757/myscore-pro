import "server-only";
import { createHash } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { fileProtocolSource } from "@/server/ai/file-source";
import { validateStrategyOutput, type StrategyOutput } from "@/server/ai/output";
import { allowedCitationsByItem, buildStageRequest, type Stage } from "@/server/ai/prompt";
import { loadProtocol } from "@/server/ai/protocol";
import { audit } from "@/server/audit";
import type { CurrentUser } from "@/server/auth/session";
import { type Tx, withService, withUser } from "@/server/db";
import type { AccountType } from "@/server/legal/library";
import { applicableCitations } from "@/server/legal/selection";
import { getProviders } from "@/server/providers/registry";
import { runQc, type Claim, type QcContext, type QcFinding } from "@/server/qc";
import { computeDeadline } from "@/server/tracker/deadlines";
import { readEnv } from "@/lib/env";

/**
 * The five V2.3 stages as server operations. Pattern for every operation:
 *   1. read the case AS THE USER (withUser), so row-level security proves they may work it;
 *   2. call the AI provider (mock until approved) and validate its output with code;
 *   3. store AI output with the service role, then record human decisions AS THE USER, so the
 *      database approval/stage triggers see the real person; audit events commit with the change.
 */

export class WorkflowError extends Error {}

export type CaseRow = { id: string; tenant_id: string; consumer_id: string; stage: string; round: number; assigned_agent_id: string | null; consumer_name: string };

export async function loadCaseAsUser(c: Tx, caseId: string): Promise<CaseRow> {
  if (!/^[0-9a-f-]{36}$/i.test(caseId)) throw new WorkflowError("Case not found.");
  const r = await c.query<CaseRow>(
    `select c.id, c.tenant_id, c.consumer_id, c.stage::text, c.round, c.assigned_agent_id,
            k.first_name || ' ' || k.last_name as consumer_name
       from cases c join consumers k on k.id = c.consumer_id
      where c.id = $1 and app.can_work_case(c.id)`, [caseId]);
  if (!r.rows[0]) throw new WorkflowError("Case not found, or it is not assigned to you.");
  return r.rows[0];
}

// ───────────────────────── AI call ─────────────────────────

async function callAi(kase: CaseRow, stage: Stage, req: Omit<Parameters<typeof buildStageRequest>[1], "stage">) {
  const protocol = await loadProtocol(fileProtocolSource({ dir: path.join(process.cwd(), "protocols"), allowInactive: readEnv().APP_MODE !== "production" }));
  const { system, prompt } = buildStageRequest(protocol, { ...req, stage });
  const ai = getProviders().ai;
  const out = await ai.complete({ system, prompt, maxTokens: 8000 });
  await withService((c) => c.query(
    "insert into ai_usage (tenant_id, case_id, model, input_tokens, output_tokens, cost_micros) values ($1,$2,$3,$4,$5,0)",
    [kase.tenant_id, kase.id, out.model, out.inputTokens, out.outputTokens]));
  return { text: out.text, model: out.model, protocolVersion: protocol.version };
}

type AccountRow = {
  id: string; bureau: string; creditor: string; account_ref_masked: string; account_type: string; ownership: string;
  status: string; balance_cents: string | null; first_delinquency: string | null; last_reported: string | null; remarks: string | null;
};

async function accountsFor(c: Tx, consumerId: string): Promise<AccountRow[]> {
  return (await c.query<AccountRow>(
    `select id, bureau, creditor, account_ref_masked, account_type, ownership, status, balance_cents,
            to_char(first_delinquency, 'YYYY-MM-DD') first_delinquency, to_char(last_reported, 'YYYY-MM-DD') last_reported, remarks
       from report_accounts where consumer_id = $1 order by bureau, creditor`, [consumerId])).rows;
}

const caseItem = (a: AccountRow) => ({
  itemId: a.id, accountType: a.account_type, bureau: a.bureau, creditor: a.creditor, ref: a.account_ref_masked,
  status: a.status, balanceCents: a.balance_cents == null ? null : Number(a.balance_cents), firstDelinquency: a.first_delinquency, remarks: a.remarks,
});

const today = () => new Date().toISOString().slice(0, 10);

// ───────────────────────── Stage 1: report audit ─────────────────────────

const AuditOutput = z.object({
  findings: z.array(z.object({
    accountId: z.string(), issue: z.string().min(1), basis: z.enum(["confirmed", "suspected", "accurate_negative", "insufficient"]),
    priority: z.enum(["high", "moderate", "low"]), evidenceRefs: z.array(z.string()), missingEvidence: z.array(z.string()),
  })),
  gaps: z.array(z.string()).default([]),
});

export async function runAudit(user: CurrentUser, caseId: string): Promise<void> {
  const { kase, accounts } = await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    if (!["activation", "intake"].includes(kase.stage)) throw new WorkflowError("The audit runs before the strategy stage.");
    return { kase, accounts: await accountsFor(c, kase.consumer_id) };
  });
  if (accounts.length === 0) throw new WorkflowError("No authorized report accounts on file.");
  const ai = await callAi(kase, "audit", { round: kase.round, caseData: JSON.stringify({ asOf: today(), accounts: accounts.map(caseItem) }) });
  const parsed = AuditOutput.safeParse(JSON.parse(ai.text));
  if (!parsed.success) throw new WorkflowError("The AI audit output was rejected by validation.");
  const ids = new Set(accounts.map((a) => a.id));
  const findings = parsed.data.findings.filter((f) => ids.has(f.accountId));
  await withService(async (c) => {
    await c.query("delete from audit_findings where case_id = $1", [kase.id]);
    for (const f of findings)
      await c.query(
        `insert into audit_findings (tenant_id, case_id, report_account_id, issue, basis, priority, evidence_refs, missing_evidence, protocol_version, generated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [kase.tenant_id, kase.id, f.accountId, f.issue, f.basis, f.priority, f.evidenceRefs, f.missingEvidence, ai.protocolVersion, ai.model]);
  });
  await withUser(user.id, (c) => audit(c, { tenantId: kase.tenant_id, action: "case.audit_generated", subject: `case:${kase.id}`, meta: { findings: findings.length, model: ai.model } }));
}

// ───────────────────────── Stage 2: intake ─────────────────────────

export const INTAKE_ANSWERS = ["agrees", "disputes", "not_recognized", "paid", "unknown"] as const;

export async function saveIntake(user: CurrentUser, caseId: string, input: {
  answers: { accountId: string; answer: (typeof INTAKE_ANSWERS)[number]; explanation: string | null }[];
  identityConfirmed: boolean; authorizationConfirmed: boolean; consumerWillReview: boolean; advance: boolean;
}): Promise<void> {
  await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    if (kase.stage !== "intake" && kase.stage !== "activation") throw new WorkflowError("Intake is closed for this round.");
    for (const a of input.answers) {
      await c.query(
        `insert into intake_answers (tenant_id, case_id, report_account_id, answer, explanation, updated_by)
         values ($1,$2,$3,$4,$5,auth.uid())
         on conflict (case_id, report_account_id) do update set answer = excluded.answer, explanation = excluded.explanation,
           updated_by = auth.uid(), updated_at = now()`,
        [kase.tenant_id, kase.id, a.accountId, a.answer, a.explanation?.slice(0, 1000) || null]);
    }
    await c.query(
      `insert into case_intake (case_id, tenant_id, identity_confirmed, authorization_confirmed, consumer_will_review, confirmed_by, confirmed_at)
       values ($1,$2,$3,$4,$5,auth.uid(),now())
       on conflict (case_id) do update set identity_confirmed = excluded.identity_confirmed, authorization_confirmed = excluded.authorization_confirmed,
         consumer_will_review = excluded.consumer_will_review, confirmed_by = auth.uid(), confirmed_at = now()`,
      [kase.id, kase.tenant_id, input.identityConfirmed, input.authorizationConfirmed, input.consumerWillReview]);
    await audit(c, { tenantId: kase.tenant_id, action: "case.intake_saved", subject: `case:${kase.id}`, meta: { answers: input.answers.length } });
    if (input.advance) {
      if (kase.stage === "activation") await c.query("update cases set stage = 'intake' where id = $1", [kase.id]);
      await c.query("update cases set stage = 'strategy' where id = $1", [kase.id]);
      await audit(c, { tenantId: kase.tenant_id, action: "case.stage_changed", subject: `case:${kase.id}`, meta: { to: "strategy" } });
    }
  });
}

// ───────────────────────── Stage 3: strategy ─────────────────────────

function strategyItems(accounts: AccountRow[], answers: Map<string, { answer: string; explanation: string | null }>,
                       findings: Map<string, { basis: string; issue: string; priority: string }>, round: number) {
  return accounts
    .filter((a) => answers.has(a.id) && answers.get(a.id)!.answer !== "agrees")
    .map((a) => ({
      data: { ...caseItem(a), answer: answers.get(a.id)!.answer, explanation: answers.get(a.id)!.explanation, finding: findings.get(a.id) ?? null },
      facts: { itemId: a.id, facts: { accountType: a.account_type as AccountType, recipientType: "cra" as const, round } },
    }));
}

export const hashJson = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

export async function generateStrategy(user: CurrentUser, caseId: string): Promise<void> {
  const ctx = await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    if (kase.stage !== "strategy") throw new WorkflowError("Finish intake before generating a strategy.");
    const accounts = await accountsFor(c, kase.consumer_id);
    const answers = new Map((await c.query<{ report_account_id: string; answer: string; explanation: string | null }>(
      "select report_account_id, answer::text, explanation from intake_answers where case_id = $1", [kase.id])).rows.map((r) => [r.report_account_id, r]));
    const findings = new Map((await c.query<{ report_account_id: string; basis: string; issue: string; priority: string }>(
      "select report_account_id, basis::text, issue, priority from audit_findings where case_id = $1", [kase.id])).rows.map((r) => [r.report_account_id, r]));
    return { kase, items: strategyItems(accounts, answers, findings, kase.round) };
  });
  if (ctx.items.length === 0) throw new WorkflowError("No disputable items: every account was confirmed accurate at intake.");
  const req = { round: ctx.kase.round, caseData: JSON.stringify({ round: ctx.kase.round, items: ctx.items.map((i) => i.data) }), items: ctx.items.map((i) => i.facts) };
  const ai = await callAi(ctx.kase, "strategy", req);
  const v = validateStrategyOutput(ai.text, allowedCitationsByItem(req.items));
  if (!v.ok) throw new WorkflowError(`The AI strategy was rejected by validation: ${v.problems.map((p) => p.code).join(", ")}`);
  await withService(async (c) => {
    await c.query("update strategies set status = 'superseded' where case_id = $1 and round = $2 and status = 'proposed'", [ctx.kase.id, ctx.kase.round]);
    await c.query(
      `insert into strategies (tenant_id, case_id, round, option, output, content_hash, protocol_version, generated_by)
       values ($1,$2,$3,'A',$4,$5,$6,$7)`,
      [ctx.kase.tenant_id, ctx.kase.id, ctx.kase.round, JSON.stringify(v.value), hashJson(v.value), ai.protocolVersion, ai.model]);
  });
  await withUser(user.id, (c) => audit(c, { tenantId: ctx.kase.tenant_id, action: "case.strategy_generated", subject: `case:${ctx.kase.id}`, meta: { items: v.value.items.length, model: ai.model } }));
}

export async function approveStrategy(user: CurrentUser, caseId: string, strategyId: string, contentHash: string): Promise<void> {
  await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    await c.query(
      "insert into approvals (tenant_id, kind, case_id, strategy_id, content_hash, approved_by) values ($1,'strategy',$2,$3,$4,auth.uid())",
      [kase.tenant_id, kase.id, strategyId, contentHash]);
    await c.query("update cases set stage = 'letters' where id = $1", [kase.id]);
    await audit(c, { tenantId: kase.tenant_id, action: "case.strategy_approved", subject: `strategy:${strategyId}`, meta: { round: kase.round } });
  });
}

// ───────────────────────── Stage 4: letters ─────────────────────────

const LettersOutput = z.object({
  letters: z.array(z.object({ recipientId: z.string(), itemIds: z.array(z.string()).min(1), body: z.string().min(1) })),
});

type Recipient = { id: string; name: string; type: "cra" | "furnisher" | "debt_collector" | "secondary_bureau"; address: string };

async function qcContext(c: Tx, kase: CaseRow): Promise<QcContext> {
  const recipients = (await c.query<Recipient>("select id, name, type::text as type, address from recipient_directory")).rows;
  const legalLibrary = (await c.query<{ id: string; label: string; applies_to: string; verified_at: string | null; requires_identity_theft: boolean }>(
    "select id, label, applies_to::text[] as applies_to, to_char(verified_at, 'YYYY-MM-DD') verified_at, requires_identity_theft from legal_citations")).rows
    .map((l) => ({ id: l.id, label: l.label, appliesTo: l.applies_to as unknown as Recipient["type"][], verifiedAt: l.verified_at, requiresIdentityTheft: l.requires_identity_theft }));
  const accounts = await c.query<{ id: string }>("select id from report_accounts where consumer_id = $1", [kase.consumer_id]);
  const statements = await c.query<{ report_account_id: string }>(
    "select report_account_id from intake_answers where case_id = $1 and explanation is not null", [kase.id]);
  const intake = await c.query<{ ok: boolean }>(
    "select authorization_confirmed and identity_confirmed as ok from case_intake where case_id = $1", [kase.id]);
  const prior = await c.query<{ fingerprint: string; evidence_refs: string[] }>(
    "select fingerprint, evidence_refs from dispute_items where case_id = $1 and round < $2", [kase.id, kase.round]);
  return {
    recipients, legalLibrary,
    evidence: [
      ...accounts.rows.map((a) => ({ id: `report:${a.id}`, kind: "report_line" as const })),
      ...statements.rows.map((s) => ({ id: `intake:${s.report_account_id}`, kind: "consumer_statement" as const })),
    ],
    consumerAuthorizationOnFile: intake.rows[0]?.ok === true,
    priorClaims: prior.rows.map((p) => ({ fingerprint: p.fingerprint, evidenceIds: p.evidence_refs })),
  };
}

type ItemRow = { id: string; item_type: string; disputed_fact: string; basis: string; strategy: string; citation_ids: string[]; evidence_refs: string[]; fingerprint: string; round: number };

function claimsFor(items: ItemRow[]): Claim[] {
  return items.map((i) => ({
    text: i.disputed_fact, basis: i.basis as Claim["basis"], evidenceIds: i.evidence_refs, citationIds: i.citation_ids, fingerprint: i.fingerprint,
    informationRequest: i.strategy === "information_request",
    allowedCitationIds: applicableCitations({ accountType: i.item_type as AccountType, recipientType: "cra", round: i.round }).citations.map((x) => x.id),
  }));
}

/** Runs QC on a stored letter and records the result. QC status is never set by a browser session. */
export async function qcLetter(c: Tx, kase: CaseRow, letterId: string): Promise<{ pass: boolean; findings: QcFinding[] }> {
  const l = (await c.query<{ recipient_id: string; body: string; status: string }>(
    "select recipient_id, body, status::text from letters where id = $1 and case_id = $2", [letterId, kase.id])).rows[0];
  if (!l) throw new WorkflowError("Letter not found.");
  const ctx = await qcContext(c, kase);
  const items = (await c.query<ItemRow>(
    "select id, item_type, disputed_fact, basis::text, strategy::text, citation_ids, evidence_refs, fingerprint, round from dispute_items where letter_id = $1", [letterId])).rows;
  const address = ctx.recipients.find((r) => r.id === l.recipient_id)?.address ?? "";
  const qc = runQc({ recipientId: l.recipient_id, recipientAddress: address, body: l.body, claims: claimsFor(items) }, ctx);
  if (l.status === "draft" || l.status === "qc_failed" || l.status === "qc_passed")
    await c.query("update letters set status = $2, qc_findings = $3 where id = $1", [letterId, qc.pass ? "qc_passed" : "qc_failed", JSON.stringify(qc.findings)]);
  return qc;
}

export async function generateLetters(user: CurrentUser, caseId: string): Promise<void> {
  const ctx = await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    if (kase.stage !== "letters") throw new WorkflowError("Approve a strategy before generating letters.");
    const existing = await c.query("select 1 from letters where case_id = $1 and round = $2 and status <> 'void'", [kase.id, kase.round]);
    if (existing.rowCount) throw new WorkflowError("Letters already exist for this round. Edit them instead.");
    const s = (await c.query<{ id: string; output: StrategyOutput; protocol_version: string }>(
      "select id, output, protocol_version from strategies where case_id = $1 and round = $2 and status = 'approved'", [kase.id, kase.round])).rows[0];
    if (!s) throw new WorkflowError("No approved strategy for this round.");
    const accounts = new Map((await accountsFor(c, kase.consumer_id)).map((a) => [a.id, a]));
    return { kase, strategy: s, accounts };
  });
  const recipients = await withService(async (c) => (await c.query<Recipient>("select id, name, type::text as type, address from recipient_directory")).rows);
  const items = ctx.strategy.output.items.map((it) => ({ it, acct: ctx.accounts.get(it.itemId)! })).filter((x) => x.acct);
  const byBureau = new Map<string, typeof items>();
  for (const x of items) byBureau.set(x.acct.bureau, [...(byBureau.get(x.acct.bureau) ?? []), x]);

  const facts = items.map((x) => ({ itemId: x.it.itemId, facts: { accountType: x.acct.account_type as AccountType, recipientType: "cra" as const, round: ctx.kase.round } }));
  const caseData = {
    date: new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }),
    letters: [...byBureau].map(([bureau, xs]) => {
      const r = recipients.find((x) => x.id === bureau);
      if (!r) throw new WorkflowError(`No directory entry for ${bureau}.`);
      return { recipientId: r.id, recipientName: r.name, recipientAddress: r.address,
        items: xs.map((x) => ({ itemId: x.it.itemId, creditor: x.acct.creditor, ref: x.acct.account_ref_masked, accountType: x.acct.account_type,
          disputedFact: x.it.disputedFact, citations: x.it.citationIds.map((id) => ({ id, reason: x.it.citationReasons[id] ?? "" })) })) };
    }),
  };
  const ai = await callAi(ctx.kase, "letters", { round: ctx.kase.round, caseData: JSON.stringify(caseData), items: facts, approvedStrategy: JSON.stringify(ctx.strategy.output) });
  const parsed = LettersOutput.safeParse(JSON.parse(ai.text));
  if (!parsed.success) throw new WorkflowError("The AI letter output was rejected by validation.");
  for (const l of parsed.data.letters) {
    const expected = caseData.letters.find((x) => x.recipientId === l.recipientId);
    if (!expected || l.itemIds.some((id) => !expected.items.some((i) => i.itemId === id)))
      throw new WorkflowError("The AI letter output named a recipient or item that is not in the approved strategy.");
  }

  await withService(async (c) => {
    for (const l of parsed.data.letters) {
      const r = recipients.find((x) => x.id === l.recipientId)!;
      const letterId = (await c.query<{ id: string }>(
        `insert into letters (tenant_id, case_id, recipient, recipient_id, body, status, protocol_version, round, generated_by)
         values ($1,$2,$3,$4,$5,'draft',$6,$7,$8) returning id`,
        [ctx.kase.tenant_id, ctx.kase.id, r.name, r.id, l.body, ai.protocolVersion, ctx.kase.round, ai.model])).rows[0]!.id;
      for (const id of l.itemIds) {
        const { it, acct } = items.find((x) => x.it.itemId === id)!;
        await c.query(
          `insert into dispute_items (tenant_id, case_id, letter_id, round, phase, recipient, recipient_type, creditor, account_ref_masked,
             item_type, disputed_fact, basis, strategy, fingerprint, citation_ids, evidence_refs, protocol_version, next_action)
           values ($1,$2,$3,$4,$5,$6,'cra',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'Await final approval')`,
          [ctx.kase.tenant_id, ctx.kase.id, letterId, ctx.kase.round, acct.account_type === "personal_info" ? 1 : 2, r.name, acct.creditor,
           acct.account_ref_masked, acct.account_type, it.disputedFact, it.basis, it.strategy,
           `cra:${acct.bureau}|${acct.account_ref_masked}|${acct.creditor}|${it.strategy}`, it.citationIds, it.evidenceRefs, ai.protocolVersion]);
      }
      await qcLetter(c, ctx.kase, letterId);
    }
  });
  await withUser(user.id, (c) => audit(c, { tenantId: ctx.kase.tenant_id, action: "case.letters_generated", subject: `case:${ctx.kase.id}`, meta: { letters: parsed.data.letters.length, model: ai.model } }));
}

export async function editLetter(user: CurrentUser, caseId: string, letterId: string, body: string): Promise<void> {
  const kase = await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    if (kase.stage !== "letters") throw new WorkflowError("Letters can be edited only in the letters stage.");
    const r = await c.query("update letters set body = $3 where id = $1 and case_id = $2 and status in ('draft','qc_failed','qc_passed','approved')", [letterId, kase.id, body.replace(/\r\n/g, "\n")]);
    if (!r.rowCount) throw new WorkflowError("This letter can no longer be edited.");
    await audit(c, { tenantId: kase.tenant_id, action: "letter.edited", subject: `letter:${letterId}` });
    return kase;
  });
  await withService((c) => qcLetter(c, kase, letterId));  // edit sent it back to draft; QC runs again
}

export async function approveLetter(user: CurrentUser, caseId: string, letterId: string, contentHash: string): Promise<void> {
  const kase = await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    await c.query(
      "insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by) values ($1,'letter_final',$2,$3,$4,auth.uid())",
      [kase.tenant_id, kase.id, letterId, contentHash]);
    await audit(c, { tenantId: kase.tenant_id, action: "letter.final_approved", subject: `letter:${letterId}` });
    return kase;
  });
  await withService((c) => c.query(
    "update dispute_items set status = 'ready', next_action = 'Send the letter, then record the actual sent date' where letter_id = $1 and status = 'prepared'", [letterId]));
  void kase;
}

export async function moveToTracker(user: CurrentUser, caseId: string): Promise<void> {
  await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    await c.query("update cases set stage = 'tracker' where id = $1", [kase.id]);
    await audit(c, { tenantId: kase.tenant_id, action: "case.stage_changed", subject: `case:${kase.id}`, meta: { to: "tracker" } });
  });
}

// ───────────────────────── Stage 5: tracker ─────────────────────────

export const SEND_METHODS = ["certified_mail", "standard_mail", "direct_online"] as const;
export const RESULTS = ["deleted", "corrected", "verified_unresolved", "partially_resolved"] as const;

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export async function recordSubmission(user: CurrentUser, caseId: string, letterId: string, input: { method: (typeof SEND_METHODS)[number]; sentAt: string; trackingRef: string | null }): Promise<void> {
  if (!isDate(input.sentAt) || input.sentAt > today()) throw new WorkflowError("Enter the actual date the letter was sent (not a future date).");
  await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    const r = await c.query(
      `update dispute_items set status = 'submitted', method = $3, actual_sent_at = $4, submission_confirmed_by = auth.uid(), tracking_ref = $5,
              next_action = 'Record the date the bureau received it'
        where letter_id = $1 and case_id = $2 and status = 'ready'`,
      [letterId, kase.id, input.method, input.sentAt, input.trackingRef?.slice(0, 80) || null]);
    if (!r.rowCount) throw new WorkflowError("Nothing to submit: items must be READY (letter approved).");
    await audit(c, { tenantId: kase.tenant_id, action: "tracker.submitted", subject: `letter:${letterId}`, meta: { method: input.method, items: r.rowCount } });
  });
}

export async function recordReceipt(user: CurrentUser, caseId: string, letterId: string, receivedAt: string): Promise<void> {
  if (!isDate(receivedAt) || receivedAt > today()) throw new WorkflowError("Enter the actual receipt date (not a future date).");
  const d = computeDeadline("cra_reinvestigation", { receivedAt });
  await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    const r = await c.query(
      `update dispute_items set status = 'investigation_pending', actual_received_at = $3, deadline_at = $4, deadline_basis = $5,
              next_action = 'Watch for the bureau''s results'
        where letter_id = $1 and case_id = $2 and status = 'submitted' and actual_sent_at <= $3`,
      [letterId, kase.id, receivedAt, d.due, `${d.basis} ${d.verify}`]);
    if (!r.rowCount) throw new WorkflowError("Receipt must be on or after the sent date, for submitted items.");
    await audit(c, { tenantId: kase.tenant_id, action: "tracker.received", subject: `letter:${letterId}`, meta: { items: r.rowCount } });
  });
}

export async function recordResult(user: CurrentUser, caseId: string, itemId: string, input: { result: (typeof RESULTS)[number]; resultDate: string; evidenceRef: string; source: "bureau_reported" | "report_confirmed" }): Promise<void> {
  if (!isDate(input.resultDate) || input.resultDate > today()) throw new WorkflowError("Enter the actual result date.");
  if (!input.evidenceRef.trim()) throw new WorkflowError("Name the bureau response or updated report that shows this result.");
  await withUser(user.id, async (c) => {
    const kase = await loadCaseAsUser(c, caseId);
    const r = await c.query(
      `update dispute_items set status = $3, result_date = $4, result_evidence_ref = $5, outcome_source = $6,
              next_action = case when $3 in ('deleted','corrected') then 'Monitor for reinsertion' else 'Review for a new, evidence-based strategy' end
        where id = $1 and case_id = $2 and status in ('submitted','investigation_pending')`,
      [itemId, kase.id, input.result, input.resultDate, input.evidenceRef.slice(0, 120), input.source]);
    if (!r.rowCount) throw new WorkflowError("Results can be recorded only for submitted items.");
    await audit(c, { tenantId: kase.tenant_id, action: "tracker.result", subject: `item:${itemId}`, meta: { result: input.result, source: input.source } });
  });
}
