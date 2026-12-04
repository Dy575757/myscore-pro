-- Owner decision 2026-12-04 (C1): no separate counsel approval of the legal library. The agent's final
-- approval of a letter also approves the laws that letter cites. The approval records exactly which
-- provisions, and which version of their official text (text_sha256), were approved. If a law's text
-- later changes, or the letter's cited provisions change, the approval is invalidated and the letter
-- goes back through QC and human approval.

alter table public.legal_citations drop column approved_at, drop column approved_by;

alter table public.approvals
  add column citation_snapshot jsonb not null default '{}'::jsonb;  -- { citation_id: text_sha256 }
create index approvals_citation_snapshot on public.approvals using gin (citation_snapshot);

create or replace function app.approval_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_bad text;
begin
  if not exists (select 1 from public.memberships m
                 where m.tenant_id = new.tenant_id and m.user_id = new.approved_by and m.revoked_at is null
                   and m.role in ('company_owner','office_manager','credit_manager','credit_agent')) then
    raise exception 'approval_forbidden: approver is not active staff of tenant' using errcode = 'P0001';
  end if;
  if new.kind = 'letter_final' then
    if new.content_hash <> (select app.content_hash(l.recipient, l.body) from public.letters l where l.id = new.letter_id) then
      raise exception 'approval_stale: content hash does not match current letter' using errcode = 'P0001';
    end if;
    if (select status from public.letters where id = new.letter_id) <> 'qc_passed' then
      raise exception 'approval_blocked: letter has not passed QC' using errcode = 'P0001';
    end if;
    -- Every provision cited by the letter's dispute items must be verified against official text,
    -- applicable to the recipient, and not CRO-restricted. The approval then covers those laws.
    select string_agg(distinct cid, ', ') into v_bad
      from public.dispute_items d cross join unnest(d.citation_ids) cid
      left join public.legal_citations lc on lc.id = cid
      where d.letter_id = new.letter_id
        and (lc.id is null or lc.verified_at is null or lc.text_sha256 is null or lc.cro_restricted
             or not (d.recipient_type = any (lc.applies_to)));
    if v_bad is not null then
      raise exception 'approval_blocked: cited law not verified or not applicable: %', v_bad using errcode = 'P0001';
    end if;
    new.citation_snapshot := coalesce((
      select jsonb_object_agg(lc.id, lc.text_sha256)
      from (select distinct cid from public.dispute_items d cross join unnest(d.citation_ids) cid
            where d.letter_id = new.letter_id) c
      join public.legal_citations lc on lc.id = c.cid), '{}'::jsonb);
  end if;
  return new;
end $$;

-- Shared invalidation: un-approve a letter's live final approvals and send it back to draft.
create function app.invalidate_letter_approvals(p_letter uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update approvals set invalidated_at = now(), invalidated_reason = p_reason
    where letter_id = p_letter and kind = 'letter_final' and invalidated_at is null;
  if found then
    update letters set status = 'draft' where id = p_letter and status = 'approved';
  end if;
end $$;

-- A change in a law's official text (or loss of verification) voids approvals that relied on it.
create function app.legal_citation_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if new.text_sha256 is distinct from old.text_sha256 or new.verified_at is null
     or new.applies_to is distinct from old.applies_to or new.cro_restricted then
    for a in select distinct letter_id from approvals
             where kind = 'letter_final' and invalidated_at is null and citation_snapshot ? new.id loop
      perform app.invalidate_letter_approvals(a.letter_id, 'law_changed:' || new.id);
    end loop;
  end if;
  return new;
end $$;
create trigger legal_citations_changed after update on public.legal_citations
  for each row execute function app.legal_citation_changed();

-- Changing which laws a letter's items cite, or moving items between letters, voids the approval.
create function app.dispute_item_citations_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.letter_id is not null then perform app.invalidate_letter_approvals(new.letter_id, 'citations_changed'); end if;
  elsif new.citation_ids is distinct from old.citation_ids or new.letter_id is distinct from old.letter_id
        or new.recipient_type is distinct from old.recipient_type then
    if old.letter_id is not null then perform app.invalidate_letter_approvals(old.letter_id, 'citations_changed'); end if;
    if new.letter_id is not null and new.letter_id is distinct from old.letter_id then
      perform app.invalidate_letter_approvals(new.letter_id, 'citations_changed');
    end if;
  end if;
  return new;
end $$;
create trigger dispute_items_citations_changed after insert or update on public.dispute_items
  for each row execute function app.dispute_item_citations_changed();

-- READY no longer needs a separate counsel approval: verified + applicable + not restricted.
create or replace function app.dispute_item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_submitted boolean := new.actual_sent_at is not null and new.submission_confirmed_by is not null
                         and new.method <> 'not_submitted';
begin
  new.updated_at := now();
  if new.status = 'deleted' then new.ever_deleted := true; end if;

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
      where lc.id is null or lc.verified_at is null or not (new.recipient_type = any (lc.applies_to))) then
    raise exception 'tracker_unverified_citation: every citation must be verified against official text and applicable before READY'
      using errcode = 'P0001';
  end if;
  return new;
end $$;

revoke execute on function app.invalidate_letter_approvals(uuid, text), app.legal_citation_changed(),
  app.dispute_item_citations_changed() from public;
grant execute on function app.legal_citation_changed(), app.dispute_item_citations_changed() to authenticated, service_role;
grant execute on function app.invalidate_letter_approvals(uuid, text) to service_role;
