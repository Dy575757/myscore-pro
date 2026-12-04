/** Packet readiness and file naming (Master AI Protocol V2.3 §06 "PDF output", §07 checklist). */

export const READINESS = {
  incomplete: "INCOMPLETE - DO NOT SUBMIT",
  pendingReview: "PENDING CLIENT REVIEW",
  ready: "READY FOR SUBMISSION",
} as const;
export type Readiness = (typeof READINESS)[keyof typeof READINESS];

export type ChecklistKey =
  | "name" | "dob" | "mailing_address" | "ssn_insertion" | "government_id" | "ssn_proof" | "proof_of_residence"
  | "highlighted_report_pages" | "supporting_evidence" | "recipient_requirements" | "citations_verified"
  | "account_identifiers" | "consumer_authorization" | "consumer_review" | "signature";

export type ChecklistState = "confirmed" | "missing" | "not_applicable";

const CLIENT_SIDE: ChecklistKey[] = ["consumer_review", "signature"];

/**
 * Labels are applied "only as justified": anything missing (other than the consumer's own review and
 * signature) or any blocking QC finding → INCOMPLETE. Completing the checklist is not a submission.
 */
export function packetReadiness(checklist: Partial<Record<ChecklistKey, ChecklistState>>, qcPassed: boolean): Readiness {
  const required: ChecklistKey[] = [
    "name", "dob", "mailing_address", "ssn_insertion", "government_id", "ssn_proof", "proof_of_residence",
    "highlighted_report_pages", "supporting_evidence", "recipient_requirements", "citations_verified",
    "account_identifiers", "consumer_authorization", "consumer_review", "signature",
  ];
  if (!qcPassed) return READINESS.incomplete;
  const missing = required.filter((k) => (checklist[k] ?? "missing") === "missing");
  if (missing.some((k) => !CLIENT_SIDE.includes(k))) return READINESS.incomplete;
  if (missing.length > 0) return READINESS.pendingReview;
  return READINESS.ready;
}

export type PacketPart = "Phase1" | "Phase2" | "Agent_Guide";

/** [ClientID]_R[Round]_Phase1.pdf etc. Client IDs are sanitized so they can't inject path segments. */
export function packetFileName(clientId: string, round: number, part: PacketPart): string {
  if (!Number.isInteger(round) || round < 1) throw new Error("round must be a positive integer");
  const safe = clientId.replace(/[^A-Za-z0-9-]/g, "");
  if (!safe) throw new Error("client id is empty after sanitizing");
  return `${safe}_R${round}_${part}.pdf`;
}
