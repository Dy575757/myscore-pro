# ADR 0011 — Sign-in, sessions and how the app talks to the database

Status: accepted for demo/local · 2026-12-04

## Context
The blueprint requires mandatory two-step sign-in for all staff (SC-2), server-side role checks on every
action (AR-2) and an audit trail of privileged actions (RO-6). Supabase Auth is the intended production
identity provider, but no Supabase project or credentials exist yet, and the owner asked for a working
agent workflow to click through now.

## Decision
1. **Two-step sign-in, built to the standard.** Second factor is TOTP (RFC 6238, 6 digits, 30-second steps,
   ±1 step drift), tested against the RFC's published vectors. Codes are single use (the last used step is
   stored), and 5 wrong codes in 15 minutes lock the account. Every attempt is audited.
2. **First factor in demo only.** In `APP_MODE=demo` the first factor is choosing a synthetic demo account.
   Outside demo mode that screen is disabled; production replaces it with Supabase Auth (password or magic
   link) plus Supabase MFA, keeping the same session rules below. The demo also shows the current code
   on the screen so testers need no authenticator app; this helper does not exist outside demo mode.
3. **Session.** An HMAC-SHA256 signed, httpOnly, SameSite=Lax cookie holding only user id, assurance level
   (aal1 after the first factor, aal2 after the code) and expiry (10 minutes for aal1, 8 hours for aal2).
   Roles are NOT in the cookie: they are read from `memberships` on every request, so revoking a role
   takes effect at once. `SESSION_SECRET` is required outside demo mode.
4. **Row-level security is the authorization layer.** Every query for a person runs in `withUser`: one
   transaction, `set local role authenticated`, and the user id set exactly as Supabase sets it, so the
   RLS policies in the migrations decide access. AI output and QC results are written with `withService`
   only after `withUser` has proved the person may work the case. Human approvals and stage changes are
   written as the person, so database triggers see who approved.
5. **Database gates the workflow.** `app.case_stage_guard` enforces stage order and its preconditions
   (authorized report and confirmed intake before strategy; approved strategy before letters; every
   letter finally approved before tracking). Signed-in sessions get column-level write access only:
   letter text, case stage, and tracker facts — never QC status, hashes or citations.
6. **Audit in the same transaction.** `app.audit()` stamps the actor from the session and refuses
   tenants the actor has no relationship with; `src/server/audit.ts` refuses metadata keys that could
   carry PII.

## Consequences
- The authorization rules are tested once, in SQL, and hold for any future client (including direct
  Supabase API access), not only this app's pages.
- Moving to Supabase Auth changes the first factor and where the user id comes from; `withUser`, RLS,
  stage gates and audit stay as they are.
- Consumers also use two-step sign-in in the demo. Consumers without an enrolled factor cannot use the
  portal yet; enrolment screens are backlog.
