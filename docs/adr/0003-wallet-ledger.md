# ADR 0003 — Prepaid mailing wallet as an append-only ledger with reservations

**Status:** Accepted · **Date:** 2026-12-04

## Decision
- `wallets` holds `available_cents` and `reserved_cents` (both `CHECK >= 0`); `wallet_ledger` is append-only and
  explains every change. 1 credit = $1 = 100 cents.
- All mutations go through `app.wallet_top_up`, `app.mail_reserve`, `app.mail_finalize` (service role only).
  Each takes a row lock on the tenant's wallet, so concurrent requests serialize; each is idempotent on a key.
- Flow: reserve (requires a valid human final approval and enough credits) → submit to provider with the same
  idempotency key → settle on acceptance **or** release on eligible failure. Finalize is a no-op once final.
- One live mail order per letter (partial unique index).
- `app.wallet_reconcile()` must return zero rows; run daily (blueprint §19).

## Consequences
Postage prices are configuration from the chosen provider's rate card; the blueprint's $2.50/$9.50/$12.50 are
illustrative only. Concurrency is verified in `tests/db/wallet-concurrency.test.ts`.
