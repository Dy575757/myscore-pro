# Threat model (STRIDE) — Milestone 0

**Assets:** consumer PII (SSN, DOB, addresses, credit reports), consent and e-sign evidence, the AI Disputer
protocol (IP), wallet balances, consumer fee records, compensation records, tenant branding, provider credentials.

**Trust boundaries:** browser ↔ Next.js server · server ↔ Supabase (anon vs service role) · server ↔ providers
(Anthropic, Stripe, mail, monitoring) · provider webhooks → server · tenant ↔ tenant · bureau ↔ child companies ·
platform staff ↔ tenant data.

| # | Threat | STRIDE | Control | Status |
|---|--------|--------|---------|--------|
| T1 | Company A reads Company B's consumers via the API | I | RLS on every table; composite tenant FKs | Tested (IC-1) |
| T2 | Agent reads clients not assigned to them | I | Assignment-scoped policies | Tested |
| T3 | Bureau reads consumer reports or prompts | I | No bureau policies on consumer tables; aggregate function only | Tested |
| T4 | Fired employee keeps access | E | `revoked_at` checked by every policy; short JWT TTL; session revocation | Tested (DB) |
| T5 | Platform staff browse consumer data | I/R | No implicit admin access; time-boxed support grants with audit | Partly (grants in M2) |
| T6 | Forged or replayed provider webhook credits a wallet / marks mail sent | S/T | HMAC on raw body, 5-min window, `(provider,event_id)` PK, idempotent handlers | Tested (IC-2) |
| T7 | Race condition overspends wallet or mails twice | T | Row lock, `CHECK >= 0`, idempotency keys, one live order per letter | Tested (concurrency) |
| T8 | Letter edited after approval then mailed | T | Hash-bound approvals, edit invalidates, mailed letters immutable | Tested (IC-3) |
| T9 | AI fabricates claims, cites wrong law, wrong address | T | Deterministic QC gate; legal library verified against official text; laws approved per letter with text-hash snapshot; verified recipient directory; human approval | Tested (unit); library pending counsel |
| T10 | Prompt injection via uploaded report text | T/E | Report text is data in a delimited block; model has no tools that move money/mail; QC + human approval downstream | Planned (M3) |
| T11 | Protocol IP exfiltrated | I | Server-only, secret store, never sent to client/bureau; hash-verified; output never echoes system prompt (eval test) | Partly |
| T12 | SSN/DOB leak to logs or AI | I | Placeholders, `redactPii`, vault references, masked UI | Tested (unit) |
| T13 | Report import without consumer authorization | R | Consent-gated insert trigger with disclosure version + evidence hash | Tested (IC-4) |
| T14 | Demo/staging hits a live provider with real data | T | `APP_MODE=demo` guard; owner allowlist; separate projects/keys | Tested (IC-6) |
| T15 | Ledger tampering to hide refunds or commissions | T/R | Append-only triggers on wallet, fee and comp ledgers + audit log | Tested |
| T16 | Account takeover of staff | S | Mandatory MFA (TOTP/WebAuthn) for every staff role | Planned (M1) |
| T17 | Public document links | I | Private buckets, signed URLs ≤ 5 min, tenant-scoped storage policies | Planned (M1) |
| T18 | XSS/clickjacking in white-label content | T | No raw HTML in branding; CSP; `X-Frame-Options: DENY` | Headers done; CSP planned |
| T19 | Custom domain hijack (white label) | S | Domain verification via DNS TXT before activation | Planned (M5) |
| T20 | Secrets in repo | I | `.env*` ignored; vault; CI secret scanning | Partly (scan in CI TBD) |
| T21 | Abusive mass disputes / CFPB misuse | R | Bulk only of individually approved letters; no auto-repeat; truthful, human-authorized escalation | Partly |
| T22 | Data loss | D | PITR, RPO 15 min / RTO 4 h (proposed), quarterly restore drill | Planned (M6) |

Residual risks for owner/counsel: regulatory applicability (CROA, TSR, state registration/bonding), vendor terms,
and pen-test findings — none of which code can settle.
