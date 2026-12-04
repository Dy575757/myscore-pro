import type { AiProvider } from "./types";

/**
 * MOCK AI for demo and tests. It is NOT a language model and does not read the protocol text: it
 * applies a few fixed rules to the structured case data so the whole pipeline (request building,
 * output validation, QC, human approval, storage) can be exercised end to end before an AI provider
 * is approved. Everything it produces is stored with generated_by = "mock" and shown as mock output.
 *
 * It answers in the same JSON shapes a real model is asked for (OUTPUT: <stage>_v1), and it only
 * cites provisions that the request's <approved_citations> lists for each item.
 */

type CaseItem = {
  itemId: string;
  accountType: string;
  bureau: string;
  creditor: string;
  ref: string;
  status: string;
  balanceCents: number | null;
  firstDelinquency: string | null;
  remarks: string | null;
  answer?: string;
  explanation?: string | null;
  finding?: { basis: string; issue: string; priority: string } | null;
};

const REASONS: Record<string, string> = {
  "15usc1681i-a1": "The bureau must conduct a reasonable reinvestigation of information the consumer disputes.",
  "15usc1681i-a4": "The bureau must review and consider all relevant information the consumer submits with the dispute.",
  "15usc1681i-a5a": "Information found inaccurate, incomplete or unverifiable must be deleted or modified.",
  "15usc1681e-b": "The bureau must follow reasonable procedures to assure maximum possible accuracy of the report.",
  "15usc1681c-a": "Most adverse items may not be reported once they are older than the permitted reporting period.",
  "15usc1681c-c": "The reporting period for a delinquent account runs from the date of first delinquency.",
  "15usc1681b": "A consumer report may be furnished only for a permissible purpose, such as an application the consumer made.",
};

const PREFERENCE: Record<string, string[]> = {
  obsolescence: ["15usc1681c-a", "15usc1681c-c", "15usc1681i-a5a"],
  verification_first: ["15usc1681i-a1", "15usc1681i-a5a", "15usc1681e-b"],
  factual: ["15usc1681e-b", "15usc1681i-a1", "15usc1681i-a5a"],
  information_request: ["15usc1681i-a1"],
};

export function parseApprovedCitations(prompt: string): Map<string, Map<string, string>> {
  const block = prompt.match(/<approved_citations>\n([\s\S]*?)\n<\/approved_citations>/)?.[1] ?? "";
  const out = new Map<string, Map<string, string>>();
  let current: Map<string, string> | undefined;
  for (const line of block.split("\n")) {
    const item = line.match(/^ITEM (\S+) /);
    if (item) { current = new Map(); out.set(item[1]!, current); continue; }
    const cite = line.match(/^ {2}(\S+): (.+)$/);
    if (cite && current) current.set(cite[1]!, cite[2]!);
  }
  return out;
}

function caseData(prompt: string): any {
  const raw = prompt.match(/<case_data>\n([\s\S]*?)\n<\/case_data>/)?.[1];
  if (!raw) throw new Error("mock AI: no case_data");
  return JSON.parse(raw);
}

function audit(data: { asOf: string; accounts: CaseItem[] }) {
  const asOf = new Date(`${data.asOf}T00:00:00Z`);
  const findings = data.accounts.map((a) => {
    const evidence = [`report:${a.itemId}`];
    if (a.firstDelinquency) {
      const limit = new Date(`${a.firstDelinquency}T00:00:00Z`);
      limit.setUTCFullYear(limit.getUTCFullYear() + 7);
      limit.setUTCDate(limit.getUTCDate() + 180);
      if (limit < asOf && a.accountType !== "bankruptcy")
        return { accountId: a.itemId, basis: "confirmed", priority: "high", evidenceRefs: evidence, missingEvidence: [],
          issue: `Reported after the reporting period: first delinquency ${a.firstDelinquency}, so the period ended ${limit.toISOString().slice(0, 10)}.` };
    }
    if (/paid/i.test(a.status) && (a.balanceCents ?? 0) > 0)
      return { accountId: a.itemId, basis: "confirmed", priority: "high", evidenceRefs: evidence, missingEvidence: [],
        issue: `Status says "${a.status}" but a balance of $${((a.balanceCents ?? 0) / 100).toFixed(2)} is still reported.` };
    switch (a.accountType) {
      case "collection":
        return { accountId: a.itemId, basis: "suspected", priority: "moderate", evidenceRefs: evidence, missingEvidence: ["Original creditor and validation details"],
          issue: "Collection account: ownership, balance and dates need verification with the consumer." };
      case "inquiry":
        return { accountId: a.itemId, basis: "suspected", priority: "low", evidenceRefs: evidence, missingEvidence: ["Whether the consumer applied for credit"],
          issue: "Hard inquiry: confirm the consumer authorized it." };
      case "late_payment":
        return { accountId: a.itemId, basis: "insufficient", priority: "low", evidenceRefs: evidence, missingEvidence: ["Consumer's payment records"],
          issue: "Late payment: accurate unless the consumer's records show otherwise." };
      default:
        return { accountId: a.itemId, basis: "suspected", priority: "moderate", evidenceRefs: evidence, missingEvidence: [],
          issue: "Negative item: review with the consumer." };
    }
  });
  return { findings, gaps: [] as string[] };
}

function strategy(data: { items: CaseItem[] }, allowed: Map<string, Map<string, string>>) {
  const items = [];
  for (const it of data.items) {
    const evidence = [`report:${it.itemId}`, ...(it.explanation ? [`intake:${it.itemId}`] : [])];
    let s: { strategy: string; basis: string; disputedFact: string; missing: string[]; outcome: string };
    if (it.finding?.basis === "confirmed") {
      s = { strategy: it.accountType === "obsolete" ? "obsolescence" : "factual", basis: "confirmed",
            disputedFact: it.finding.issue, missing: [], outcome: it.accountType === "obsolete" ? "Delete the item." : "Correct the item so it is reported accurately." };
    } else if (it.answer === "not_recognized") {
      s = { strategy: "verification_first", basis: "suspected", missing: ["Identity-theft report, if applicable"], outcome: "Verify the account or delete it.",
            disputedFact: "I do not recognize this account. Please verify that it belongs to me and that every detail is reported accurately." };
    } else if (it.answer === "disputes" || it.answer === "paid") {
      s = { strategy: "factual", basis: "suspected", outcome: "Correct or delete the inaccurate information.",
            missing: it.answer === "paid" ? ["Proof of payment"] : [],
            disputedFact: it.answer === "paid"
              ? "This account appears to be reported with an incorrect balance or status; I believe it was paid."
              : "The information reported for this account appears to be inaccurate. Please verify the balance, status and dates." };
    } else if (it.answer === "unknown" || it.finding?.basis === "insufficient") {
      s = { strategy: "information_request", basis: "insufficient", missing: ["Consumer confirmation of the facts"], outcome: "Provide the information on file for this item.",
            disputedFact: "Please verify how this item was reported and tell me what information supports it." };
    } else {
      continue; // "agrees": accurate negative information is not a dispute target (V2.3 §01)
    }
    const allow = allowed.get(it.itemId) ?? new Map<string, string>();
    const prefs = it.accountType === "inquiry" ? ["15usc1681b", "15usc1681i-a1"] : PREFERENCE[s.strategy] ?? [];
    const citationIds = prefs.filter((id) => allow.has(id)).slice(0, 3);
    const citationReasons = Object.fromEntries(citationIds.map((id) => [id, REASONS[id] ?? `${allow.get(id)} applies to this item.`]));
    items.push({
      itemId: it.itemId, strategy: s.strategy, basis: s.basis, disputedFact: s.disputedFact, citationIds, citationReasons,
      evidenceRefs: s.basis === "insufficient" ? [] : evidence, missingEvidence: s.missing, requestedOutcome: s.outcome,
      priority: it.finding?.priority ?? "moderate",
    });
  }
  return { items, gaps: [] as string[] };
}

type LetterInput = {
  date: string;
  letters: { recipientId: string; recipientName: string; recipientAddress: string;
             items: { itemId: string; creditor: string; ref: string; accountType: string; disputedFact: string;
                      citations: { id: string; reason: string }[] }[] }[];
};

function letters(data: LetterInput, allowed: Map<string, Map<string, string>>) {
  return {
    letters: data.letters.map((l) => {
      const parts = [
        "{{FULL_NAME}}", "{{ADDRESS}}", "Date of birth: {{DOB}}", "Social Security number: [XXX-XX-XXXX]", "",
        data.date, "", l.recipientName, l.recipientAddress, "",
        "Re: Dispute of information in my credit file", "",
        "I am writing to dispute the items listed below in my credit file. For each item I explain what appears to be wrong.", "",
      ];
      l.items.forEach((it, i) => {
        const what = it.accountType === "inquiry" ? `${it.creditor}, hard inquiry` : `${it.creditor}, account ${it.ref}`;
        parts.push(`Item ${i + 1}: ${what}`, it.disputedFact, "");
        const cites = it.citations.filter((c) => allowed.get(it.itemId)?.has(c.id));
        if (cites.length) {
          parts.push("Why the law applies:");
          for (const c of cites) parts.push(`- ${allowed.get(it.itemId)!.get(c.id)}: ${c.reason}`);
          parts.push("");
        }
      });
      parts.push("Please reinvestigate each item above, delete or correct any information that is inaccurate or cannot be verified, and send me the results in writing.", "",
                 "Sincerely,", "", "{{FULL_NAME}}");
      return { recipientId: l.recipientId, itemIds: l.items.map((i) => i.itemId), body: parts.join("\n") };
    }),
  };
}

export const mockDisputeAi: AiProvider = {
  id: "mock-ai",
  async complete({ prompt }) {
    const stage = prompt.match(/^STAGE: (\w+)/m)?.[1];
    const data = caseData(prompt);
    const allowed = parseApprovedCitations(prompt);
    const out = stage === "audit" ? audit(data) : stage === "strategy" ? strategy(data, allowed) : stage === "letters" ? letters(data, allowed) : null;
    if (!out) throw new Error(`mock AI: unsupported stage ${stage}`);
    const text = JSON.stringify(out);
    return { text, inputTokens: Math.ceil(prompt.length / 4), outputTokens: Math.ceil(text.length / 4), model: "mock" };
  },
};
