/** Five-stage agent workflow (blueprint §09). Transitions that skip a human gate are impossible. */
export type Stage = "activation" | "intake" | "strategy" | "letters" | "tracker" | "closed";

export type CaseFacts = {
  hasReportImportConsent: boolean;
  hasReport: boolean;
  strategyApprovedByHuman: boolean;
  allLettersFinalApproved: boolean;
};

const NEXT: Record<Stage, Stage[]> = {
  activation: ["intake", "closed"],
  intake: ["strategy", "closed"],
  strategy: ["letters", "intake", "closed"],
  letters: ["tracker", "strategy", "closed"],
  tracker: ["strategy", "closed"],   // a bureau response may justify a NEW human-approved strategy, never an automatic repeat
  closed: [],
};

export function canTransition(from: Stage, to: Stage, f: CaseFacts): { ok: true } | { ok: false; reason: string } {
  if (!NEXT[from].includes(to)) return { ok: false, reason: `transition ${from} → ${to} not allowed` };
  if (to === "strategy" && !(f.hasReportImportConsent && f.hasReport))
    return { ok: false, reason: "strategy needs an authorized report on file" };
  if (to === "letters" && !f.strategyApprovedByHuman)
    return { ok: false, reason: "agent must approve the strategy before letters are generated" };
  if (to === "tracker" && !f.allLettersFinalApproved)
    return { ok: false, reason: "every letter needs final human approval before tracking" };
  return { ok: true };
}
