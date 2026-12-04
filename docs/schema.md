# Data model

Source of truth: [`supabase/migrations/`](../supabase/migrations). Design rationale: ADR 0002–0004.

| Area | Tables / functions |
|------|--------------------|
| Tenancy | `plans`, `tenants` (platform/bureau/company), `offices`, `memberships` |
| Authorization helpers | `app.has_role`, `app.is_platform_admin`, `app.is_company_manager`, `app.is_company_staff`, `app.is_assigned_to_consumer` |
| Capacity | `app.seat_count`, `app.active_repair_clients`, `app.client_limit`, trigger `consumers_capacity` |
| Consumers | `consumers` (masked last-4 + vault ref only), `consents`, `cases`, `reports` (consent-gated), `score_snapshots` (model/source/date) |
| Letters | `letters` (hash maintained by trigger), `approvals` (hash-bound, human-only) |
| Money | `wallets`, `wallet_ledger` (append-only), `mail_orders`, `app.wallet_top_up`, `app.mail_reserve`, `app.mail_finalize`, `app.wallet_reconcile`; `consumer_fee_ledger`, `compensation_ledger` (append-only) |
| Integration | `webhook_events` (dedupe PK), `outbox` |
| Governance | `audit_events` (append-only), `protocol_versions`, `feature_flags` (`ai_generation` kill switch, `live_mail`), `ai_usage` |
| Bureau | `app.bureau_company_stats` (aggregates only) |

Blueprint entities not yet modelled (next migrations): `subscriptions`, `capacity` overrides history, `strategies`,
`responses`, `deadlines`, `monitoring` enrolments, `courses`/`exams`, `themes` (tenant overrides), support grants.
