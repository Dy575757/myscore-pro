# Requirements traceability matrix

Source: *MyScorePro Master Development Blueprint* (19 steps + implementation contracts).
Each blueprint step is broken into atomic requirements. Every requirement maps to a
milestone (M#), the component that owns it, the verification that proves it, and a status.

Status values: `planned` · `scaffolded` (structure + mocks exist) · `done` (implemented and tested) ·
`blocked` (needs owner input; see [open-questions.md](open-questions.md)).

Milestones follow blueprint §19 (illustrative weeks):
M0 planning · M1 foundation (wk 1–3) · M2 dashboards (4–7) · M3 AI (8–11) · M4 portal/mail (12–15) ·
M5 expansion (16–19) · M6 validation (20–23) · M7 beta (24–27) · M8 launch (28+).

| ID | Requirement | M | Component | Verification | Status |
|----|-------------|---|-----------|--------------|--------|
| **01 Brand** |
| BR-1 | "MyScorePro — Powered by High Rise" lockup; tagline "Smarter Credit. Stronger Business." | M1 | `src/lib/brand.ts`, layout | Visual review | scaffolded |
| BR-2 | Palette: Evergreen #123D32, Gold #D6BA79 (V2.3 palette, owner decision 2026-12-04; supersedes blueprint #09271D/#D9BD80), obsidian, platinum, luminous emerald as design tokens | M1 | `src/app/globals.css` | Contrast check (WCAG AA) in test plan | scaffolded |
| BR-3 | Glass cards, animated gauges, restrained motion honoring `prefers-reduced-motion` | M2 | UI kit | a11y E2E | scaffolded |
| BR-4 | Use only owner-supplied logo; no trademark claims | M1 | assets | Review | blocked (logo asset) |
| **02 Business model** |
| BM-1 | Multi-tenant B2B: tax cos, credit agencies, independent agents, service bureaus | M1 | `tenants.kind` | Schema test | scaffolded |
| BM-2 | Consumer fees ledgered separately from SaaS revenue | M2 | `consumer_fee_ledger` vs `subscriptions` | Unit | planned |
| BM-3 | Companies pay own agents; prepay mailing | M2/M4 | compensation, wallet | Unit | planned |
| BM-4 | Monitoring, academy, capacity, premium modules are separate revenue streams (separate SKUs) | M2 | `products` catalog | Unit | planned |
| **03 Pricing** |
| PR-1 | Tier catalog Solo→Enterprise with monthly/setup/agent/client limits; bureau custom | M1 | `plans` seed | Seed test | scaffolded |
| PR-2 | Archive frees active client slot | M2 | capacity fn | DB test | scaffolded |
| PR-3 | Configurable allowances, overages, discounts, grandfathering, annual plans | M2 | `plan_overrides` | Unit | planned |
| PR-4 | All tiers include core AI, audit, letters, tracker, portal; higher tiers add features via entitlements | M2 | `entitlements` | Unit | planned |
| **04 Architecture** |
| AR-1 | Next.js + TS + Tailwind; Supabase Postgres/Auth/private storage | M1 | repo | Build | scaffolded |
| AR-2 | Tenant-scoped RLS + server-side authorization | M1 | migrations; `src/server/db.ts` `withUser` (queries run as `authenticated` with RLS) | SQL suites + E2E (unassigned agent gets 404) | done (local Postgres; Supabase deploy pending) |
| AR-3 | Background jobs via transactional outbox; idempotency keys; signed webhooks | M1 | `outbox`, `idempotency_keys`, `src/lib/webhooks` | Unit + DB | scaffolded |
| AR-4 | Secrets in vault, never in repo; separate dev/staging/prod | M1 | env config | CI secret scan | scaffolded |
| AR-5 | Versioned migrations | M1 | `supabase/migrations` | CI apply | scaffolded |
| AR-6 | Provider terms validated before integration (Anthropic, Stripe, Lob, monitoring) | M3+ | — | Owner sign-off | blocked |
| **05 Roles** |
| RO-1 | Roles: super_admin, platform_admin, bureau_owner, company_owner, office_manager, credit_manager, credit_agent, consumer, referral_partner | M1 | `role` enum | Schema test | scaffolded |
| RO-2 | Referral/enrollment-only roles don't consume seats | M1 | `seat_consuming` fn | DB test | scaffolded |
| RO-3 | Bureau sees aggregates only (no consumer rows) | M1 | RLS + views | Isolation test | scaffolded |
| RO-4 | Owner-configurable approval permissions; human review step cannot be disabled | M3 | approvals | DB constraint test | scaffolded |
| RO-5 | Assigned-case access, least privilege, immediate revocation | M1 | RLS on `cases` | Isolation test | scaffolded |
| RO-6 | Audit every privileged action | M1 | `audit_events` (append-only); `app.audit` stamps the actor from the session; `src/server/audit.ts` rejects PII keys | DB test + E2E (owner audit log) | done for sign-in and every workflow action |
| **06 Super admin** |
| SA-1 | MRR/ARR, revenue/costs, companies, agents, capacity, retention, AI usage, tech success dashboard | M2 | admin app | E2E | planned |
| SA-2 | Manage subscriptions, custom contracts, comps, grandfathering, promos, bureau commissions | M2 | admin | Unit | planned |
| SA-3 | Temporary, authorized, logged support access (time-boxed impersonation) | M2 | `support_grants` | DB test | planned |
| SA-4 | AI protocol versioning: test → approve → deploy → rollback; emergency kill switch | M3 | `protocol_versions`, `feature_flags` | Unit | scaffolded |
| **07 Service bureau** |
| SB-1 | Referral / wholesale / master licensing models with negotiated terms | M5 | `bureau_agreements` | Unit | planned |
| SB-2 | Invitations, attribution, contracts, workspace provisioning, pooled capacity allocation | M5 | bureau service | Integration | planned |
| SB-3 | No access to consumer reports or proprietary prompts | M1 | RLS | Isolation test | scaffolded |
| SB-4 | Company transfer protections (consent, notice, data stays with company) | M5 | transfer workflow | Integration | planned |
| **08 Company dashboard** |
| CD-1 | Executive/client/agent/dispute/finance/compensation/office/academy/subscription views | M2 | company app | E2E | planned |
| CD-2 | Referral-only tax preparers; consent required before tax data transfer | M2 | `consents` type `tax_data_transfer` | DB test | planned |
| CD-3 | Manual / round-robin / workload assignment | M2 | assignment service | Unit | planned |
| CD-4 | Seasonal capacity, archive, exports, branded enrollment links | M2 | capacity | Unit | planned |
| CD-5 | Fee states tracked separately: contracted, legally earned, collected, refunded, outstanding | M2 | `consumer_fee_ledger.state` | Unit | scaffolded |
| CD-6 | Leaderboard by quality metrics; never deletion volume | M2 | analytics | Review | planned |
| **09 Agent workflow** |
| AG-1 | Five stages: activation → intake → strategic analysis (agent approval) → letter generation (QC + final human approval) → tracker | M3 | `cases.stage` + `app.case_stage_guard`; `src/server/workflow/case.ts`; `/agent/cases/[id]` | SQL `30_agent_workspace.sql` + E2E `tests/e2e/agent-flow.mjs` | done on mock AI and demo data |
| AG-2 | Case history, tasks, response analysis, earnings, education | M3 | agent app | E2E | planned |
| AG-3 | One-click authorized report import + refresh mandatory at launch; manual upload fallback | M3 | monitoring adapter | Integration | blocked (provider) |
| AG-4 | Mask sensitive identifiers in UI and logs | M1 | `src/lib/mask.ts` | Unit | done |
| AG-5 | No automatic unsupported disputes | M3 | QC gate | Unit | scaffolded |
| **10 Client portal** |
| CP-1 | Mobile enrollment link/QR with attribution | M4 | portal | E2E | planned |
| CP-2 | Identity verification, disclosures, e-sign, consent, cancellation period, save/resume | M4 | portal + e-sign provider | Integration | blocked (legal templates, IDV provider) |
| CP-3 | Three-bureau scores with source/model/date | M4 | `score_snapshots` | Unit | scaffolded |
| CP-4 | Progress, messages, notifications, mail tracking, final journey report | M4 | `/portal` (own tracker via `my_dispute_items`) | E2E | partial (progress view only) |
| CP-5 | Monitoring billed separately and voluntary | M4 | `products` | Unit | planned |
| CP-6 | Archive frees slot; retained access per policy; secure recovery; privacy requests | M4 | privacy service | Integration | planned |
| **11 AI Disputer** |
| AI-1 | V2.3 protocol server-side only, versioned, never shipped to client or bureau | M3 | `src/server/ai`, `protocols/manifest.json` | Unit | scaffolded (V2.3 received + hash-verified; activation pending approval) |
| AI-2 | Parse reports; compare history; suspected vs confirmed discrepancies | M3 | parser | Fixture tests | planned |
| AI-3 | Choose strongest substantiated grounds; verify legal applicability & recipient address | M3 | `dispute_strategy`, `src/server/legal/library.ts`, QC | Unit + DB | scaffolded |
| AI-4 | Agent approves strategy before generation | M3 | `strategies` + strategy approvals bound to content hash | SQL + E2E | done |
| AI-5 | Identifiers inserted server-side after AI (AI never sees SSN/DOB) | M3 | `insertIdentifiers` | Unit | done |
| AI-6 | V2.3 letter structure: header, no signature/enclosures/resolution heading, Sincerely + name; separate agent guide | M3 | QC, `packet.ts` | Unit | done (deterministic checks) |
| AI-7 | Independent QC blocks unsupported claims, wrong law, wrong recipient, missing authorization | M3 | `src/server/qc` | Unit | scaffolded |
| AI-8 | Analyze actual bureau responses; no identical repeat disputes | M3 | QC `identical_repeat`, fingerprint index | Unit + DB | scaffolded |
| AI-9 | Legal library: FCRA, FDCPA, Reg V, Reg F, CROA, state rules — verified against official text; approved with each letter (owner decision C1) | M3 | `legal_citations`, `library.ts` | Unit + DB | scaffolded (30 V2.3 provisions; verification/approval blocked on counsel) |
| AI-10 | Modes: guided/manual, assisted (default), advanced automation (later, still human-approved) | M3 | tenant setting | Unit | planned |
| AI-11 | Track model costs per tenant/case; no shared consumer training by default | M3 | `ai_usage` row per AI call (`callAi`) | Code review; cost is 0 for the mock until a rate card exists | scaffolded |
| **12 Dispute & mailing** |
| ML-1 | Prepaid wallet, 1 credit = $1; configurable packages/prices/margin; no included postage | M4 | `wallet_ledger` | DB test | scaffolded |
| ML-2 | Atomic reserve → settle on provider acceptance → release eligible failures; no duplicates | M4 | `wallet_reserve/settle/release` | Concurrency test | done (DB layer) |
| ML-3 | Immutable ledger + receipts | M4 | append-only trigger | DB test | done |
| ML-4 | Optional authorized auto top-up and spending limits | M4 | wallet settings | Unit | planned |
| ML-5 | Postage rates from provider, not hardcoded ($2.50/$9.50/$12.50 illustrative only) | M4 | `mail_rates` config | Unit | scaffolded |
| ML-6 | Deadlines computed from actual procedure + receipt date, not a universal 30 days | M4 | `src/server/tracker/deadlines.ts` | Unit | done |
| ML-7 | Bulk mail only of individually approved letters | M4 | mail service | DB test | scaffolded |
| ML-8 | Manual print/mail backup; CFPB escalation only human-authorized & truthful | M4 | mail service | Review | planned |
| **13 Credit monitoring** |
| MO-1 | MyScorePro Protect product; pricing configurable ($29.99 illustrative) | M5 | `products` | Unit | planned |
| MO-2 | Provider-independent adapter (Array/SmartCredit/IdentityIQ/MyScoreIQ/bureaus) + manual fallback | M3 | `src/server/providers/monitoring` | Contract test | scaffolded (mock) |
| MO-3 | No scraping; no unnecessary password storage | M3 | adapter | Review | scaffolded |
| MO-4 | Monitoring-only accounts don't consume repair slots | M2 | capacity fn | DB test | scaffolded |
| MO-5 | Alerts never auto-dispute | M5 | alerts | Unit | planned |
| MO-6 | Consent required before import | M3 | `consents` check | DB test | done (DB layer) |
| **14 Compensation** |
| CO-1 | Configurable plans with effective dates, splits, milestones, approvals, corrections | M2 | `comp_plans` | Unit | planned |
| CO-2 | Earned/paid ledger + payroll export; no payroll processing | M2 | `compensation_ledger` | Unit | scaffolded |
| CO-3 | No automatic stacking; warn outside 30–45% target; lawfulness flag per plan | M2 | comp engine | Unit | planned |
| CO-4 | Profit simulator | M2 | UI | Unit | planned |
| **15 Academy** |
| AC-1 | Tiered paid courses; LMS (videos, lessons, downloads, cases, tutor, simulator w/ fictional data) | M5 | academy | E2E | planned |
| AC-2 | Exams: 20 q/module @85%, sequential lock, random banks, remediation, unlimited retakes; final 100 q @90% + practical | M5 | `exams` | Unit | planned |
| AC-3 | Mandatory free compliance orientation; academy-only users take no seats | M2 | seat fn | DB test | scaffolded |
| AC-4 | Credentials labeled internal / not accredited | M5 | certificates | Review | planned |
| **16 White label** |
| WL-1 | Standard / co-brand / premium custom name & domain; "Powered by High Rise" mandatory | M5 | `themes` + layout | Unit | scaffolded |
| WL-2 | 12 presets + custom hex builder with contrast enforcement; light/dark | M5 | `src/lib/themes.ts` | Unit (contrast) | scaffolded |
| WL-3 | Super admin and academy always use Signature Evergreen | M5 | theme resolver | Unit | scaffolded |
| **17 Premium modules** |
| PM-1 | Funding/auto/rebuilding/student/financial-ed modules with own permissions, agreements, fees, capacity | M5+ | modules | Unit | planned |
| PM-2 | Verified lender library; no fabricated income; regulated advice disabled | M5+ | modules | Review | planned |
| PM-3 | Phasing: P1 core; P2 funding/rebuilding; P3 auto/student/financial; P4 tax/accounting/native | — | backlog | — | planned |
| **18 Security & compliance** |
| SC-1 | Encryption at rest/in transit; field-level for SSN/DOB | M1 | pgcrypto/Vault | Review | scaffolded |
| SC-2 | Mandatory MFA for all staff roles | M1 | `src/server/auth/*` (RFC 6238 TOTP, signed session, aal2 required for staff) | Unit (RFC vectors) + E2E (wrong code refused) | done for demo/local; production swaps first factor to Supabase Auth (ADR 0011) |
| SC-3 | Private storage buckets, signed URLs, short TTL | M1 | storage policy | Integration | planned |
| SC-4 | Privacy: retention, export, delete; vendor assessments | M4 | privacy | Integration | planned |
| SC-5 | Tokenized payments (Stripe) — no card data stored | M2 | billing | Review | scaffolded (mock) |
| SC-6 | Incident response, tested backups, RPO 15 min / RTO 4 h (configurable) | M6 | ops runbook | Recovery drill | planned |
| SC-7 | Independent pen test before launch | M6 | — | Report | planned |
| SC-8 | Jurisdiction gates, registration/bonding, approved agreements, CROA cancellation & no-advance-fee billing | M4 | `jurisdiction_rules` | Unit | blocked (counsel) |
| SC-9 | Wallet reconciliation and outstanding credit liability reporting | M4 | finance | DB test | planned |
| **19 Testing & deployment** |
| TD-1 | High Rise owns repo, domains, DB, hosting, billing, API accounts | M1 | — | Owner checklist | blocked |
| TD-2 | Synthetic demo of all roles/themes; demo cannot call live endpoints | M1 | `src/lib/env.ts` guard | Unit | done |
| TD-3 | Full test pyramid (see test-plan.md) | M1–M6 | CI | CI | scaffolded |
| TD-4 | Beta: GTP 3–5 → 20 agents; 3–5 external cos + 1 bureau; 25 founding partners | M7 | — | — | planned |
| TD-5 | Release gates: contracts, legal/security review, beta, support, zero critical defects | M8 | — | Checklist | planned |
| **Master AI Protocol V2.3** (see protocol-v2.3-mapping.md) |
| V23-1 | Tracker: 13 statuses, 6 methods, append-only history; submissions/outcomes only from confirmed facts | M3 | `dispute_items`, `dispute_item_events` | DB + unit | done |
| V23-2 | Issue classification; accurate negatives never disputed; insufficient → information request | M3 | `issue_basis`, QC | DB + unit | done |
| V23-3 | Statute gate: verified source + date before READY; the agent's letter approval approves and snapshots the cited laws | M3 | `legal_citations`, QC, DB guard | DB + unit | done |
| V23-4 | Packet readiness labels and file naming | M3 | `packet.ts` | Unit | done |
| V23-5 | Stage prompt: verbatim protocol + platform adapter, PII redacted, data fenced | M3 | `prompt.ts` | Unit | scaffolded (adapter needs approval) |
| V23-6 | AI applies the specific laws for each negative account type; picks outside the item's allow-list rejected (code, QC, DB) | M3 | `selection.ts`, `output.ts`, `account_type_citations` | Unit + DB | done |
| **Implementation contracts (acceptance)** |
| IC-1 | Cross-tenant reads fail | M1 | RLS | `supabase/tests/rls.test.sql` | done |
| IC-2 | Duplicate webhook cannot double charge | M1 | `webhook_events` unique + idempotency | DB + unit test | done |
| IC-3 | Edited letter invalidates approval | M1 | approval hash trigger | DB + unit test | done |
| IC-4 | Missing consent blocks report import | M1 | `report_import_guard` | DB test | done |
| IC-5 | Insufficient credits block mail | M1 | `wallet_reserve` | DB test | done |
| IC-6 | Demo cannot call live endpoints | M1 | env guard | Unit test | done |
