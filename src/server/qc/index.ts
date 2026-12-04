import { containsRawSsn } from "@/lib/mask";

/** Mirrors CRO_RESTRICTED in src/server/legal/library.ts (kept here so QC has no dependency on the library). */
const CRO_RESTRICTED_CITATIONS = new Set(["15usc1681s-2-a8", "12cfr1022.43"]);

/**
 * Independent quality control (blueprint §11; Master AI Protocol V2.3 §06, §12 "Final quality gate").
 * Runs on every generated letter, separately from the generator, and BLOCKS on any error. Rules are
 * deterministic so they can be tested; a model-based review may add findings but can never clear a
 * blocking one. Each rule names the protocol section it enforces.
 */
export type RecipientType = "cra" | "furnisher" | "debt_collector" | "secondary_bureau";

export type Recipient = { id: string; name: string; type: RecipientType; address: string };

export type LegalCitation = {
  id: string;
  label: string;
  appliesTo: RecipientType[];
  verifiedAt?: string | null;        // official-text verification date (V2.3 §05 statute gate, §10).
                                     // No separate counsel step: the agent's final letter approval
                                     // approves the laws it cites (owner decision C1, 2026-12-04).
  sourceUrl?: string | null;
  requiresIdentityTheft?: boolean;
};

export type Evidence = {
  id: string;
  kind: "report_line" | "document" | "consumer_statement" | "cross_bureau_difference" | "bureau_response";
};

/** V2.3 §03 classification. "suspected" = potential inaccuracy requiring investigation. */
export type IssueBasis = "confirmed" | "suspected" | "accurate_negative" | "insufficient";

export type Claim = {
  text: string;
  basis: IssueBasis;
  evidenceIds: string[];
  citationIds: string[];
  /** Stable identity of the disputed fact (recipient + account + fact), used to stop identical repeats. */
  fingerprint?: string;
  /** Verification/information request rather than an allegation (allowed when evidence is insufficient). */
  informationRequest?: boolean;
  /** Laws that fit this item's account type and recipient, computed by code (src/server/legal/selection.ts). */
  allowedCitationIds?: string[];
};

export type LetterDraft = {
  recipientId: string;
  recipientAddress: string;
  body: string;
  claims: Claim[];
};

export type QcContext = {
  recipients: Recipient[];                // verified recipient directory
  legalLibrary: LegalCitation[];          // provisions verified against official text
  evidence: Evidence[];                   // what is actually on file for the case
  consumerAuthorizationOnFile: boolean;
  identityTheftDocumented?: boolean;      // genuine, with requirements met (V2.3 §05)
  priorClaims?: { fingerprint: string; evidenceIds: string[] }[]; // earlier rounds
  /** Collector letters omit SSN/DOB unless securely justified (V2.3 §06). */
  collectorIdentifiersJustified?: boolean;
};

export type QcFinding = { code: string; severity: "block" | "warn"; message: string };

const SUSPECTED_HEDGES = /\b(appears|may|might|believe|unable to verify|please verify|request verification|cannot confirm|do not recognize|not sure)\b/i;
const SSN_PLACEHOLDER = /\[XXX-XX-XXXX\]|\{\{SSN\}\}/;
const DOB_PLACEHOLDER = /\{\{DOB\}\}/;
const FULL_NAME = /\{\{FULL_NAME\}\}/;
const ACT_SECTION_ONLY = /\b(?:FCRA|FDCPA|section)\s*§?\s*(6\d{2}|8\d{2})\b/i;
const LITIGATION_THREAT = /\b(I will sue|file (?:a )?(?:law)?suit|take legal action|see you in court|my attorney will)\b/i;
const CONDITIONAL_REMEDY = /\b(if you (?:cannot|can't|are unable)|unless you|failure to)\b/i;

export function runQc(letter: LetterDraft, ctx: QcContext): { pass: boolean; findings: QcFinding[] } {
  const f: QcFinding[] = [];
  const block = (code: string, message: string) => f.push({ code, severity: "block", message });
  const warn = (code: string, message: string) => f.push({ code, severity: "warn", message });

  // §04 Authorization and privacy; §12 final gate "authorization".
  if (!ctx.consumerAuthorizationOnFile) block("missing_authorization", "No consumer authorization on file.");

  // §06 "Verify the recipient's current official mailing address".
  const recipient = ctx.recipients.find((r) => r.id === letter.recipientId);
  if (!recipient) block("unknown_recipient", "Recipient is not in the verified directory.");
  else if (normalize(recipient.address) !== normalize(letter.recipientAddress))
    block("wrong_address", `Address does not match the verified address for ${recipient.name}.`);

  if (letter.claims.length === 0) block("no_claims", "Letter contains no dispute items.");

  const evidence = new Map(ctx.evidence.map((e) => [e.id, e]));
  const prior = new Map((ctx.priorClaims ?? []).map((p) => [p.fingerprint, new Set(p.evidenceIds)]));

  letter.claims.forEach((c, i) => {
    const n = i + 1;
    // §03 classification: accurate negatives are not dispute targets; §01 "Accurate negative information
    // is not a legitimate target for false disputes".
    if (c.basis === "accurate_negative")
      block("disputing_accurate_negative", `Item ${n} is classified as accurate negative information and cannot be disputed.`);
    // §05 "If evidence is insufficient … propose an information request instead of an unsupported allegation".
    if (c.basis === "insufficient" && !c.informationRequest)
      block("insufficient_evidence", `Item ${n} has insufficient information; use an information/verification request, not an allegation.`);

    if (c.evidenceIds.length === 0 && !c.informationRequest) block("unsupported_claim", `Item ${n} has no supporting evidence.`);
    for (const id of c.evidenceIds)
      if (!evidence.has(id)) block("unknown_evidence", `Item ${n} cites evidence ${id} that is not on file.`);
    // §03 "Differences between bureaus alone are not proof of inaccurate reporting".
    const kinds = c.evidenceIds.map((id) => evidence.get(id)?.kind).filter(Boolean);
    if (c.basis === "confirmed" && kinds.length > 0 && kinds.every((k) => k === "cross_bureau_difference"))
      block("cross_bureau_only", `Item ${n} is marked confirmed on cross-bureau differences alone.`);
    // §03 separate confirmed facts from suspected errors.
    if (c.basis === "suspected" && !SUSPECTED_HEDGES.test(c.text))
      block("suspected_stated_as_fact", `Item ${n} is only suspected but is worded as a confirmed fact.`);

    // §05 statute selection gate; §10 verify official text and record source/date.
    for (const cid of c.citationIds) {
      if (c.allowedCitationIds && !c.allowedCitationIds.includes(cid))
        block("citation_not_for_account_type", `Item ${n} cites ${cid}, which is not an applicable law for this account type and recipient.`);
      const law = ctx.legalLibrary.find((l) => l.id === cid);
      if (!law) { block("unknown_citation", `Item ${n} cites ${cid}, which is not in the legal library.`); continue; }
      if (!law.verifiedAt) block("unverified_citation", `Item ${n} cites ${law.label}, whose current official text has not been verified and dated.`);
      if (recipient && !law.appliesTo.includes(recipient.type))
        block("inapplicable_law", `Item ${n} cites ${law.label}, which does not apply to a ${recipient.type}.`);
      if (law.requiresIdentityTheft && !ctx.identityTheftDocumented)
        block("identity_theft_unsupported", `Item ${n} cites ${law.label}, but identity theft is not documented. Non-recognition alone is not proof.`);
    }

    // §09 "Do not generate identical repeated disputes".
    if (c.fingerprint && prior.has(c.fingerprint)) {
      const before = prior.get(c.fingerprint)!;
      if (c.evidenceIds.every((id) => before.has(id)))
        block("identical_repeat", `Item ${n} repeats a prior-round dispute with no new evidence or results.`);
    }
  });

  // ── Letter structure: §06 "Mandatory letter structure" and "V2.3 approved closing and tone" ──
  const body = letter.body;
  if (containsRawSsn(body)) block("raw_identifier", "Body contains a raw SSN; use the [XXX-XX-XXXX] placeholder.");

  const isBureau = recipient?.type === "cra" || recipient?.type === "secondary_bureau";
  if (isBureau) {
    if (!SSN_PLACEHOLDER.test(body)) block("header_missing_ssn_placeholder", "Bureau letter header needs the SSN placeholder [XXX-XX-XXXX].");
    if (!DOB_PLACEHOLDER.test(body)) block("header_missing_dob", "Bureau letter header needs the consumer's date of birth.");
  }
  if (recipient?.type === "debt_collector" && !ctx.collectorIdentifiersJustified && (SSN_PLACEHOLDER.test(body) || DOB_PLACEHOLDER.test(body)))
    block("collector_sensitive_identifiers", "Collector letters omit SSN/DOB unless securely justified.");

  if (/^\s*(signature|sign here)\b.*$/im.test(body) || /^_{5,}\s*$/m.test(body))
    block("signature_line", "No signature line: the consumer signs above the printed name if required.");
  if (/^\s*enclosures?\b\s*:?/im.test(body)) block("enclosure_section", "No enclosures section; supporting documents go in the agent guide.");
  if (/^\s*desired resolution\b/im.test(body)) block("labeled_resolution", "No 'Desired Resolution' heading; the request is an unlabeled closing paragraph.");

  const closing = closingCheck(body);
  if (!closing.ok) block("closing_format", closing.reason);
  else {
    const resolution = closing.resolution;
    if (!/\bplease\b/i.test(resolution)) block("missing_resolution", "The paragraph before 'Sincerely,' must directly state the requested resolution.");
    if (/U\.S\.C\.|C\.F\.R\.|CFR §/.test(resolution)) warn("resolution_repeats_citations", "Keep citations in the legal explanation, not the requested resolution.");
    if (CONDITIONAL_REMEDY.test(resolution)) warn("conditional_resolution", "State the requested outcome directly; put statutory conditions in the legal explanation.");
    if (resolution.length > 450) warn("long_resolution", "Requested resolution should be short and direct.");
  }

  // §10 "Use full Title 15 citations in letters, not only original Act section numbers".
  if (ACT_SECTION_ONLY.test(body)) block("act_section_citation", "Cite the full Title 15 section (e.g. 15 U.S.C. § 1681i), not the Act section number.");
  // §09 escalation: "Do not threaten litigation or guarantee damages".
  if (LITIGATION_THREAT.test(body)) block("litigation_threat", "Letters must not threaten litigation.");
  if (/\bguarantee/i.test(body)) block("guarantee_language", "Letters must not promise or demand guaranteed outcomes.");

  // §09 / 12 CFR § 1022.43(b)(1)(iii): furnishers need not investigate direct disputes prepared by a credit
  // repair organization, so MyScorePro never sends them. Dispute through the bureau instead; its notice
  // triggers the furnisher's § 1681s-2(b) duties. (Owner decision 2026-12-04.)
  if (recipient?.type === "furnisher")
    block("cro_direct_furnisher_dispute", "Furnisher-direct disputes are not sent from MyScorePro (12 CFR § 1022.43 CRO exception). Dispute with the bureau instead.");
  for (const c of letter.claims)
    for (const cid of c.citationIds)
      if (CRO_RESTRICTED_CITATIONS.has(cid)) block("cro_restricted_citation", `${cid} governs furnisher-direct disputes and cannot be cited in a MyScorePro letter.`);

  return { pass: !f.some((x) => x.severity === "block"), findings: f };
}

/** "Sincerely," then the printed full legal name as the final lines; returns the paragraph before it. */
function closingCheck(body: string): { ok: true; resolution: string } | { ok: false; reason: string } {
  const lines = body.trimEnd().split(/\r?\n/);
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  const last = nonEmpty.at(-1) ?? "";
  const beforeLast = nonEmpty.at(-2) ?? "";
  if (beforeLast !== "Sincerely,") return { ok: false, reason: "Letter must close with 'Sincerely,' followed by the printed full legal name." };
  if (!FULL_NAME.test(last) && !/^[A-Z][A-Za-z.'-]+(?: [A-Z][A-Za-z.'-]+)+$/.test(last))
    return { ok: false, reason: "The printed full legal name must follow 'Sincerely,'." };
  const paragraphs = body.trimEnd().split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const idx = paragraphs.findIndex((p) => p.startsWith("Sincerely,"));
  const resolution = idx > 0 ? paragraphs[idx - 1]! : "";
  return { ok: true, resolution };
}

function normalize(a: string): string {
  return a.toLowerCase().replace(/[.,#]/g, "").replace(/\s+/g, " ").trim();
}
