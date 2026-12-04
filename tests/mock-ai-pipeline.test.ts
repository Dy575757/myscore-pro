import { describe, expect, it } from "vitest";
import { validateStrategyOutput } from "@/server/ai/output";
import { allowedCitationsByItem, buildStageRequest } from "@/server/ai/prompt";
import { PROTOCOL_LIBRARY, type AccountType } from "@/server/legal/library";
import { mockDisputeAi, parseApprovedCitations } from "@/server/providers/mock-dispute-ai";
import { runQc, type QcContext } from "@/server/qc";

/**
 * Runs the mock AI through the same request builder, output validator and QC the app uses, with
 * the demo report. Proves the demo letters are QC-clean and cite only laws allowed per account type.
 * (The mock is not a model; this tests the pipeline, not legal quality.)
 */
const protocol = { version: "2.3.0", text: "(protocol text not needed by the mock)" };
const accounts = [
  { itemId: "a-coll", accountType: "collection", bureau: "equifax", creditor: "Northwind Collections", ref: "••••4821", status: "Collection — open", balanceCents: 84200, firstDelinquency: "2023-05-10", remarks: null },
  { itemId: "a-co", accountType: "charge_off", bureau: "experian", creditor: "Harbor Bank", ref: "••••1190", status: "Charged off — paid in full", balanceCents: 125000, firstDelinquency: "2024-02-15", remarks: null },
  { itemId: "a-old", accountType: "obsolete", bureau: "equifax", creditor: "Old Mill Recovery", ref: "••••3307", status: "Collection — open", balanceCents: 41000, firstDelinquency: "2019-03-01", remarks: null },
  { itemId: "a-late", accountType: "late_payment", bureau: "transunion", creditor: "Summit Auto Finance", ref: "••••7733", status: "Current — was 30 days late", balanceCents: 1120000, firstDelinquency: null, remarks: null },
  { itemId: "a-inq", accountType: "inquiry", bureau: "experian", creditor: "Brightline Telecom", ref: "inquiry", status: "Hard inquiry", balanceCents: null, firstDelinquency: null, remarks: null },
];
const intake: Record<string, string> = { "a-coll": "not_recognized", "a-co": "disputes", "a-old": "disputes", "a-late": "agrees", "a-inq": "unknown" };
const ADDRESSES: Record<string, { name: string; address: string }> = {
  equifax: { name: "Equifax Information Services LLC", address: "P.O. Box 740256, Atlanta, GA 30374" },
  experian: { name: "Experian", address: "P.O. Box 4500, Allen, TX 75013" },
};

async function run() {
  const audit = JSON.parse((await mockDisputeAi.complete({ maxTokens: 1, system: "",
    prompt: buildStageRequest(protocol, { stage: "audit", round: 1, caseData: JSON.stringify({ asOf: "2026-12-04", accounts }) }).prompt })).text);
  const findings = new Map<string, { basis: string; issue: string; priority: string }>(audit.findings.map((f: any) => [f.accountId, f]));
  const disputed = accounts.filter((a) => intake[a.itemId] !== "agrees");
  const items = disputed.map((a) => ({ itemId: a.itemId, facts: { accountType: a.accountType as AccountType, recipientType: "cra" as const, round: 1 } }));
  const caseData = JSON.stringify({ round: 1, items: disputed.map((a) => ({ ...a, answer: intake[a.itemId], explanation: null, finding: findings.get(a.itemId) })) });
  const req = buildStageRequest(protocol, { stage: "strategy", round: 1, caseData, items });
  const raw = (await mockDisputeAi.complete({ ...req, maxTokens: 1 })).text;
  return { audit, findings, items, req, raw };
}

describe("mock AI through the real pipeline", () => {
  it("audit flags the obsolete account and the paid-with-balance charge-off as confirmed", async () => {
    const { findings } = await run();
    expect(findings.get("a-old")?.basis).toBe("confirmed");
    expect(findings.get("a-co")?.basis).toBe("confirmed");
    expect(findings.get("a-coll")?.basis).toBe("suspected");
  });

  it("strategy passes output validation and omits the item the consumer agrees is accurate", async () => {
    const { raw, items } = await run();
    const v = validateStrategyOutput(raw, allowedCitationsByItem(items));
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.value.items.map((i) => i.itemId).sort()).toEqual(["a-co", "a-coll", "a-inq", "a-old"]);
    expect(v.value.items.find((i) => i.itemId === "a-inq")).toMatchObject({ basis: "insufficient", strategy: "information_request" });
    expect(v.value.items.find((i) => i.itemId === "a-old")).toMatchObject({ strategy: "obsolescence" });
    expect(v.value.items.find((i) => i.itemId === "a-old")!.citationIds).toContain("15usc1681c-a");
  });

  it("only uses citations listed for each item in the request", async () => {
    const { raw, req } = await run();
    const listed = parseApprovedCitations(req.prompt);
    for (const it of JSON.parse(raw).items) for (const cid of it.citationIds) expect(listed.get(it.itemId)?.has(cid)).toBe(true);
  });

  it("drafts bureau letters that pass every blocking QC rule", async () => {
    const { raw, items } = await run();
    const strategy = JSON.parse(raw) as { items: any[] };
    const byBureau = new Map<string, any[]>();
    for (const it of strategy.items) {
      const a = accounts.find((x) => x.itemId === it.itemId)!;
      byBureau.set(a.bureau, [...(byBureau.get(a.bureau) ?? []), { it, a }]);
    }
    const caseData = { date: "December 4, 2026", letters: [...byBureau].map(([b, xs]) => ({
      recipientId: b, recipientName: ADDRESSES[b]!.name, recipientAddress: ADDRESSES[b]!.address,
      items: xs.map(({ it, a }) => ({ itemId: it.itemId, creditor: a.creditor, ref: a.ref, accountType: a.accountType, disputedFact: it.disputedFact,
        citations: it.citationIds.map((id: string) => ({ id, reason: it.citationReasons[id] })) })) })) };
    const req = buildStageRequest(protocol, { stage: "letters", round: 1, caseData: JSON.stringify(caseData), items, approvedStrategy: raw });
    const out = JSON.parse((await mockDisputeAi.complete({ ...req, maxTokens: 1 })).text) as { letters: { recipientId: string; itemIds: string[]; body: string }[] };
    expect(out.letters).toHaveLength(2);

    const ctx: QcContext = {
      recipients: Object.entries(ADDRESSES).map(([id, r]) => ({ id, ...r, type: "cra" as const })),
      legalLibrary: [...PROTOCOL_LIBRARY],
      evidence: accounts.map((a) => ({ id: `report:${a.itemId}`, kind: "report_line" as const })),
      consumerAuthorizationOnFile: true,
    };
    const allowed = allowedCitationsByItem(items);
    for (const l of out.letters) {
      const claims = l.itemIds.map((id) => {
        const it = strategy.items.find((x) => x.itemId === id)!;
        return { text: it.disputedFact, basis: it.basis, evidenceIds: it.evidenceRefs, citationIds: it.citationIds,
          informationRequest: it.strategy === "information_request", allowedCitationIds: [...allowed.get(id)!] };
      });
      const qc = runQc({ recipientId: l.recipientId, recipientAddress: ADDRESSES[l.recipientId]!.address, body: l.body, claims }, ctx);
      expect(qc.findings.filter((f) => f.severity === "block")).toEqual([]);
      expect(l.body).toContain("[XXX-XX-XXXX]");
      expect(l.body.trimEnd().endsWith("Sincerely,\n\n{{FULL_NAME}}")).toBe(true);
    }
  });
});
