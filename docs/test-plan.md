# Test plan

| Layer | Tool | What | Where | Runs |
|-------|------|------|-------|------|
| Unit | Vitest | Env/demo guard, masking, identifier insertion, QC rules, workflow gates, protocol loader, webhooks, themes/contrast | `tests/*.test.ts` | every commit |
| DB acceptance | psql | RLS isolation, seats/capacity, consent gate, approval binding, wallet flows, append-only, webhook dedupe; V2.3 tracker and statute gate | `supabase/tests/10_acceptance.sql`, `20_tracker.sql` via `npm run test:db` | every commit |
| Concurrency | Vitest + pg | Racing reservations, same-key retries, duplicate settles, reconciliation | `tests/db/` via `npm run test:concurrency` | every commit |
| Statute verification | `npm run legal:verify` | Each library provision exists, unrepealed, in current OLRC/eCFR text; hash change voids letter approvals that cited the law | `scripts/legal-verify.ts` | weekly + release |
| Integration | Vitest + local Supabase | Server actions end-to-end with real Auth JWTs, storage policies, outbox worker | planned M1–M2 | every PR |
| E2E | Playwright | Each role's golden path in demo mode; all 12 themes | planned M2 | every PR |
| Accessibility | axe + Playwright | WCAG 2.2 AA on every page × theme; reduced motion | planned M2 | every PR |
| AI factual/legal evals | Fixture reports + expected findings | Grounds selection, no unsupported claims, correct law per recipient, no identifier leakage, prompt-injection fixtures | planned M3 | protocol change + nightly |
| Billing | Stripe test mode | Subscriptions, proration, grandfathering, webhooks | planned M2 (after approval) | every PR |
| Load | k6 | Report import, letter generation queue, dashboard queries at Enterprise scale | planned M6 | pre-release |
| Recovery | Runbook | PITR restore to staging, RTO/RPO measured | planned M6 | quarterly |
| Security | External firm | Independent pen test | M6 | before launch |
| Regression | All of the above | CI gate | — | every PR |

**Current results (2026-12-04, after owner decisions):** 113/113 unit tests, 108/108 SQL assertions across 2 suites,
4/4 concurrency tests, 30/30 provisions verified live against official text, `tsc --noEmit` clean, `next build` succeeds.
No CI is configured yet (needs the High Rise GitHub org).

## Agent workspace and sign-in (added 2026-12-04)
| Area | Test | How to run |
|------|------|-----------|
| TOTP | RFC 4226/6238 vectors, single use, drift, malformed codes | `npm test` (`tests/auth.test.ts`) |
| Session | Tamper (aal1→aal2), wrong secret, expiry | `npm test` |
| Mock AI pipeline | Audit → strategy → letters through the real request builder, validator and QC; letters pass QC | `npm test` (`tests/mock-ai-pipeline.test.ts`) |
| DB gates | Stage order and preconditions, strategy hash binding, column-level writes, forged confirmation, audit actor | `npm run test:db` (`30_agent_workspace.sql`) |
| End to end | Sign-in (wrong code refused), all five stages, QC block on edit, unassigned agent 404, consumer portal, owner audit log | `npm run db:setup -- --demo`, start app, `BASE_URL=… npm run e2e` |
