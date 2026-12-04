# ADR 0008 — Bureau-only dispute routing and automated statute verification

**Status:** Accepted (owner decisions 2026-12-04) · **Date:** 2026-12-04

## Bureau-only routing
12 CFR § 1022.43(b)(1)(iii) lets a furnisher skip investigating a direct dispute that a credit repair organization
prepared, submitted, or supplied the form for. MyScorePro prepares every letter, so furnisher-direct disputes would
be ineffective. Decision:
- `routeIssue` sends account disputes only to the reporting bureaus. The bureau's § 1681i(a)(2) notice obliges the
  furnisher to investigate under § 1681s-2(b), which the CRO exception does not cover.
- Collector validation requests under § 1692g (FDCPA) stay available. They are not furnisher direct disputes.
- `dispute_items` rejects `recipient_type = 'furnisher'`. QC blocks furnisher recipients. § 1681s-2(a)(8) and
  12 CFR § 1022.43 are flagged `cro_restricted` and can never be cited.
- Furnisher-duty provisions remain in the library for analysis and the agent guide, but aren't citable in letters.
- Goodwill requests (V2.3 §05, for accurate lates) aren't disputes and are out of scope for this rule.

## Automated statute verification
- `scripts/legal-verify.ts` downloads the current OLRC Title 15 USLM XML release point and eCFR Title 12 sections. For
  each provision it confirms the section and every cited subdivision exist and aren't repealed. It records the source
  URL, currency point, date and a SHA-256 of the provision's text (editorial notes excluded).
- Its output is `src/server/legal/verifications.json` (read by the library) and `supabase/seed/legal_citations.sql`
  (upsert). If the text hash changes, letter approvals that cited the provision are voided (ADR 0009).
- Where OLRC hasn't tagged a section's subsections (e.g. § 1681c-1), the verifier finds the subsection by walking the
  top-level markers at the "(a)" indent level, and records that it did so.
- Verification confirms the text is current. It doesn't decide whether a provision fits a case; that stays with
  strategy, QC and the agent, whose letter approval also approves the cited laws (ADR 0009).
- Run it on a schedule (weekly proposed) and before each release; it needs network access to uscode.house.gov and www.ecfr.gov.
