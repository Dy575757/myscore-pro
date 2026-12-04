"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/server/auth/session";
import { ProtocolUnavailable } from "@/server/ai/protocol";
import { ruleMessage } from "@/server/db";
import {
  INTAKE_ANSWERS, RESULTS, SEND_METHODS, WorkflowError, approveLetter, approveStrategy, editLetter, generateLetters, generateStrategy,
  moveToTracker, recordReceipt, recordResult, recordSubmission, runAudit, saveIntake,
} from "@/server/workflow/case";

/**
 * Every action re-checks the signed-in user (two-step sign-in, staff role) on the server, and the
 * database re-checks case access and approval rules. Nothing here trusts the browser.
 */
async function act(caseId: string, tab: string, fn: (u: Awaited<ReturnType<typeof requireStaff>>) => Promise<void>, ok: string): Promise<never> {
  const user = await requireStaff();
  let error: string | null = null;
  try {
    await fn(user);
  } catch (e) {
    error = e instanceof WorkflowError || e instanceof ProtocolUnavailable ? e.message : ruleMessage(e);
    if (!(e instanceof WorkflowError || e instanceof ProtocolUnavailable)) console.error("[action]", tab, e instanceof Error ? e.message : e);
  }
  const base = `/agent/cases/${encodeURIComponent(caseId)}?tab=${tab}`;
  redirect(error ? `${base}&error=${encodeURIComponent(error)}` : `${base}&ok=${encodeURIComponent(ok)}`);
}

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const pick = <T extends readonly string[]>(v: string, allowed: T): T[number] => {
  if (!(allowed as readonly string[]).includes(v)) throw new WorkflowError("Invalid choice.");
  return v as T[number];
};

export async function runAuditAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "audit", (u) => runAudit(u, id), "Audit generated (mock AI). Review the findings, then complete intake.");
}

export async function saveIntakeAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, f.get("advance") === "1" ? "strategy" : "intake", (u) => {
    const answers = f.getAll("accountId").map(String).map((accountId) => ({
      accountId, answer: pick(s(f, `answer:${accountId}`), INTAKE_ANSWERS), explanation: s(f, `explain:${accountId}`).trim() || null,
    }));
    return saveIntake(u, id, {
      answers, identityConfirmed: f.get("identity") === "on", authorizationConfirmed: f.get("authorization") === "on",
      consumerWillReview: f.get("review") === "on", advance: f.get("advance") === "1",
    });
  }, f.get("advance") === "1" ? "Intake confirmed. The case moved to strategy." : "Intake saved.");
}

export async function generateStrategyAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "strategy", (u) => generateStrategy(u, id), "Strategy proposed (mock AI). Review it before approving.");
}

export async function approveStrategyAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "strategy", (u) => approveStrategy(u, id, s(f, "strategyId"), s(f, "contentHash")), "Strategy approved. You can now generate letters.");
}

export async function generateLettersAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "letters", (u) => generateLetters(u, id), "Letters drafted (mock AI) and checked by QC.");
}

export async function editLetterAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "letters", (u) => editLetter(u, id, s(f, "letterId"), s(f, "body")), "Letter saved. QC ran again; any earlier approval was withdrawn.");
}

export async function approveLetterAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "letters", (u) => approveLetter(u, id, s(f, "letterId"), s(f, "contentHash")), "Letter approved, including the laws it cites.");
}

export async function moveToTrackerAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "tracker", (u) => moveToTracker(u, id), "Case moved to the tracker.");
}

export async function recordSubmissionAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "tracker", (u) => recordSubmission(u, id, s(f, "letterId"), {
    method: pick(s(f, "method"), SEND_METHODS), sentAt: s(f, "sentAt"), trackingRef: s(f, "trackingRef").trim() || null,
  }), "Submission recorded.");
}

export async function recordReceiptAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "tracker", (u) => recordReceipt(u, id, s(f, "letterId"), s(f, "receivedAt")), "Receipt recorded; deadline calculated.");
}

export async function recordResultAction(f: FormData) {
  const id = s(f, "caseId");
  await act(id, "tracker", (u) => recordResult(u, id, s(f, "itemId"), {
    result: pick(s(f, "result"), RESULTS), resultDate: s(f, "resultDate"), evidenceRef: s(f, "evidenceRef"),
    source: pick(s(f, "source"), ["bureau_reported", "report_confirmed"] as const),
  }), "Result recorded.");
}
