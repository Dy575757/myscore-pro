# ADR 0004 — Human approvals are bound to a content hash

**Status:** Accepted · **Date:** 2026-12-04

## Decision
- A `letter_final` approval stores the SHA-256 of `recipient ‖ body` at approval time and the approver's user id
  (NOT NULL; must be an active staff member of the tenant — the system/AI cannot approve).
- A trigger recomputes the hash on every letter write; any change invalidates live approvals and returns the
  letter to `draft`, so it must pass QC and be approved again. Mailed letters are immutable.
- Approval requires status `qc_passed`. Mail reservation requires a valid, un-invalidated approval whose hash matches.
- Owners can configure *who* may approve (backlog), but cannot remove the human approval step.
