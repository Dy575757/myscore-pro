# ADR 0002 — Multi-tenancy with row-level security and composite keys

**Status:** Accepted · **Date:** 2026-12-04

## Decision
- Single database, shared schema. Every tenant-owned row carries `tenant_id`.
- Child tables reference parents by `(tenant_id, id)` composite foreign keys, so a row can never point at another
  tenant's parent, even via a server bug using the service role.
- RLS is enabled on every `public` table. Policies use `SECURITY DEFINER` helpers (`app.has_role`, …) to avoid
  recursive policy evaluation.
- Visibility: company managers see their tenant; agents see only consumers on cases assigned to them; consumers
  see themselves; bureaus see **no** consumer rows, only `app.bureau_company_stats` aggregates; platform admins
  get **no** implicit consumer access — support uses time-boxed, logged grants (backlog M2).
- The service role is used only in server code paths that perform their own authorization and write an audit event.

## Consequences
Verified by `supabase/tests/10_acceptance.sql` (cross-tenant reads, assignment scoping, revocation, bureau aggregates).
