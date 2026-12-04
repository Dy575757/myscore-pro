import type { LegalCitation, RecipientType } from "@/server/qc";

/**
 * Starting-point legal library transcribed from Master AI Protocol V2.3 §§05, 10 and 11.
 *
 * Every entry starts with approved = false and verifiedAt = null. V2.3 §05 "Statute selection
 * gate" and §10 require verifying current official text (uscode.house.gov, ecfr.gov) and recording
 * the source and date before a citation is used; the blueprint additionally requires counsel review.
 * The QC gate therefore blocks any letter citing an entry until both are recorded. These are
 * research starting points, NOT automatic dispute grounds (V2.3 §10).
 */
export type AccountType =
  | "personal_info" | "collection" | "charge_off" | "late_payment" | "obsolete" | "inquiry"
  | "reinsertion" | "identity_theft" | "student_loan" | "repossession" | "bankruptcy" | "secondary_freeze";

type Seed = { id: string; label: string; appliesTo: RecipientType[]; summary: string; requiresIdentityTheft?: boolean };

const CRA: RecipientType[] = ["cra", "secondary_bureau"];
const FURN: RecipientType[] = ["furnisher", "debt_collector"]; // a collector that furnishes has furnisher duties
const COLL: RecipientType[] = ["debt_collector"];

const SEEDS: Seed[] = [
  { id: "15usc1681b", label: "15 U.S.C. § 1681b", appliesTo: CRA, summary: "Permissible purposes" },
  { id: "15usc1681c-a", label: "15 U.S.C. § 1681c(a)", appliesTo: CRA, summary: "Adverse information reporting limits" },
  { id: "15usc1681c-c", label: "15 U.S.C. § 1681c(c)", appliesTo: CRA, summary: "Running of reporting period" },
  { id: "15usc1681c-1", label: "15 U.S.C. § 1681c-1", appliesTo: CRA, summary: "Fraud alerts", requiresIdentityTheft: true },
  { id: "15usc1681c-1-i", label: "15 U.S.C. § 1681c-1(i)", appliesTo: CRA, summary: "Security freezes" },
  { id: "15usc1681c-2", label: "15 U.S.C. § 1681c-2", appliesTo: CRA, summary: "Identity theft block", requiresIdentityTheft: true },
  { id: "15usc1681e-b", label: "15 U.S.C. § 1681e(b)", appliesTo: CRA, summary: "Maximum possible accuracy procedures" },
  { id: "15usc1681g", label: "15 U.S.C. § 1681g", appliesTo: CRA, summary: "Consumer disclosures incl. sources" },
  { id: "15usc1681i-a1", label: "15 U.S.C. § 1681i(a)(1)", appliesTo: CRA, summary: "Reasonable reinvestigation; 30 days (+15 qualifying)" },
  { id: "15usc1681i-a4", label: "15 U.S.C. § 1681i(a)(4)", appliesTo: CRA, summary: "Consider relevant consumer information" },
  { id: "15usc1681i-a5a", label: "15 U.S.C. § 1681i(a)(5)(A)", appliesTo: CRA, summary: "Delete/modify inaccurate, incomplete or unverifiable" },
  { id: "15usc1681i-a5b", label: "15 U.S.C. § 1681i(a)(5)(B)", appliesTo: CRA, summary: "Reinsertion certification and notice" },
  { id: "15usc1681i-a6", label: "15 U.S.C. § 1681i(a)(6)", appliesTo: CRA, summary: "Notice of results" },
  { id: "15usc1681i-a7", label: "15 U.S.C. § 1681i(a)(7)", appliesTo: CRA, summary: "Description of reinvestigation procedure" },
  { id: "15usc1681i-b", label: "15 U.S.C. § 1681i(b)", appliesTo: CRA, summary: "Statement of dispute" },
  { id: "15usc1681s-2-a1", label: "15 U.S.C. § 1681s-2(a)(1)", appliesTo: FURN, summary: "Furnisher accuracy" },
  { id: "15usc1681s-2-a2", label: "15 U.S.C. § 1681s-2(a)(2)", appliesTo: FURN, summary: "Correction and updates" },
  { id: "15usc1681s-2-a3", label: "15 U.S.C. § 1681s-2(a)(3)", appliesTo: FURN, summary: "Disputed status" },
  { id: "15usc1681s-2-a5", label: "15 U.S.C. § 1681s-2(a)(5)", appliesTo: FURN, summary: "Date of delinquency" },
  { id: "15usc1681s-2-a8", label: "15 U.S.C. § 1681s-2(a)(8)", appliesTo: FURN, summary: "Direct disputes (subject to regulations)" },
  { id: "15usc1681s-2-b", label: "15 U.S.C. § 1681s-2(b)", appliesTo: FURN, summary: "Investigation after CRA notice" },
  { id: "15usc1692e-2a", label: "15 U.S.C. § 1692e(2)(A)", appliesTo: COLL, summary: "False character/amount/legal status of debt" },
  { id: "15usc1692e-8", label: "15 U.S.C. § 1692e(8)", appliesTo: COLL, summary: "False credit information / disputed status" },
  { id: "15usc1692f-1", label: "15 U.S.C. § 1692f(1)", appliesTo: COLL, summary: "Unauthorized amounts" },
  { id: "15usc1692g", label: "15 U.S.C. § 1692g(a)-(b)", appliesTo: COLL, summary: "Validation notice and written dispute" },
  { id: "12cfr1006.30", label: "12 CFR § 1006.30", appliesTo: COLL, summary: "Incl. pre-furnishing requirements" },
  { id: "12cfr1006.34", label: "12 CFR § 1006.34", appliesTo: COLL, summary: "Validation information" },
  { id: "12cfr1006.38", label: "12 CFR § 1006.38", appliesTo: COLL, summary: "Disputes and original-creditor information" },
  { id: "12cfr1022.42", label: "12 CFR § 1022.42", appliesTo: FURN, summary: "Accuracy and integrity policies" },
  { id: "12cfr1022.43", label: "12 CFR § 1022.43", appliesTo: FURN, summary: "Direct disputes and exceptions" },
];

export type LibraryEntry = LegalCitation & { summary: string; requiresIdentityTheft: boolean };

export const PROTOCOL_LIBRARY: readonly LibraryEntry[] = SEEDS.map((s) => ({
  id: s.id, label: s.label, appliesTo: s.appliesTo, summary: s.summary,
  requiresIdentityTheft: s.requiresIdentityTheft ?? false,
  approved: false, verifiedAt: null, sourceUrl: null,
}));

/** V2.3 §05 "Account-specific starting points". Starting points only; selection is per-fact. */
export const STARTING_POINTS: Record<AccountType, string[]> = {
  personal_info: ["15usc1681e-b", "15usc1681g", "15usc1681i-a1"],
  collection: ["15usc1681e-b", "15usc1681i-a1", "15usc1692g", "15usc1692e-2a", "15usc1692e-8", "15usc1692f-1", "12cfr1006.30", "12cfr1006.34", "12cfr1006.38"],
  charge_off: ["15usc1681e-b", "15usc1681i-a1", "15usc1681s-2-a1", "15usc1681s-2-a2", "15usc1681s-2-a5", "15usc1681s-2-b", "15usc1681c-c"],
  late_payment: ["15usc1681e-b", "15usc1681i-a1", "15usc1681s-2-a1", "15usc1681s-2-a2", "15usc1681s-2-b"],
  obsolete: ["15usc1681c-a", "15usc1681c-c", "15usc1681s-2-a5", "15usc1681i-a1"],
  inquiry: ["15usc1681b", "15usc1681i-a1"],
  reinsertion: ["15usc1681i-a5b"],
  identity_theft: ["15usc1681c-1", "15usc1681c-2"],
  student_loan: ["15usc1681e-b", "15usc1681i-a1", "15usc1681s-2-a1", "15usc1681s-2-b"],
  repossession: ["15usc1681e-b", "15usc1681i-a1", "15usc1681s-2-a1", "15usc1681s-2-b"],
  bankruptcy: ["15usc1681c-a", "15usc1681e-b", "15usc1681i-a1", "15usc1681s-2-a1"],
  secondary_freeze: ["15usc1681c-1-i"],
};

export function startingPoints(type: AccountType, recipient: RecipientType): LibraryEntry[] {
  return STARTING_POINTS[type]
    .map((id) => PROTOCOL_LIBRARY.find((e) => e.id === id)!)
    .filter((e) => e.appliesTo.includes(recipient));
}
