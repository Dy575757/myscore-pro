# ADR 0006 — Provider adapters, mocks, and the demo guard

**Status:** Accepted · **Date:** 2026-12-04

## Decision
- Business code depends on interfaces in `src/server/providers/types.ts` (mail, monitoring, AI, payments).
- `getProviders()` returns mocks unless **all** of these are true: `APP_MODE` is not `demo`; the provider is in
  `LIVE_PROVIDERS_APPROVED` (the owner's sign-off); a credential is present. If approved but no live adapter
  exists, it throws — it never falls back silently.
- Mock outputs are visibly labelled (`MOCK-MODEL (synthetic)`, `[MOCK AI OUTPUT]`).
- Monitoring adapters use authorized structured APIs only — no scraping, no storing consumer passwords.
- Outbound provider work goes through the `outbox` table (transactional outbox) with idempotency keys; inbound
  webhooks are HMAC-verified on the raw body, timestamp-bounded, and deduped by `(provider, event_id)`.
