# Implementation backlog

Ordered by milestone. Each item lists requirement IDs (see [requirements-traceability.md](requirements-traceability.md)).
✅ done · 🟡 scaffolded · ⛔ blocked (see [open-questions.md](open-questions.md))

## M1 Foundation (weeks 1–3)
- ✅ Schema, RLS, composite tenant keys, seats/capacity, consent gate, approval binding, wallet functions, append-only ledgers, webhook dedupe, outbox table — AR-2, AR-3, RO-*, IC-1…5
- ✅ Demo guard + provider registry with mocks — TD-2, IC-6, MO-2
- ✅ QC gate, identifier insertion, masking, workflow gates, protocol loader — AI-5, AI-7, AG-4, AG-1, SA-4
- ✅ Theme presets with contrast tests — WL-2, WL-3
- 🟡 Next.js shell, brand tokens, demo home — AR-1, BR-1–3
- ⛔ GitHub org + CI (unit, SQL, concurrency, build, secret scan) — Q8
- Supabase Auth: email + mandatory TOTP/WebAuthn for staff; consumer magic link — SC-2
- Server authorization layer (`requireRole`, audit writer) for server actions — AR-2, RO-6
- Outbox worker (Vercel cron / Supabase queue) with retry + dead letter — AR-3
- Private storage buckets + tenant storage policies + signed URLs — SC-3
- Vault-backed SSN/DOB storage; `ssn_vault_ref` resolution — SC-1
- Synthetic seed for all roles and themes — TD-2

## M2 Dashboards (4–7)
- Super admin: tenants, subscriptions, overrides, grandfathering, promos, MRR/ARR — SA-1, SA-2, PR-3
- Support access grants (time-boxed, audited) — SA-3
- Company dashboard views; assignment (manual, round-robin, workload); archive; exports — CD-1, CD-3, CD-4
- Fee ledger states and reporting; compensation plans, ledger, simulator, payroll export — CD-5, CO-*
- Entitlements per tier; Stripe subscriptions (test mode) ⛔ Q6 — PR-4, SC-5
- E2E + axe suites

## M3 AI (8–11)
- ⛔ Load V2.3 protocol — Q1
- Report parser (provider format ⛔ Q4) + manual upload; history comparison; suspected vs confirmed — AI-2
- Strategy generation + agent approval; letter generation; QC; final approval — AI-3, AI-4, AI-6
- ✅ Legal library verified against official text (automated); laws approved with each letter — Q2, C1
- Response analysis; no auto-repeat — AI-8
- AI eval suite incl. prompt-injection fixtures; cost tracking — AI-11
- Modes: guided / assisted (default) / advanced — AI-10

## M4 Portal & mail (12–15)
- ⛔ Enrollment, IDV, disclosures, e-sign, cancellation period — Q3, Q10
- Scores, progress, messages, notifications, journey report — CP-3, CP-4
- ⛔ Live mail adapter — Q5; wallet top-up packages, auto top-up, spend limits — ML-4
- Deadline engine by procedure/receipt — ML-6; privacy requests — SC-4

## M5 Expansion (16–19)
- Bureau licensing, invitations, provisioning, pooled capacity, transfers — SB-*
- White-label studio, custom domains (DNS verification) — WL-1
- Academy LMS + exams — AC-*; monitoring product — MO-1, MO-5

## M6–M8 Validation, beta, launch
- Load, recovery drill, pen test, SOC 2 readiness — SC-6, SC-7
- GTP beta → external beta → founding partners — TD-4
- Release checklist — TD-5

## Later phases (blueprint §17)
P2 funding/rebuilding · P3 auto/student/financial education · P4 tax/accounting/native apps.
