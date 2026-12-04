# ADR 0007 — Integrating Master AI Protocol V2.3

**Status:** Proposed (needs High Rise approval of the platform adapter) · **Date:** 2026-12-04

## Context
V2.3 is a standing operating procedure for a chat assistant. MyScorePro is a multi-tenant application with its own
UI, approvals and record-keeping (ADR 0004, 0005).

## Decision
1. Use V2.3 **verbatim** as the system prompt, preceded by a short platform adapter that maps chat behaviour onto
   the application (the app shows menus and stores records; the model handles one stage per request and returns JSON).
2. Enforce V2.3's mechanical rules in code and the database: the QC gate, the tracker guard, the statute gate,
   readiness labels and deadlines. The model's output is never the only safeguard.
3. Store the text outside git; record its SHA-256; verify it on every load.
4. Make the SSN approach a tenant setting: `offline_placeholder` (V2.3's wording, the default) or `secure_insert` (blueprint §11).
5. Statutes in the library start unverified and unapproved. A letter can't reach READY until each cited provision
   has an official source and a verification date. (Superseded in part by ADR 0009: no separate counsel approval.)

## Consequences
- Generation needs three sign-offs before it can run: V2.3 activation, adapter approval, and live AI approval.
- Someone at High Rise must own statute verification (V2.3 §10). That role needs naming.
