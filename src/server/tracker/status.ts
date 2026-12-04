/**
 * Dispute tracker (Master AI Protocol V2.3 §08). One row per bureau/account or personal-information
 * issue; history is appended, never overwritten. Planned actions are never recorded as actual ones.
 */
export const TRACKER_STATUSES = [
  "prepared", "pending_client_review", "ready", "submitted", "investigation_pending", "deleted", "corrected",
  "verified_unresolved", "partially_resolved", "no_response", "reinserted", "escalated", "resolved",
] as const;
export type TrackerStatus = (typeof TRACKER_STATUSES)[number];

export const TRACKER_METHODS = [
  "not_submitted", "certified_mail", "standard_mail", "direct_online", "cfpb_escalation", "collector_correspondence",
] as const;
export type TrackerMethod = (typeof TRACKER_METHODS)[number];

export type TrackerItem = {
  status: TrackerStatus;
  method: TrackerMethod;
  actualSentAt?: string | null;      // confirmed, not planned
  submissionConfirmedBy?: string | null;
  actualReceivedAt?: string | null;  // delivery/receipt, distinct from sent
  deadlineAt?: string | null;
  resultDate?: string | null;
  resultEvidenceId?: string | null;  // bureau response or updated report
  outcomeSource?: "bureau_reported" | "report_confirmed" | null;
  everDeleted?: boolean;
};

const AFTER_SUBMISSION: TrackerStatus[] = [
  "investigation_pending", "deleted", "corrected", "verified_unresolved", "partially_resolved", "no_response", "reinserted", "escalated", "resolved",
];

/** Validates moving an item to `to` with the facts in `next`. Returns the reason when refused. */
export function checkStatusChange(prev: TrackerItem, to: TrackerStatus, next: TrackerItem, now: Date = new Date()):
  { ok: true } | { ok: false; reason: string } {
  const submitted = Boolean(next.actualSentAt && next.submissionConfirmedBy && next.method !== "not_submitted");
  if (to === "submitted" && !submitted)
    return { ok: false, reason: "Submission needs an actual sent date, a method and explicit confirmation. A planned date or chosen method is not a submission." };
  if (AFTER_SUBMISSION.includes(to) && !submitted)
    return { ok: false, reason: `"${to}" requires a confirmed submission first.` };
  if (["deleted", "corrected", "verified_unresolved", "partially_resolved"].includes(to) && !(next.resultDate && next.resultEvidenceId && next.outcomeSource))
    return { ok: false, reason: "Outcomes are recorded only from actual results or updated reporting, with date, evidence and source." };
  if (to === "no_response") {
    if (!next.actualReceivedAt) return { ok: false, reason: "No-response needs a confirmed receipt date." };
    if (!next.deadlineAt || new Date(next.deadlineAt) >= now) return { ok: false, reason: "No-response only after the applicable deadline has passed." };
  }
  if (to === "reinserted" && !(prev.everDeleted || prev.status === "deleted"))
    return { ok: false, reason: "Only a previously deleted item can be reinserted." };
  return { ok: true };
}
