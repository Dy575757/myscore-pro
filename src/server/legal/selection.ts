import { CRO_RESTRICTED, PROTOCOL_LIBRARY, STARTING_POINTS, type AccountType, type LibraryEntry } from "./library";
import type { RecipientType } from "@/server/qc";

/**
 * Account-type law selection (owner decision 2026-12-04: "the AI integration will apply the specific
 * laws for the type of negative account"). For each dispute item the code works out which provisions
 * MAY apply, from V2.3 §05 "Account-specific starting points" and §09 round rules. The AI then picks
 * among only those, based on the facts (V2.3: "never allege a violation merely because a statute
 * exists"). Its picks are checked again against this same set before QC and before the agent approves.
 */
export type ItemFacts = {
  accountType: AccountType;
  recipientType: RecipientType;
  round: number;
  identityTheftDocumented?: boolean;  // V2.3 §05: identity-theft provisions only when genuine
  validationEligible?: boolean;       // collector: a timely § 1692g dispute is available
  priorResult?: "verified_unresolved" | "no_response" | "reinserted" | null;
};

export type Exclusion = { id: string; reason: string };

/**
 * V2.3 §05 cites "§ 1681i" generally for most account types. Inside 1681i these subsections are the
 * reinvestigation duties that apply to any CRA dispute: reasonable reinvestigation (a)(1), consideration
 * of the consumer's information (a)(4), and deletion/modification of inaccurate or unverifiable data (a)(5)(A).
 */
const SECTION_1681I_CORE = ["15usc1681i-a1", "15usc1681i-a4", "15usc1681i-a5a"];

/** Validation-specific provisions that need a timely written dispute (V2.3 §08: evaluate the validation period). */
const VALIDATION_ONLY = new Set(["15usc1692g", "12cfr1006.34"]);

/** Candidate law ids for an item, before recipient/verification filters. Shared with the DB ceiling. */
function candidateIds(type: AccountType, round: { afterVerified: boolean; afterReinsertion: boolean }): Set<string> {
  const ids = new Set(STARTING_POINTS[type]);
  if (ids.has("15usc1681i-a1")) SECTION_1681I_CORE.forEach((id) => ids.add(id));
  // §09 subsequent rounds apply to any dispute, not to freeze requests.
  if (type !== "secondary_freeze") {
    if (round.afterVerified) ids.add("15usc1681i-a7");
    if (round.afterReinsertion) ids.add("15usc1681i-a5b");
  }
  return ids;
}

export function applicableCitations(f: ItemFacts): { citations: LibraryEntry[]; excluded: Exclusion[] } {
  const ids = candidateIds(f.accountType, {
    afterVerified: f.round >= 2 && f.priorResult === "verified_unresolved",
    afterReinsertion: f.priorResult === "reinserted",
  });

  const excluded: Exclusion[] = [];
  const citations: LibraryEntry[] = [];
  for (const id of ids) {
    const e = PROTOCOL_LIBRARY.find((x) => x.id === id);
    if (!e) { excluded.push({ id, reason: "not in library" }); continue; }
    if (CRO_RESTRICTED.has(id)) { excluded.push({ id, reason: "direct-dispute provision (12 CFR § 1022.43)" }); continue; }
    if (!e.appliesTo.includes(f.recipientType)) { excluded.push({ id, reason: `does not govern a ${f.recipientType}` }); continue; }
    if (!e.verifiedAt) { excluded.push({ id, reason: "official text not verified" }); continue; }
    if (e.requiresIdentityTheft && !f.identityTheftDocumented) { excluded.push({ id, reason: "identity theft not documented" }); continue; }
    if (VALIDATION_ONLY.has(id) && !f.validationEligible) { excluded.push({ id, reason: "no timely validation dispute available" }); continue; }
    citations.push(e);
  }
  // stable order: library order
  citations.sort((a, b) => PROTOCOL_LIBRARY.indexOf(a) - PROTOCOL_LIBRARY.indexOf(b));
  return { citations, excluded };
}

/**
 * Every provision any item of this account type could ever cite (all conditional additions included).
 * Seeded into the database as the outer bound the dispute_items guard enforces.
 */
export function accountTypeCeiling(type: AccountType): string[] {
  return [...candidateIds(type, { afterVerified: true, afterReinsertion: true })].filter((id) => !CRO_RESTRICTED.has(id));
}
