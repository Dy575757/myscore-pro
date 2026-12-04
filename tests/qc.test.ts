import { describe, expect, it } from "vitest";
import { runQc, type LetterDraft, type QcContext } from "@/server/qc";

// Structural fixtures only — not legal advice and not the counsel-approved library.
const ctx: QcContext = {
  recipients: [
    { id: "cra-x", name: "Fixture CRA", type: "cra", address: "PO Box 1, Testville, TX 75001" },
    { id: "col-y", name: "Fixture Collector", type: "debt_collector", address: "2 Main St, Testville, TX 75001" },
    { id: "furn-z", name: "Fixture Bank", type: "furnisher", address: "3 Bank Rd, Testville, TX 75001" },
  ],
  legalLibrary: [
    { id: "fcra-i", label: "15 U.S.C. § 1681i(a)(1)", appliesTo: ["cra"], approved: true, verifiedAt: "2026-12-01" },
    { id: "fdcpa-g", label: "15 U.S.C. § 1692g(a)-(b)", appliesTo: ["debt_collector"], approved: true, verifiedAt: "2026-12-01" },
    { id: "idt", label: "15 U.S.C. § 1681c-2", appliesTo: ["cra"], approved: true, verifiedAt: "2026-12-01", requiresIdentityTheft: true },
    { id: "unverified", label: "15 U.S.C. § 1681e(b)", appliesTo: ["cra"], approved: true, verifiedAt: null },
    { id: "draft-law", label: "Unreviewed", appliesTo: ["cra"], approved: false },
  ],
  evidence: [
    { id: "ev1", kind: "document" },
    { id: "xb", kind: "cross_bureau_difference" },
  ],
  consumerAuthorizationOnFile: true,
};

const BUREAU_BODY = `{{FULL_NAME}}
SSN: [XXX-XX-XXXX]
Date of birth: {{DOB}}
{{ADDRESS}}
December 4, 2026

Fixture CRA
PO Box 1, Testville, TX 75001

Re: Inaccurate balance on Fixture Bank account ending 1234

I am writing about my Fixture Bank account ending in 1234. You report a balance of $2,410, but my final statement shows the account was paid in full.

Under 15 U.S.C. § 1681i(a)(1), you must conduct a reasonable reinvestigation of information I dispute.

Please correct the balance on the Fixture Bank account to $0 and provide written confirmation of the investigation results.

Sincerely,
{{FULL_NAME}}`;

const good: LetterDraft = {
  recipientId: "cra-x",
  recipientAddress: "PO Box 1, Testville, TX 75001",
  body: BUREAU_BODY,
  claims: [{ text: "The balance reported is inaccurate.", basis: "confirmed", evidenceIds: ["ev1"], citationIds: ["fcra-i"], fingerprint: "cra-x|1234|balance" }],
};
const claim = (o: Partial<LetterDraft["claims"][number]>) => ({ ...good, claims: [{ ...good.claims[0]!, ...o }] });
const codes = (l: LetterDraft, c: QcContext = ctx) => runQc(l, c).findings.map((f) => f.code);

describe("QC — evidence and classification (V2.3 §03, §05)", () => {
  it("passes a supported, correctly structured bureau letter", () => {
    expect(runQc(good, ctx)).toEqual({ pass: true, findings: [] });
  });
  it("blocks unsupported claims", () => {
    expect(codes(claim({ evidenceIds: [] }))).toContain("unsupported_claim");
    expect(codes(claim({ evidenceIds: ["ghost"] }))).toContain("unknown_evidence");
  });
  it("blocks disputing accurate negative information", () => {
    expect(codes(claim({ basis: "accurate_negative" }))).toContain("disputing_accurate_negative");
  });
  it("insufficient information only allows an information request", () => {
    expect(codes(claim({ basis: "insufficient" }))).toContain("insufficient_evidence");
    expect(codes(claim({ basis: "insufficient", informationRequest: true, evidenceIds: [] }))).not.toContain("insufficient_evidence");
  });
  it("cross-bureau differences alone cannot make an item 'confirmed'", () => {
    expect(codes(claim({ evidenceIds: ["xb"] }))).toContain("cross_bureau_only");
    expect(codes(claim({ evidenceIds: ["xb", "ev1"] }))).not.toContain("cross_bureau_only");
  });
  it("blocks suspected issues stated as fact", () => {
    expect(codes(claim({ basis: "suspected" }))).toContain("suspected_stated_as_fact");
    expect(codes(claim({ basis: "suspected", text: "This account may not belong to me; please verify it." }))).not.toContain("suspected_stated_as_fact");
  });
  it("blocks identical repeat disputes without new evidence (§09)", () => {
    const prior = { ...ctx, priorClaims: [{ fingerprint: "cra-x|1234|balance", evidenceIds: ["ev1"] }] };
    expect(codes(good, prior)).toContain("identical_repeat");
    const withNew = { ...prior, evidence: [...ctx.evidence, { id: "resp1", kind: "bureau_response" as const }] };
    expect(codes(claim({ evidenceIds: ["ev1", "resp1"] }), withNew)).not.toContain("identical_repeat");
  });
});

describe("QC — statute gate (V2.3 §05, §10)", () => {
  it("blocks wrong-recipient law, unapproved and unverified citations", () => {
    expect(codes(claim({ citationIds: ["fdcpa-g"] }))).toContain("inapplicable_law");
    expect(codes(claim({ citationIds: ["draft-law"] }))).toContain("unapproved_citation");
    expect(codes(claim({ citationIds: ["unverified"] }))).toContain("unverified_citation");
  });
  it("identity-theft provisions need documented identity theft", () => {
    expect(codes(claim({ citationIds: ["idt"] }))).toContain("identity_theft_unsupported");
    expect(codes(claim({ citationIds: ["idt"] }), { ...ctx, identityTheftDocumented: true })).not.toContain("identity_theft_unsupported");
  });
  it("requires full Title 15 citations, not Act section numbers", () => {
    expect(codes({ ...good, body: good.body.replace("15 U.S.C. § 1681i(a)(1)", "FCRA Section 611") })).toContain("act_section_citation");
  });
});

describe("QC — letter structure (V2.3 §06)", () => {
  it("blocks wrong recipient, wrong address and missing authorization", () => {
    expect(codes({ ...good, recipientId: "nobody" })).toContain("unknown_recipient");
    expect(codes({ ...good, recipientAddress: "PO Box 2, Testville, TX 75001" })).toContain("wrong_address");
    expect(codes(good, { ...ctx, consumerAuthorizationOnFile: false })).toContain("missing_authorization");
  });
  it("bureau letters need the SSN placeholder and DOB; raw SSNs are blocked", () => {
    expect(codes({ ...good, body: good.body.replace("SSN: [XXX-XX-XXXX]\n", "") })).toContain("header_missing_ssn_placeholder");
    expect(codes({ ...good, body: good.body.replace("Date of birth: {{DOB}}\n", "") })).toContain("header_missing_dob");
    expect(codes({ ...good, body: good.body.replace("[XXX-XX-XXXX]", "123-45-6789") })).toContain("raw_identifier");
  });
  it("collector letters omit SSN/DOB unless justified", () => {
    const col = { ...good, recipientId: "col-y", recipientAddress: "2 Main St, Testville, TX 75001", claims: [{ ...good.claims[0]!, citationIds: ["fdcpa-g"] }] };
    expect(codes(col)).toContain("collector_sensitive_identifiers");
    expect(codes(col, { ...ctx, collectorIdentifiersJustified: true })).not.toContain("collector_sensitive_identifiers");
  });
  it("blocks signature lines, enclosures sections and a 'Desired Resolution' heading", () => {
    const end = "\n\nSincerely,\n{{FULL_NAME}}";
    const base = good.body.replace(end, "");
    expect(codes({ ...good, body: `${base}${end}\nSignature: ____________` })).toContain("signature_line");
    expect(codes({ ...good, body: `${base}\n\nEnclosures: ID, utility bill${end}` })).toContain("enclosure_section");
    expect(codes({ ...good, body: good.body.replace("Please correct", "Desired Resolution\nPlease correct") })).toContain("labeled_resolution");
  });
  it("requires 'Sincerely,' then the printed full name, preceded by a direct request", () => {
    expect(codes({ ...good, body: good.body.replace("Sincerely,", "Regards,") })).toContain("closing_format");
    expect(codes({ ...good, body: good.body.replace("Please correct the balance on the Fixture Bank account to $0 and provide", "I would like the balance corrected to $0 and") })).toContain("missing_resolution");
  });
  it("warns on conditional or citation-laden resolutions", () => {
    const r = runQc({ ...good, body: good.body.replace("Please correct", "If you cannot verify it, please correct") }, ctx);
    expect(r.pass).toBe(true);
    expect(r.findings.map((f) => f.code)).toContain("conditional_resolution");
  });
  it("blocks litigation threats and guarantees", () => {
    expect(codes({ ...good, body: good.body.replace("Please correct", "Otherwise I will sue. Please correct") })).toContain("litigation_threat");
    expect(codes({ ...good, body: good.body.replace("I am writing", "You guarantee accuracy. I am writing") })).toContain("guarantee_language");
  });
  it("never sends furnisher-direct disputes (12 CFR § 1022.43 CRO exception)", () => {
    const furn = { ...good, recipientId: "furn-z", recipientAddress: "3 Bank Rd, Testville, TX 75001", claims: [{ ...good.claims[0]!, citationIds: [] }] };
    expect(runQc(furn, ctx).pass).toBe(false);
    expect(codes(furn)).toContain("cro_direct_furnisher_dispute");
  });
  it("blocks citing the direct-dispute provisions in any letter", () => {
    const lib = [...ctx.legalLibrary, { id: "15usc1681s-2-a8", label: "15 U.S.C. § 1681s-2(a)(8)", appliesTo: ["cra" as const], approved: true, verifiedAt: "2026-12-01" }];
    expect(codes(claim({ citationIds: ["15usc1681s-2-a8"] }), { ...ctx, legalLibrary: lib })).toContain("cro_restricted_citation");
  });
});
