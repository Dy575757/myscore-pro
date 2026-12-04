import { describe, expect, it } from "vitest";
import { applicableCitations, type ItemFacts } from "@/server/legal/selection";
import { allowedCitationsByItem, buildStageRequest } from "@/server/ai/prompt";
import { validateStrategyOutput } from "@/server/ai/output";
import { runQc } from "@/server/qc";
import type { AccountType } from "@/server/legal/library";

const ids = (f: ItemFacts) => applicableCitations(f).citations.map((c) => c.id);
const base = { recipientType: "cra" as const, round: 1 };

describe("laws applied per negative account type (V2.3 §05)", () => {
  it("collection to a bureau: bureau duties only", () => {
    expect(ids({ ...base, accountType: "collection" })).toEqual(["15usc1681e-b", "15usc1681i-a1", "15usc1681i-a4", "15usc1681i-a5a"]);
  });
  it("collection to the collector: FDCPA/Reg F, validation provisions only when a timely dispute exists", () => {
    const f: ItemFacts = { accountType: "collection", recipientType: "debt_collector", round: 1 };
    expect(ids(f)).toEqual(["15usc1692e-2a", "15usc1692e-8", "15usc1692f-1", "12cfr1006.30", "12cfr1006.38"]);
    expect(ids({ ...f, validationEligible: true })).toEqual(["15usc1692e-2a", "15usc1692e-8", "15usc1692f-1", "15usc1692g", "12cfr1006.30", "12cfr1006.34", "12cfr1006.38"]);
  });
  it("charge-off and late payment: furnisher-duty laws excluded (disputes go through the bureau)", () => {
    const co = applicableCitations({ ...base, accountType: "charge_off" });
    expect(co.citations.map((c) => c.id)).toEqual(["15usc1681c-c", "15usc1681e-b", "15usc1681i-a1", "15usc1681i-a4", "15usc1681i-a5a"]);
    expect(co.excluded.find((e) => e.id === "15usc1681s-2-b")?.reason).toBe("does not govern a cra");
  });
  it("obsolete / re-aged: reporting-period limits", () => {
    expect(ids({ ...base, accountType: "obsolete" })).toEqual(["15usc1681c-a", "15usc1681c-c", "15usc1681i-a1", "15usc1681i-a4", "15usc1681i-a5a"]);
  });
  it("inquiry: permissible purpose", () => {
    expect(ids({ ...base, accountType: "inquiry" })).toContain("15usc1681b");
  });
  it("personal information: accuracy, disclosure and reinvestigation", () => {
    expect(ids({ ...base, accountType: "personal_info" })).toEqual(["15usc1681e-b", "15usc1681g", "15usc1681i-a1", "15usc1681i-a4", "15usc1681i-a5a"]);
  });
  it("identity theft provisions only when documented", () => {
    expect(ids({ ...base, accountType: "identity_theft" })).toEqual([]);
    expect(ids({ ...base, accountType: "identity_theft", identityTheftDocumented: true })).toEqual(["15usc1681c-1", "15usc1681c-2"]);
  });
  it("round rules: procedure description after a verified result; reinsertion notice after reinsertion (§09)", () => {
    expect(ids({ ...base, accountType: "late_payment" })).not.toContain("15usc1681i-a7");
    expect(ids({ ...base, accountType: "late_payment", round: 2, priorResult: "verified_unresolved" })).toContain("15usc1681i-a7");
    expect(ids({ ...base, accountType: "collection", round: 2, priorResult: "reinserted" })).toContain("15usc1681i-a5b");
  });
  it("secondary bureau freeze", () => {
    expect(ids({ accountType: "secondary_freeze", recipientType: "secondary_bureau", round: 1 })).toEqual(["15usc1681c-1-i"]);
  });
  it("never offers direct-dispute provisions for any account type or recipient", () => {
    const types: AccountType[] = ["personal_info", "collection", "charge_off", "late_payment", "obsolete", "inquiry", "reinsertion", "identity_theft", "student_loan", "repossession", "bankruptcy", "secondary_freeze"];
    for (const t of types) for (const r of ["cra", "debt_collector", "secondary_bureau", "furnisher"] as const)
      expect(ids({ accountType: t, recipientType: r, round: 2, identityTheftDocumented: true, validationEligible: true, priorResult: "verified_unresolved" })
        .filter((id) => id === "15usc1681s-2-a8" || id === "12cfr1022.43")).toEqual([]);
  });
});

describe("AI request and response", () => {
  const items = [
    { itemId: "co-1", facts: { accountType: "charge_off" as const, recipientType: "cra" as const, round: 1 } },
    { itemId: "col-1", facts: { accountType: "collection" as const, recipientType: "debt_collector" as const, round: 1, validationEligible: true } },
  ];
  it("the prompt lists each item's own laws", () => {
    const { prompt } = buildStageRequest({ version: "2.3.0", text: "P" }, { stage: "strategy", round: 1, caseData: "x", items });
    const block = prompt.slice(prompt.indexOf("<approved_citations>"), prompt.indexOf("</approved_citations>"));
    const coPart = block.slice(block.indexOf("ITEM co-1"), block.indexOf("ITEM col-1"));
    expect(coPart).toContain("15usc1681c-c: 15 U.S.C. § 1681c(c)");
    expect(coPart).not.toContain("1692g");
    expect(block.slice(block.indexOf("ITEM col-1"))).toContain("15usc1692g: 15 U.S.C. § 1692g(a)-(b)");
  });

  const allowed = allowedCitationsByItem(items);
  const item = (o: object) => ({ itemId: "co-1", strategy: "factual", basis: "confirmed", disputedFact: "Balance should be $0",
    citationIds: ["15usc1681i-a1"], citationReasons: { "15usc1681i-a1": "Equifax must reinvestigate the disputed balance." },
    evidenceRefs: ["ev1"], missingEvidence: [], requestedOutcome: "Correct the balance to $0.", priority: "high", ...o });
  const run = (...its: object[]) => validateStrategyOutput(JSON.stringify({ items: its, gaps: [] }), allowed);

  it("accepts picks inside the item's allow-list", () => {
    expect(run(item({})).ok).toBe(true);
  });
  it("rejects a law that doesn't fit the account type, e.g. FDCPA on a bureau charge-off", () => {
    const r = run(item({ citationIds: ["15usc1692g"], citationReasons: { "15usc1692g": "x" } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems.map((p) => p.code)).toContain("citation_not_for_account_type");
  });
  it("requires a plain-language reason for each law", () => {
    const r = run(item({ citationReasons: {} }));
    expect(!r.ok && r.problems[0]!.code).toBe("citation_unexplained");
  });
  it("rejects malformed output, unknown items and accurate-negative disputes", () => {
    expect(validateStrategyOutput("not json", allowed).ok).toBe(false);
    expect(validateStrategyOutput(JSON.stringify({ items: [{ itemId: "co-1" }] }), allowed).ok).toBe(false);
    const r = run(item({ itemId: "ghost" }), item({ basis: "accurate_negative" }));
    expect(!r.ok && r.problems.map((p) => p.code)).toEqual(["unknown_item", "accurate_negative"]);
  });
  it("QC re-checks the same allow-list on the letter", () => {
    const r = runQc({ recipientId: "c", recipientAddress: "a", body: "", claims: [{ text: "x", basis: "confirmed", evidenceIds: [], citationIds: ["15usc1692g"], allowedCitationIds: [...allowed.get("co-1")!] }] },
      { recipients: [], legalLibrary: [], evidence: [], consumerAuthorizationOnFile: true });
    expect(r.findings.map((f) => f.code)).toContain("citation_not_for_account_type");
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { accountTypeCeiling } from "@/server/legal/selection";
import { STARTING_POINTS } from "@/server/legal/library";

describe("database account-type map matches the code", () => {
  it("seed equals accountTypeCeiling for every type (rerun npm run legal:seed-account-types if this fails)", () => {
    const sql = readFileSync(path.join(import.meta.dirname, "../supabase/seed/20_account_type_citations.sql"), "utf8");
    const seeded = [...sql.matchAll(/\('([a-z_]+)', '([^']+)'\)/g)].map((m) => `${m[1]}|${m[2]}`).sort();
    const code = (Object.keys(STARTING_POINTS) as AccountType[]).flatMap((t) => accountTypeCeiling(t).map((id) => `${t}|${id}`)).sort();
    expect(seeded).toEqual(code);
  });
  it("every per-item selection stays inside its account type's ceiling", () => {
    for (const t of Object.keys(STARTING_POINTS) as AccountType[]) {
      const ceiling = new Set(accountTypeCeiling(t));
      for (const r of ["cra", "debt_collector", "secondary_bureau"] as const)
        for (const id of applicableCitations({ accountType: t, recipientType: r, round: 3, identityTheftDocumented: true, validationEligible: true, priorResult: "verified_unresolved" }).citations.map((c) => c.id))
          expect(ceiling.has(id), `${t}/${r}/${id}`).toBe(true);
    }
  });
});
