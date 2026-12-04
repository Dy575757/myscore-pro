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
