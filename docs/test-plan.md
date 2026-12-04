# Test plan

| Layer | Tool | What | Where | Runs |
|-------|------|------|-------|------|
| Unit | Vitest | Env/demo guard, masking, identifier insertion, QC rules, workflow gates, protocol loader, webhooks, themes/contrast | `tests/*.test.ts` | every commit |
| DB acceptance | psql | RLS isolation, seats/capacity, consent gate, approval binding, wallet flows, append-only, webhook dedupe | `supabase/tests/10_acceptance.sql` via `npm run test:db` | every commit |
| Concurrency | Vitest + pg | Racing reservations, same-key retries, duplicate settles, reconciliation | `tests/db/` via `npm run test:concurrency` | every commit |
| Integration | Vitest + local Supabase | Server actions end-to-end with real Auth JWTs, storage policies, outbox worker | planned M1–M2 | every PR |
| E2E | Playwright | Each role's golden path in demo mode; all 12 themes | planned M2 | every PR |
| Accessibility | axe + Playwright | WCAG 2.2 AA on every page × theme; reduced motion | planned M2 | every PR |
| AI factual/legal evals | Fixture reports + expected findings | Grounds selection, no unsupported claims, correct law per recipient, no identifier leakage, prompt-injection fixtures | planned M3 | protocol change + nightly |
| Billing | Stripe test mode | Subscriptions, proration, grandfathering, webhooks | planned M2 (after approval) | every PR |
| Load | k6 | Report import, letter generation queue, dashboard queries at Enterprise scale | planned M6 | pre-release |
| Recovery | Runbook | PITR restore to staging, RTO/RPO measured | planned M6 | quarterly |
| Security | External firm | Independent pen test | M6 | before launch |
| Regression | All of the above | CI gate | — | every PR |

**Current results (2026-12-04):** 47/47 unit tests, 61/61 SQL acceptance assertions, 4/4 concurrency tests
(stable over 5 consecutive runs), `tsc --noEmit` clean, `next build` succeeds.
No CI is configured yet (needs the High Rise GitHub org).
