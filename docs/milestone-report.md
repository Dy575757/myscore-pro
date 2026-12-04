# Milestone report — M0 planning + M1 foundation (first slice)

**Date:** 2026-12-04 · **Environment:** local only. Nothing has been deployed, no real data used, no provider called.

## Changed files
- `docs/`: requirements traceability (≈110 requirements across all 19 steps), 6 ADRs, schema, threat model (22 threats),
  test plan, backlog, open questions, demo screenshot
- `supabase/migrations/20261204000001_foundation.sql`: foundation schema, RLS, wallet and approval logic
- `supabase/tests/`: Supabase shim (local only) + SQL acceptance suite; `scripts/test-db.sh`
- `src/lib`: env/demo guard, masking, brand, themes · `src/server`: provider contracts + mocks + registry, webhooks,
  QC gate, identifier insertion, case-stage gates, AI protocol loader · `src/app`: demo shell
- `tests/`: unit suites + `tests/db/wallet-concurrency.test.ts`

## Migrations
1. `20261204000001_foundation.sql`: 22 tables, all with RLS enabled. Applied cleanly to Postgres 16 with the shim.
   **Not yet applied to Supabase** (no project exists yet).

## Tests (actually run)
| Suite | Result |
|-------|--------|
| Unit (Vitest) | 47 / 47 pass |
| SQL acceptance | 61 / 61 assertions pass |
| Wallet concurrency (real Postgres, 25 connections) | 4 / 4 pass, 5 consecutive runs |
| `tsc --noEmit` | clean |
| `next build` | succeeds; home page renders with 0 console errors |

## Blueprint acceptance criteria
| Criterion | Proof |
|-----------|-------|
| Cross-tenant reads fail | SQL suite: owner C sees 0 company-A rows; inserts into another tenant rejected by RLS; composite FK blocks cross-tenant references |
| Duplicate webhook cannot double charge | `webhook_events` PK; `handleWebhook` unit test; 10 concurrent duplicate settles → 1 ledger entry |
| Edited letters invalidate approval | Body or recipient edit → approval invalidated, letter back to draft; mailed letters immutable |
| Missing consent blocks import | Insert into `reports` rejected without active `report_import` consent, and again after revocation |
| Insufficient credits block mail | `mail_reserve` raises `insufficient_credits`; 20 racing $2.50 reservations on $10 → exactly 4 |
| Demo cannot call live endpoints | Demo mode refuses all providers even with approval + keys |

## Blockers (detail in open-questions.md)
V2.3 protocol text · counsel-approved legal library and templates · monitoring, mail, IDV, e-sign provider
contracts · Stripe/Anthropic accounts · High Rise GitHub/Supabase/Vercel ownership · logo files.

## Known gaps / next up
Auth + MFA, server authorization layer and audit writer, outbox worker, storage policies, vault-backed identifiers,
synthetic seed data, CI. Postage figures in the mock are the blueprint's illustrative numbers and are labelled that way.

---

# Update — Master AI Protocol V2.3 integrated (2026-12-04)

## Changed files
- `protocols/manifest.json` (hash only; text git-ignored), `scripts/protocol-extract.sh`, `scripts/protocol-verify.ts`
- `src/server/legal/library.ts`: 30 provisions from V2.3 §§05/10/11 + account-type starting points
- `src/server/qc/index.ts`: V2.3 letter-structure, classification, statute-gate and repeat-dispute rules
- `src/server/tracker/`: status rules, deadline engine, packet readiness and file names
- `src/server/ai/`: file-backed protocol source, stage prompt builder + draft platform adapter
- `src/server/letters/identifiers.ts`: `[XXX-XX-XXXX]` support, offline vs secure-insert modes
- `supabase/migrations/20261204000002_protocol_v23_tracker.sql`: `legal_citations`, `dispute_items`, `dispute_item_events`, portal view
- Docs: `protocol-v2.3-mapping.md`, ADR 0007, updates to traceability, open questions, test plan

## Tests (actually run)
| Suite | Result |
|-------|--------|
| Unit | 80 / 80 |
| SQL (2 suites) | 87 / 87 assertions; runner now fails if any suite fails (checked by breaking one on purpose) |
| Concurrency | 4 / 4 |
| `tsc`, `next build` | clean |
| Protocol hash check (`npm run protocol:verify`) | OK |

## Still blocked
Activation sign-off for V2.3 and the adapter · counsel verification/approval of the 30 provisions · live AI account ·
the V1–V6 decisions in open-questions.md.

---

# Update — owner decisions applied (2026-12-04)

| Decision | Change |
|----------|--------|
| 1. V2.3 colours | Signature theme and brand tokens now #123D32 / #D6BA79 (AA contrast re-checked: lowest 6.4:1) |
| 2. Blueprint SSN method | Server inserts the SSN from the vault at render time by default; missing value blocks rendering |
| 3. Adapter approved | Adapter v1.0.0 and V2.3 recorded as approved; the adapter's hash is pinned by a test |
| 4. § 1022.43 fixed | Bureau-only routing, furnisher-direct disputes blocked in QC and the database, direct-dispute provisions uncitable (ADR 0008) |
| 5. Automated statute checks | Verifier checks 30/30 provisions against USC (current through Pub. L. 119-149) and eCFR (as of 2026-12-02) |

The verifier caught its own first mistake: on § 1681c-1, whose subsections OLRC doesn't tag, a naive search matched
a clause "(i) In general" instead of subsection (i) "National security freeze". It now matches by indent level, and a
test covers that trap.

## Tests (actually run)
Unit 95/95 · SQL 94/94 across 2 suites · concurrency 4/4 · `tsc` clean · build OK · live statute verification 30/30.

## Environment change
Allowed uscode.house.gov and www.ecfr.gov on your Default cloud environment, which the statute check needs.

---

# Update — C1: laws approved with each letter (2026-12-04)
- Migration `20261204000004_letter_approval_covers_laws.sql`: drops the separate library approval. The letter's final
  approval checks that every cited law is verified, applicable and unrestricted, then stores a `citation_snapshot` of
  law → text hash. A change to a cited law's text, or to the letter's citations, voids the approval and returns the letter to draft.
- QC no longer needs a counsel flag: an unknown provision blocks (`unknown_citation`), and an unverified one blocks (`unverified_citation`).
- ADR 0009 records the decision and the accepted risk.

Tests (actually run): unit 95/95 · SQL 100/100 · concurrency 4/4 · `tsc` clean · build OK.

---

# Update — laws applied per negative-account type (2026-12-04)
- `src/server/legal/selection.ts` picks each item's applicable laws from account type, recipient, round and facts.
- `src/server/ai/prompt.ts` lists those laws per item. `src/server/ai/output.ts` validates the model's JSON and
  rejects any law outside the item's list, or any law without a reason.
- QC rule `citation_not_for_account_type`. Migration `20261204000005_account_type_laws.sql` adds
  `account_type_citations` (seeded from the same code) and an item-type check.
- A test that compares the database map with the code caught a real mismatch (reinsertion items in later rounds);
  both now come from one function.

Tests (actually run): unit 113/113 · SQL 108/108 · concurrency 4/4 · `tsc` clean · build OK.

---

# Milestone — sign-in, permissions, audit and the five-stage agent workspace (2026-12-04)

You can now sign in and work a whole case on the mock AI with synthetic data.

## What works
- **Two-step sign-in** for every account (`/login` → `/login/verify`). Codes follow RFC 6238, work once, and lock
  after 5 wrong tries. Staff pages require the second step. Demo-only helpers: pick a demo account; see the current code.
- **Permissions on every action.** Pages and server actions re-check the user; the database re-checks with row-level
  security, stage gates and approval rules. An unassigned agent gets "not found" for another agent's case.
- **Audit log** (`/agent/audit-log`, company owner): sign-ins, failed codes, every stage change, approval and tracker entry.
- **Agent workspace** (`/agent/cases/[id]`), the five V2.3 stages:
  1. Report audit: the mock AI classifies each negative item (confirmed / suspected / insufficient).
  2. Intake: the client's answer per item, plus identity, authorization and review confirmations.
  3. Strategy: per-item plan, laws chosen from the account-type list, each with a plain reason; human approval bound to the exact strategy.
  4. Letters: one per bureau, independent QC, editable (an edit re-runs QC and withdraws approval), final human approval.
  5. Tracker: actual sent date and method (confirmed by the agent), receipt date, deadline from receipt, results with evidence.
- **Consumer portal** (`/portal`): the client's own scores and dispute progress, no internal notes.

## Migrations
- `20261204000006_agent_workspace.sql`: report accounts, audit findings, intake, strategies, recipient directory,
  sign-in factors; strategy approvals; `case_stage_guard`; tracker submission guard; column-level write grants.
- `20261204000007_audit_writer_letter_qc.sql`: `app.audit()`, letter QC results/recipient/round, colleague names.

## Tests (actually run)
Unit 127/127 · SQL 143/143 across 3 suites · concurrency 4/4 · `tsc` clean · build OK ·
end-to-end click-through `tests/e2e/agent-flow.mjs` passed (17 checks, real browser against the built app and local Postgres).

## How to run it locally
```
PSQL="sudo -u postgres psql" npm run db:setup -- --demo
npm run build && APP_MODE=demo DATABASE_URL=postgres://postgres:postgres@localhost:5432/msp_dev npm start
```
Then open `/login`, choose "Casey Brooks (credit agent)", enter the code shown, and open Jordan Sample's case.

## Honest limits
- The AI is a **mock**: fixed rules, not a model. Its output is labelled as such everywhere it appears.
- The recipient addresses are **demo values** and are marked unverified; they must be checked before any real mailing.
- The first sign-in factor is a demo account picker. Production needs Supabase Auth connected (credentials needed).
- The AI pipeline refuses to run unless the approved V2.3 text is present on the server (`protocols/`, git-ignored);
  a fresh clone without it shows a clear "protocol unavailable" error rather than running without the protocol.
- Mail sending, PDFs and identifier insertion at print time are not wired into the workspace yet (backlog).

## Update — futuristic dashboard look (2026-12-04)
- New sidebar shell with neon-emerald glow and glass panels across the agent workspace.
- New `/agent` dashboard: active cases, items in dispute, letters awaiting approval, deletions; items sent per day
  (30 days, hover for values, table view); average score by bureau; items by status; case pipeline. Every figure is
  read from the database as the signed-in user, so an agent sees only their own cases' numbers. No placeholder data.
- Case list moved to `/agent/cases`. Screens in `docs/screens/*.jpg`. E2E click-through passes.
