# ADR 0009 — Laws are approved together with each letter

**Status:** Accepted (owner decision C1, 2026-12-04) · Supersedes the counsel-approval gate in ADR 0007/0008

## Decision
There is no separate lawyer sign-off on the legal library. When an agent gives a letter its final approval,
that approval also approves the laws the letter cites.

- **Before approval:** every provision cited by the letter's dispute items must be verified against the current
  official text, must apply to the recipient type, and must not be CRO-restricted. Otherwise the approval is refused.
- **At approval:** the approval stores `citation_snapshot`, a map of each cited provision to the SHA-256 of the
  official text that was approved.
- **After approval:** the approval is voided and the letter returns to draft if
  - a cited law's official text changes (the weekly `legal:verify` run updates `text_sha256`), or it loses verification; or
  - the provisions cited by the letter's items change, or items move between letters.

  Changes to laws the letter doesn't cite leave its approval alone.
- `legal_citations.approved_at/approved_by` are dropped (migration 0004).

## Consequences
- Letters can now reach READY without waiting on counsel.
- Agents carry the legal judgement for each letter. That is consistent with V2.3 §05 ("Require explicit approval
  before Stage 4") and the blueprint's mandatory human review, but it is the owner's accepted risk in place of the
  blueprint §18 counsel review of the library. Other counsel items (agreements, CROA disclosures, state registration)
  are unaffected.
