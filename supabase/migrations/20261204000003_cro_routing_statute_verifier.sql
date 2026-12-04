-- Owner decisions 2026-12-04:
--  (4) 12 CFR § 1022.43(b)(1)(iii): furnishers need not investigate direct disputes prepared by a credit
--      repair organization. MyScorePro never creates furnisher-direct dispute items; disputes go to the
--      bureaus, whose notice triggers the furnisher's § 1681s-2(b) duties. Provisions that govern only
--      direct disputes may not be cited.
--  (5) Official-text verification is automated (scripts/legal-verify.ts). Counsel approval stays separate.

-- ── Legal library: system verifier + text hash ──
alter table public.legal_citations drop constraint legal_citations_check;
alter table public.legal_citations
  add column source_version text,
  add column text_sha256   text,
  add column verifier      text,               -- 'system:statute-verifier' or 'user:<uuid>'
  add column cro_restricted boolean not null default false,
  add constraint legal_citations_verified_check check (
    (verified_at is null) = (verifier is null)
    and (verified_at is null or (source_url is not null and text_sha256 is not null))
  );
update public.legal_citations set verifier = 'user:' || verified_by where verified_by is not null;

-- ── Dispute items: no furnisher-direct disputes ──
alter table public.dispute_items
  add constraint dispute_items_no_furnisher_direct check (recipient_type <> 'furnisher');

create or replace function app.dispute_item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_submitted boolean := new.actual_sent_at is not null and new.submission_confirmed_by is not null
                         and new.method <> 'not_submitted';
begin
  new.updated_at := now();
  if new.status = 'deleted' then new.ever_deleted := true; end if;

  -- 12 CFR § 1022.43: direct-dispute provisions are never cited, at any status.
  if exists (select 1 from unnest(new.citation_ids) cid join legal_citations lc on lc.id = cid where lc.cro_restricted) then
    raise exception 'tracker_cro_restricted_citation: direct-dispute provisions cannot be cited by a credit repair organization'
      using errcode = 'P0001';
  end if;
  if new.status not in ('prepared','pending_client_review','ready') and not v_submitted then
    raise exception 'tracker_unconfirmed_submission: % requires an actual sent date, method and confirmation', new.status
      using errcode = 'P0001';
  end if;
  if new.status in ('deleted','corrected','verified_unresolved','partially_resolved')
     and (new.result_date is null or new.result_evidence_ref is null or new.outcome_source is null) then
    raise exception 'tracker_unsupported_outcome: % requires result date, evidence and source', new.status
      using errcode = 'P0001';
  end if;
  if new.status = 'no_response' and (new.actual_received_at is null or new.deadline_at is null or new.deadline_at >= current_date) then
    raise exception 'tracker_premature_no_response: needs confirmed receipt and a passed deadline' using errcode = 'P0001';
  end if;
  if new.status = 'reinserted' and not (tg_op = 'UPDATE' and old.ever_deleted) then
    raise exception 'tracker_invalid_reinsertion: item was never deleted' using errcode = 'P0001';
  end if;
  if new.status <> 'prepared' and new.status <> 'pending_client_review' and exists (
      select 1 from unnest(new.citation_ids) cid
      left join legal_citations lc on lc.id = cid
      where lc.id is null or lc.verified_at is null or lc.approved_at is null
         or not (new.recipient_type = any (lc.applies_to))) then
    raise exception 'tracker_unverified_citation: every citation must be verified, approved and applicable before READY'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
