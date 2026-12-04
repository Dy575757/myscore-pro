# ADR 0001 — Stack: Next.js + Supabase + Vercel

**Status:** Accepted (per blueprint §04) · **Date:** 2026-12-04

## Context
The blueprint fixes the stack: Next.js, TypeScript, Tailwind, Supabase (Postgres, Auth, private storage),
Anthropic API, Stripe, Lob (candidate), n8n, Vercel, GitHub. Web first; native apps later (phase 4).

## Decision
- Next.js App Router, React Server Components, server actions for mutations. TypeScript strict.
- Supabase Postgres is the system of record. Business rules that protect money, consent and approvals live
  **in the database** (constraints, triggers, `SECURITY DEFINER` functions) so no code path can skip them.
- Three Supabase projects + three Vercel environments: `dev`, `staging`, `prod`. Migrations are applied by CI in order.
- Vitest for unit tests, a SQL acceptance suite against real Postgres, Playwright for E2E.

## Consequences
- Some logic is in PL/pgSQL, which needs its own test suite (`supabase/tests`). Accepted: it is the safest place for invariants.
- n8n is limited to non-critical automation (notifications, marketing). It never moves money or mail; those run
  from the transactional outbox so they are retried and idempotent.
