# Owner decisions and inputs needed

These block specific work. Everything else proceeds on mocks. Nothing here has been guessed or filled in.

## Blocking
| # | Needed from High Rise | Blocks | Req IDs |
|---|----------------------|--------|---------|
| Q1 | ~~V2.3 protocol text and adapter~~: **received and approved 2026-12-04**. Moves to `active` once the live AI account exists (Q7) | AI generation | AI-1 |
| Q2 | ~~Legal library approval~~: verified automatically (30/30); laws are approved with each letter (C1). State rules still to add | State-specific citations | AI-9, SC-8 |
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

## Raised by V2.3: decided by owner 2026-12-04
| # | Question | Decision | Where |
|---|----------|----------|-------|
| V1 | Brand colours | **V2.3 palette**: evergreen #123D32, gold #D6BA79, used across the platform | `globals.css`, `themes.ts` |
| V2 | SSN in letters | **Blueprint method**: AI sees `[XXX-XX-XXXX]`; server inserts from the vault at render time. Offline placeholder kept as a per-company override | `identifiers.ts` |
| V3 | Platform adapter | **Approved** as v1.0.0; hash pinned by a test, so any edit needs re-approval | `prompt.ts`, `protocols/manifest.json` |
| V4 | 12 CFR § 1022.43 | **Fixed**: no furnisher-direct disputes. Account disputes go to the bureaus; collector validation (FDCPA) still allowed; direct-dispute provisions never cited | `routing.ts`, QC, migration 0003 |
| V5 | Phase 2 timing | Not answered; default stays a 7-day tenant setting | backlog |
| V6 | CFPB filing | Not answered; default stays "prepare packet, never file for the consumer" | backlog |
| — | Who verifies statutes | **Automated**: `npm run legal:verify` checks all 30 provisions against current OLRC U.S. Code and eCFR text | `src/server/legal/verify.ts` |

## Decided 2026-12-04 (second round)
| # | Decision |
|---|----------|
| C1 | **No separate counsel approval of the laws.** The agent's final approval of each letter approves the laws it cites and records the exact text version. A later change in the law's text, or in the letter's citations, voids the approval (ADR 0009). |

| C2 | **Human final approval stays.** The AI applies the specific laws for each negative-account type (ADR 0010); the agent approves the strategy and each final letter. |

## Still open
| # | Question |
|---|----------|
| S1 | **State law and servicing rules.** V2.3 §05 says to assess servicing, bankruptcy and state rules for student loans, repossessions and bankruptcies. Which states do you operate in first? Those rules would be added to the library and verified like the federal ones. |
