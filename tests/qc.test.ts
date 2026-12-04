import { describe, expect, it } from "vitest";
import { runQc, type LetterDraft, type QcContext } from "@/server/qc";

// Structural fixtures only — not legal advice and not the counsel-approved library.
const ctx: QcContext = {
  recipients: [
    { id: "cra-x", name: "Fixture CRA", type: "cra", address: "PO Box 1, Testville, TX 75001" },
    { id: "col-y", name: "Fixture Collector", type: "debt_collector", address: "2 Main St, Testville, TX 75001" },
  ],
  legalLibrary: [
    { id: "fcra-611", label: "FCRA §611", appliesTo: ["cra"], approved: true },
    { id: "fdcpa-809", label: "FDCPA §809", appliesTo: ["debt_collector"], approved: true },
    { id: "draft-law", label: "Unreviewed", appliesTo: ["cra"], approved: false },
  ],
  evidence: [{ id: "ev1", kind: "report_line" }],
  consumerAuthorizationOnFile: true,
};
const good: LetterDraft = {
  recipientId: "cra-x",
  recipientAddress: "PO Box 1, Testville, TX 75001",
  body: "Re: {{FULL_NAME}}, SSN ending {{SSN_LAST4}}\nThe balance reported is inaccurate.",
  claims: [{ text: "The balance reported is inaccurate.", basis: "confirmed", evidenceIds: ["ev1"], citationIds: ["fcra-611"] }],
};
const codes = (l: LetterDraft, c: QcContext = ctx) => runQc(l, c).findings.map((f) => f.code);

describe("independent QC (AI-7)", () => {
  it("passes a supported, correctly addressed letter", () => {
    expect(runQc(good, ctx)).toEqual({ pass: true, findings: [] });
  });
  it("blocks unsupported claims", () => {
    expect(codes({ ...good, claims: [{ ...good.claims[0]!, evidenceIds: [] }] })).toContain("unsupported_claim");
    expect(codes({ ...good, claims: [{ ...good.claims[0]!, evidenceIds: ["ghost"] }] })).toContain("unknown_evidence");
  });
  it("blocks suspected discrepancies stated as fact", () => {
    expect(codes({ ...good, claims: [{ ...good.claims[0]!, basis: "suspected" }] })).toContain("suspected_stated_as_fact");
    expect(codes({ ...good, claims: [{ ...good.claims[0]!, basis: "suspected", text: "This account may not belong to me; please verify." }] })).not.toContain("suspected_stated_as_fact");
  });
  it("blocks incorrect or unapproved law", () => {
    expect(codes({ ...good, claims: [{ ...good.claims[0]!, citationIds: ["fdcpa-809"] }] })).toContain("inapplicable_law");
    expect(codes({ ...good, claims: [{ ...good.claims[0]!, citationIds: ["draft-law"] }] })).toContain("unapproved_citation");
  });
  it("blocks wrong recipient and wrong address", () => {
    expect(codes({ ...good, recipientId: "nobody" })).toContain("unknown_recipient");
    expect(codes({ ...good, recipientAddress: "PO Box 2, Testville, TX 75001" })).toContain("wrong_address");
  });
  it("blocks missing authorization", () => {
    expect(codes(good, { ...ctx, consumerAuthorizationOnFile: false })).toContain("missing_authorization");
  });
  it("blocks raw SSNs in the body", () => {
    expect(codes({ ...good, body: good.body + "\nSSN 123-45-6789" })).toContain("raw_identifier");
  });
  it("warns (does not block) on unneeded signature/enclosure lines", () => {
    const r = runQc({ ...good, body: good.body + "\nSignature: ____\nEnclosures: ID" }, ctx);
    expect(r.pass).toBe(true);
    expect(r.findings.map((f) => f.code)).toEqual(["signature_line", "enclosure_line"]);
  });
});
