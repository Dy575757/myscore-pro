# MyScorePro — Powered by High Rise

*Smarter Credit. Stronger Business.* Multi-tenant credit-services platform for tax companies, credit agencies,
independent agents and service bureaus. © High Rise Life Solutions LLC.

**Status:** Milestone 0 (planning) complete; Milestone 1 (foundation) in progress. Demo mode only: every provider is
mocked, no real data, charges, reports or mail.

## Docs
- [Milestone report](docs/milestone-report.md): what's done, what's blocked
- [Requirements traceability](docs/requirements-traceability.md) · [Backlog](docs/backlog.md) · [Open questions](docs/open-questions.md)
- [ADRs](docs/adr) · [Schema](docs/schema.md) · [Threat model](docs/threat-model.md) · [Test plan](docs/test-plan.md)

## Run locally
```bash
npm install
cp .env.example .env.local      # APP_MODE=demo
npm run dev
```

## Tests
```bash
npm test                         # unit
npm run test:db                  # SQL acceptance suite (needs local Postgres 16 superuser)
DATABASE_URL=postgres://postgres:postgres@localhost:5432/msp_test npm run test:concurrency
npx tsc --noEmit && npm run build
```
`test:db` applies `supabase/tests/00_supabase_shim.sql` (a local stand-in for Supabase's `auth` schema and roles)
and then the migrations. Never run the shim against a real Supabase project.
