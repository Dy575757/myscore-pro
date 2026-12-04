# Owner decisions and inputs needed

These block specific work. Everything else proceeds on mocks. Nothing here has been guessed or filled in.

## Blocking
| # | Needed from High Rise | Blocks | Req IDs |
|---|----------------------|--------|---------|
| Q1 | ~~V2.3 protocol text~~: **received 2026-12-04**, hash recorded. Still needed: a named approver to activate it, plus approval of the platform adapter (ADR 0007) | AI generation activation | AI-1 |
| Q2 | **Counsel approval + official-text verification** for the 30 provisions transcribed from V2.3 (`src/server/legal/library.ts`), plus state rules. Also: who at High Rise owns verification (V2.3 §10)? | Any letter reaching READY | AI-9, SC-8 |
| Q3 | **Approved legal templates**: client service agreement, CROA disclosures and 3-day cancellation notice, consent/authorization forms, privacy notice, terms, bureau/reseller agreements | Enrollment, e-sign, consent capture | CP-2, SB-1 |
| Q4 | **Monitoring / report provider choice and contract** (Array, SmartCredit, IdentityIQ, MyScoreIQ, direct bureau) + sandbox credentials | One-click import (mandatory at launch) | AG-3, MO-2 |
| Q5 | **Mail provider choice** (Lob or other), contract, rate card, sandbox key | Live mail, real postage pricing | ML-1, ML-5 |
| Q6 | **Stripe account** owned by High Rise + test keys; product/price catalog sign-off | Subscriptions, wallet top-ups | PR-1, SC-5 |
| Q7 | **Anthropic API account** owned by High Rise; data-retention settings confirmed | Live AI | AR-6, AI-11 |
| Q8 | **GitHub org, Supabase org (3 projects), Vercel team, domains** under High Rise | CI, deploy, ownership | TD-1 |
| Q9 | **Approved logo files** and any trademark guidance | Final branding | BR-4 |
| Q10 | Identity-verification and e-sign providers | Portal enrollment | CP-2 |

## Decisions with a proposed default (confirm or change)
| # | Question | Proposed default |
|---|----------|------------------|
| D1 | Which roles approve strategy and final letters by default? | Assigned agent may approve; owner can require manager co-approval. Human approval can't be disabled. |
| D2 | Do company owners/managers consume agent seats? | Yes, if they hold an agent/manager role; referral, enrollment-only and academy-only users don't. |
| D3 | Platform support access | Time-boxed (≤ 4 h), reason required, consumer-visible audit entry, tenant owner notified. |
| D4 | Retention after archive/cancellation | Pending counsel; schema supports per-tenant retention windows. |
| D5 | Score models shown | Whatever the chosen provider returns, always labelled with model, source and date. |
| D6 | Jurisdictions at beta | Pending counsel; jurisdiction gate blocks enrollment where not cleared. |

## Raised by V2.3 (2026-12-04)
| # | Question | Proposed default |
|---|----------|------------------|
| V1 | **Brand colours differ.** V2.3 §02 uses evergreen #123D32 / gold #D6BA79; the blueprint uses #09271D / #D9BD80. Which does the Academy/AI interface use? | Keep the blueprint's signature palette everywhere until you decide; nothing changed. |
| V2 | **SSN in letters.** V2.3 says a "secure offline SSN placeholder"; the blueprint says identifiers are "inserted securely after AI". | Tenant setting, default `offline_placeholder` (consumer writes it by hand). |
| V3 | **Platform adapter** (`src/server/ai/prompt.ts`): MyScorePro's wrapper around V2.3. V2.3 §12 requires authorized approval for changes to standing protocol. | Approve as written, or send edits. |
| V4 | **12 CFR § 1022.43.** Furnishers may treat direct disputes prepared by a credit repair organization as exempt. This affects the furnisher-direct route for all MyScorePro tenants. | QC warns on every direct furnisher letter; counsel to advise. |
| V5 | **Phase 2 timing.** V2.3 suggests ~7–10 days after Phase 1 as an optional workflow. | Tenant setting, default 7 days, always overridable for deadlines. |
| V6 | **CFPB filing.** V2.3 requires filing through the consumer's authorized process with representative role disclosed. | Platform prepares the packet and tracks eligibility; never files on the consumer's behalf. |
