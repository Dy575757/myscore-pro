# ADR 0005 — AI protocol held server-side, versioned and hash-verified

**Status:** Accepted, implementation blocked on V2.3 source · **Date:** 2026-12-04

## Decision
- The AI Disputer protocol text lives in the server secret store; `protocol_versions` stores only a reference and
  its SHA-256. Lifecycle: draft → testing → approved (requires approver) → active (one per name) → retired. Rollback = re-activate a prior version.
- `loadProtocol` refuses to run if the kill switch is on, nothing is active, content is missing, or the hash differs.
- The model never sees full SSN/DOB: prompts carry placeholders and are passed through `redactPii`; identifiers are
  inserted after approval, at render time.
- Every generated letter passes the deterministic QC gate (`src/server/qc`). Model-based review may add findings but cannot clear a blocking one.
- No consumer data is used for training; use API settings that exclude retention for training where available, pending provider terms review.
- Model costs are recorded per tenant/case in `ai_usage`.

## Not done
The blueprint states its text is not the verbatim V2.3 protocol. No protocol has been written or guessed; generation stays disabled until the owner supplies it.
