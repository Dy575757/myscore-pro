# ADR 0010 — Laws applied per negative-account type

**Status:** Accepted (owner decision 2026-12-04) · **Date:** 2026-12-04

## Decision
The AI applies the specific laws for each type of negative account. Code decides which laws are *available*
for each dispute item; the AI chooses among them based on the facts, and must explain each choice.

1. **Selection** (`src/server/legal/selection.ts`, `applicableCitations`). It starts from V2.3 §05's
   account-specific starting points. Where V2.3 cites "§ 1681i" generally, it adds the reinvestigation duties
   (a)(1), (a)(4) and (a)(5)(A). It then applies the §09 round rules: (a)(7) procedure description after a
   verified result, and (a)(5)(B) after reinsertion. Finally it filters by:
   - recipient type (bureau, collector, secondary bureau);
   - verification against official text;
   - 12 CFR § 1022.43 restrictions;
   - documented identity theft, for §§ 1681c-1 and 1681c-2;
   - a timely validation dispute, for § 1692g and 12 CFR § 1006.34.
2. **Prompt.** Each item's allowed laws are listed under that item inside `<approved_citations>`. The approved
   platform adapter is unchanged (hash still matches).
3. **Output check** (`src/server/ai/output.ts`). The model's strategy JSON is schema-checked. Any law outside the
   item's list, or without a plain-language reason (V2.3 §05), rejects the output. Output is never auto-repaired.
4. **QC** blocks `citation_not_for_account_type` on letters.
5. **Database.** `account_type_citations` (generated from the same code) is the outer bound per account type;
   `dispute_items.item_type` is restricted to the known types.
6. **Human approval** stays: the agent approves the strategy and each final letter, and that approval covers the
   laws cited (ADR 0009). Owner confirmed 2026-12-04.

## Example (round 1, to a bureau)
| Account type | Laws offered |
|---|---|
| Collection | 15 U.S.C. §§ 1681e(b), 1681i(a)(1), (a)(4), (a)(5)(A) |
| Collection → collector (timely validation) | §§ 1692e(2)(A), 1692e(8), 1692f(1), 1692g(a)-(b); 12 CFR §§ 1006.30, 1006.34, 1006.38 |
| Charge-off | §§ 1681c(c), 1681e(b), 1681i(a)(1), (a)(4), (a)(5)(A) |
| Obsolete / re-aged | §§ 1681c(a), 1681c(c), 1681i(a)(1), (a)(4), (a)(5)(A) |
| Inquiry | §§ 1681b, 1681i(a)(1), (a)(4), (a)(5)(A) |
| Identity theft (documented only) | §§ 1681c-1, 1681c-2 |

## Gaps
- V2.3 §05 also mentions servicing, bankruptcy and state rules for student loans, repossessions and bankruptcies.
  None of these are in the library yet, so those types get only the federal FCRA provisions above.
- Furnisher-duty provisions (§ 1681s-2) stay out of letters because disputes go through the bureaus (ADR 0008).
