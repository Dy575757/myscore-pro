# Owner decisions and inputs needed

These block specific work. Everything else proceeds on mocks. Nothing here has been guessed or filled in.

## Blocking
| # | Needed from High Rise | Blocks | Req IDs |
|---|----------------------|--------|---------|
| Q1 | **Exact approved AI Disputer V2.3 protocol text** (and its change history) | All AI generation (stays disabled) | AI-1, AI-3 |
| Q2 | **Counsel-reviewed legal library**: citations, applicability per recipient type, state rules | QC citation checks with real law | AI-9, SC-8 |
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
