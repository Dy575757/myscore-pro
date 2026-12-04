import { containsRawSsn } from "@/lib/mask";

/**
 * Independent quality control (blueprint §11). Runs on every generated letter, separately from
 * the generator, and BLOCKS on any error. Rules are deterministic so they can be tested; an
 * additional model-based review can be layered on top but can never override a blocking error.
 *
 * The legal library passed in here must be the counsel-approved one. Entries below in tests are
 * structural fixtures only and are not legal advice.
 */
export type RecipientType = "cra" | "furnisher" | "debt_collector" | "secondary_bureau";

export type Recipient = { id: string; name: string; type: RecipientType; address: string };

export type LegalCitation = { id: string; label: string; appliesTo: RecipientType[]; approved: boolean };

export type Evidence = { id: string; kind: "report_line" | "document" | "consumer_statement" };

export type Claim = {
  text: string;
  basis: "confirmed" | "suspected";
  evidenceIds: string[];
  citationIds: string[];
};

export type LetterDraft = {
  recipientId: string;
  recipientAddress: string;
  body: string;
  claims: Claim[];
};

export type QcContext = {
  recipients: Recipient[];            // verified recipient directory
  legalLibrary: LegalCitation[];      // counsel-approved citations
  evidence: Evidence[];               // what is actually on file for the case
  consumerAuthorizationOnFile: boolean;
  signatureRequired?: boolean;
};

export type QcFinding = { code: string; severity: "block" | "warn"; message: string };

const SUSPECTED_HEDGES = /\b(appears|may|might|believe|unable to verify|please verify|request verification)\b/i;

export function runQc(letter: LetterDraft, ctx: QcContext): { pass: boolean; findings: QcFinding[] } {
  const f: QcFinding[] = [];
  const block = (code: string, message: string) => f.push({ code, severity: "block", message });

  if (!ctx.consumerAuthorizationOnFile) block("missing_authorization", "No consumer authorization on file.");

  const recipient = ctx.recipients.find((r) => r.id === letter.recipientId);
  if (!recipient) block("unknown_recipient", "Recipient is not in the verified directory.");
  else if (normalize(recipient.address) !== normalize(letter.recipientAddress))
    block("wrong_address", `Address does not match the verified address for ${recipient.name}.`);

  if (letter.claims.length === 0) block("no_claims", "Letter contains no dispute items.");

  const evidenceIds = new Set(ctx.evidence.map((e) => e.id));
  letter.claims.forEach((c, i) => {
    const n = i + 1;
    if (c.evidenceIds.length === 0) block("unsupported_claim", `Item ${n} has no supporting evidence.`);
    for (const id of c.evidenceIds)
      if (!evidenceIds.has(id)) block("unknown_evidence", `Item ${n} cites evidence ${id} that is not on file.`);
    if (c.basis === "suspected" && !SUSPECTED_HEDGES.test(c.text))
      block("suspected_stated_as_fact", `Item ${n} is only suspected but is worded as a confirmed fact.`);
    for (const cid of c.citationIds) {
      const law = ctx.legalLibrary.find((l) => l.id === cid);
      if (!law || !law.approved) block("unapproved_citation", `Item ${n} cites ${cid}, which is not in the approved legal library.`);
      else if (recipient && !law.appliesTo.includes(recipient.type))
        block("inapplicable_law", `Item ${n} cites ${law.label}, which does not apply to a ${recipient.type}.`);
    }
  });

  if (containsRawSsn(letter.body)) block("raw_identifier", "Body contains a raw SSN; use {{SSN}} placeholders.");

  if (!ctx.signatureRequired && /^\s*(signature|sign here)\s*[:_]/im.test(letter.body))
    f.push({ code: "signature_line", severity: "warn", message: "Signature line present but not required." });
  if (/^\s*enclosures?\s*:/im.test(letter.body))
    f.push({ code: "enclosure_line", severity: "warn", message: "Move enclosures to the mailing checklist." });

  return { pass: !f.some((x) => x.severity === "block"), findings: f };
}

function normalize(a: string): string {
  return a.toLowerCase().replace(/[.,#]/g, "").replace(/\s+/g, " ").trim();
}
