# Master AI Protocol V2.3 → MyScorePro mapping

**Source:** *High Rise Master AI Protocol V2.3 — AI Credit Expert, Final Edition* (15 pp., received 2026-12-04).
PDF SHA-256 `a5e7b7cd…b4da9`; extracted text SHA-256 `bab15510…be16` (see `protocols/manifest.json`).
The text is confidential and **is not in git**. It is loaded from the secret store and hash-checked before each use.

**Status:** V2.3 and platform adapter 1.0.0 approved by the owner on 2026-12-04. Generation becomes `active` once the live AI
account (Anthropic) is approved.

## How the protocol runs in the platform
V2.3 is written for a chat assistant that shows menus and keeps a conversation. In MyScorePro:
- **The application** does the parts V2.3 assigns to "the interface": main menu, client dashboard, checkboxes,
  approvals, tracker, case-record storage and export, PDF rendering and file checks.
- **The model** gets one stage at a time: V2.3 verbatim in the system prompt, plus a short *platform adapter*
  (`src/server/ai/prompt.ts`) that explains this split. The adapter is MyScorePro's wording and needs your approval.
  It never weakens a V2.3 safeguard.
- **Deterministic code** enforces every V2.3 rule that can be checked mechanically, so those rules don't
  depend on the model remembering them.

## Section-by-section
| V2.3 section | Enforced by | Test |
|--------------|-------------|------|
| §01 No invented facts/files/results; accurate negatives not targets | QC `disputing_accurate_negative`; DB `CHECK basis <> accurate_negative`; tracker outcome rules | qc, 20_tracker |
| §01 Show one stage at a time, wait for approval | Case-stage gates; `buildStageRequest` refuses letters without approved strategy | letters, protocol-v23 |
| §02 Main menu, dashboard, existing-client search, export | App UI (M2–M3 backlog); unique-debt totals in tracker metrics | planned |
| §03 Classification: confirmed / potential / accurate negative / insufficient | `issue_basis` enum; QC rules incl. `cross_bureau_only`, `suspected_stated_as_fact` | qc, 20_tracker |
| §04 Intake; no full SSN/passwords/ID in chat; consumer reviews facts | Placeholders + `redactPii`; checklist `consumer_review`, `signature` | protocol-v23 |
| §04 Secondary bureau freeze checklist (§ 1681c-1(i)) | Library `secondary_freeze`; intake UI (backlog) | library |
| §05 Strategy types, Options A–D, per-letter approval | `dispute_strategy` enum; strategy approval (`approvals.kind = strategy`) | 10_acceptance |
| §05 Account-specific starting points | `applicableCitations` picks each item's laws from its account type, recipient, round and facts; the AI is shown only those and its picks are validated (`src/server/ai/output.ts`); QC and the DB (`account_type_citations`) enforce the same bound | account-laws, 20_tracker |
| §05/§10 Statute gate: verify official text, record source and date, block readiness otherwise | Automated verifier (`npm run legal:verify`) against OLRC USLM + eCFR; `legal_citations` source, version, text hash; QC `unverified_citation`; DB `tracker_unverified_citation` | statute-verifier, qc, 20_tracker |
| §05 Identity theft only when genuine | QC `identity_theft_unsupported` | qc |
| §06 Letter structure: header with [XXX-XX-XXXX] + DOB for bureaus; collector letters omit SSN/DOB | QC `header_missing_*`, `collector_sensitive_identifiers`; SSN filled from vault at render (blueprint method) | qc, protocol-v23 |
| §06 No signature line, no enclosures, no "Desired Resolution" heading; `Sincerely,` + printed name; short direct request | QC `signature_line`, `enclosure_section`, `labeled_resolution`, `closing_format`, `missing_resolution`, warnings for conditional/citation-laden requests | qc |
| §06 PDF naming `[ClientID]_R[Round]_Phase1.pdf` etc.; verify files render | `packetFileName`; render check (backlog) | protocol-v23 |
| §07 Readiness labels only as justified | `packetReadiness` | protocol-v23 |
| §07 Phase 2 ~7–10 days later (optional workflow, not law) | Tenant setting (backlog) | — |
| §07 CFPB route only when eligible; through the consumer's authorized process | Escalation workflow (backlog); never auto-filed | — |
| §08 Tracker fields, 13 statuses, 6 methods, history never overwritten | `dispute_items`, `dispute_item_events` (append-only) | 20_tracker |
| §08 Submitted needs actual, confirmed facts; outcomes only from actual results | DB guard + `checkStatusChange` | 20_tracker, protocol-v23 |
| §08 Deadlines from actual receipt; no universal collector deadline | `computeDeadline` | protocol-v23 |
| §08 Outcome metrics with denominators, no causation claims | Analytics (backlog) | — |
| §09 No identical repeat disputes; stop when no basis remains | QC `identical_repeat`; unique (case, fingerprint, round) | qc, 20_tracker |
| §09 12 CFR § 1022.43 CRO exceptions | No furnisher-direct disputes: `routeIssue` sends account disputes to bureaus; QC `cro_direct_furnisher_dispute`, `cro_restricted_citation`; DB check + guard | qc, protocol-v23, 20_tracker |
| §09 No litigation threats or guarantees | QC `litigation_threat`, `guarantee_language` | qc |
| §10 Full Title 15 citations, not Act section numbers | QC `act_section_citation` | qc |
| §11 Data minimization, masking, no training use | Masking, vault refs, tenant isolation, `ai_usage`; provider data settings (pending) | existing |
| §12 Final quality gate | QC gate + packet readiness + human final approval (hash-bound) | all |
| §12 Changes need authorized approval | `protocol_versions` lifecycle, hash check, kill switch | letters |
