import { z } from "zod";

/**
 * Validates the model's strategy/letter JSON before anything is stored or shown for approval.
 * Every citation the model picks must be in the code-computed allow-list for that item's
 * account type and recipient (owner decision 2026-12-04). Anything else is rejected, not repaired.
 */
export const StrategyItem = z.object({
  itemId: z.string().min(1),
  strategy: z.enum(["verification_first", "ownership", "factual", "hybrid", "obsolescence", "repossession",
                    "investigation_challenge", "escalation", "information_request"]),
  basis: z.enum(["confirmed", "suspected", "accurate_negative", "insufficient"]),
  disputedFact: z.string().min(1),
  citationIds: z.array(z.string()),
  citationReasons: z.record(z.string(), z.string().min(1)), // why each law applies, in plain language (V2.3 §05)
  evidenceRefs: z.array(z.string()),
  missingEvidence: z.array(z.string()),
  requestedOutcome: z.string().min(1),
  priority: z.enum(["high", "moderate", "low"]),
});

export const StrategyOutput = z.object({
  items: z.array(StrategyItem),
  gaps: z.array(z.string()).default([]),
});
export type StrategyOutput = z.infer<typeof StrategyOutput>;

export type OutputProblem = { itemId?: string; code: string; message: string };

export function validateStrategyOutput(raw: string, allowed: Map<string, Set<string>>):
  { ok: true; value: StrategyOutput } | { ok: false; problems: OutputProblem[] } {
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return { ok: false, problems: [{ code: "not_json", message: "Model output is not JSON." }] }; }
  const parsed = StrategyOutput.safeParse(json);
  if (!parsed.success) return { ok: false, problems: [{ code: "schema", message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }] };

  const problems: OutputProblem[] = [];
  const seen = new Set<string>();
  for (const item of parsed.data.items) {
    const allow = allowed.get(item.itemId);
    if (!allow) { problems.push({ itemId: item.itemId, code: "unknown_item", message: "Item was not in the request." }); continue; }
    if (seen.has(item.itemId)) problems.push({ itemId: item.itemId, code: "duplicate_item", message: "Item appears twice." });
    seen.add(item.itemId);
    for (const id of item.citationIds) {
      if (!allow.has(id)) problems.push({ itemId: item.itemId, code: "citation_not_for_account_type", message: `${id} is not an applicable law for this item's account type and recipient.` });
      if (!item.citationReasons[id]) problems.push({ itemId: item.itemId, code: "citation_unexplained", message: `${id} has no plain-language reason (V2.3 §05).` });
    }
    if (item.basis === "accurate_negative") problems.push({ itemId: item.itemId, code: "accurate_negative", message: "Accurate negative information is not a dispute target." });
    if (item.basis === "insufficient" && item.strategy !== "information_request")
      problems.push({ itemId: item.itemId, code: "insufficient_needs_information_request", message: "Insufficient information calls for an information request." });
  }
  return problems.length ? { ok: false, problems } : { ok: true, value: parsed.data };
}
