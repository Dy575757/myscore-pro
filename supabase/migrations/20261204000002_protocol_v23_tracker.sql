-- Master AI Protocol V2.3 support: verified legal library, dispute tracker (§08) and strategy
-- metadata (§05). Rules that protect the case record are enforced here so no code path can mark an
-- item submitted, deleted or corrected without the facts V2.3 requires.

create type public.tracker_status as enum (
  'prepared', 'pending_client_review', 'ready', 'submitted', 'investigation_pending', 'deleted', 'corrected',
  'verified_unresolved', 'partially_resolved', 'no_response', 'reinserted', 'escalated', 'resolved'
);
create type public.tracker_method as enum (
  'not_submitted', 'certified_mail', 'standard_mail', 'direct_online', 'cfpb_escalation', 'collector_correspondence'
);
create type public.issue_basis as enum ('confirmed', 'suspected', 'accurate_negative', 'insufficient');
create type public.dispute_strategy as enum (
  'verification_first', 'ownership', 'factual', 'hybrid', 'obsolescence', 'repossession',
  'investigation_challenge', 'escalation', 'information_request'
);
create type public.recipient_type as enum ('cra', 'furnisher', 'debt_collector', 'secondary_bureau');

-- ───────────── Legal library: platform-wide, verification and counsel approval recorded ─────────────
create table public.legal_citations (
  id            text primary key,                     -- e.g. '15usc1681i-a1'
  label         text not null,                        -- full Title 15 / CFR citation
  summary       text not null,
  applies_to    public.recipient_type[] not null,
  requires_identity_theft boolean not null default false,
  source_url    text,
  verified_at   date,                                 -- official text checked (V2.3 §10)
  verified_by   uuid,
  approved_by   uuid,                                 -- counsel sign-off (blueprint §11)
  approved_at   timestamptz,
  check ((verified_at is null) = (verified_by is null) and (verified_at is null or source_url is not null)),
  check ((approved_at is null) = (approved_by is null))
);
alter table public.legal_citations enable row level security;
create policy legal_citations_read on public.legal_citations for select to authenticated using (true);

-- ───────────── Dispute items (one row per bureau/account or personal-info issue) ─────────────
create table public.dispute_items (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null,
  case_id             uuid not null,
  letter_id           uuid,                            -- one letter may carry several items
  round               smallint not null check (round >= 1),
  phase               smallint not null check (phase in (1, 2)),
  recipient           text not null,
  recipient_type      public.recipient_type not null,
  creditor            text,
  account_ref_masked  text,                            -- never a full account number
  item_type           text not null,                   -- personal_info, collection, charge_off, …
  disputed_fact       text not null,
  basis               public.issue_basis not null,
  strategy            public.dispute_strategy not null,
  fingerprint         text not null,                   -- recipient|account|fact, for repeat detection
  citation_ids        text[] not null default '{}',
  evidence_refs       text[] not null default '{}',
  protocol_version    text not null,
  status              public.tracker_status not null default 'prepared',
  method              public.tracker_method not null default 'not_submitted',
  actual_sent_at      date,
  submission_confirmed_by uuid,
  actual_received_at  date,
  tracking_ref        text,
  deadline_at         date,
  deadline_basis      text,
  result_date         date,
  result_evidence_ref text,
  outcome_source      text check (outcome_source in ('bureau_reported', 'report_confirmed')),
  ever_deleted        boolean not null default false,
  next_action         text,
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, case_id) references public.cases(tenant_id, id),
  foreign key (tenant_id, letter_id) references public.letters(tenant_id, id),
  check (account_ref_masked is null or account_ref_masked !~ '\d{6,}'),
  -- §01/§03: accurate negatives are never dispute targets; insufficient info → information request only.
  check (basis <> 'accurate_negative'),
  check (basis <> 'insufficient' or strategy = 'information_request')
);
create index on public.dispute_items (tenant_id, case_id, round);
create unique index one_item_per_fingerprint_round on public.dispute_items (case_id, fingerprint, round);

-- Append-only history (§08 "Maintain historical submissions … rather than overwriting").
create table public.dispute_item_events (
  id          bigint generated always as identity primary key,
  tenant_id   uuid not null,
  item_id     uuid not null,
  actor_id    uuid,
  from_status public.tracker_status,
  to_status   public.tracker_status not null,
  snapshot    jsonb not null,
  at          timestamptz not null default now(),
  foreign key (tenant_id, item_id) references public.dispute_items(tenant_id, id)
);
create trigger dispute_item_events_append_only before update or delete on public.dispute_item_events
  for each row execute function app.reject_mutation();

create function app.dispute_item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_submitted boolean := new.actual_sent_at is not null and new.submission_confirmed_by is not null
                         and new.method <> 'not_submitted';
begin
  new.updated_at := now();
  if new.status = 'deleted' then new.ever_deleted := true; end if;

  -- §08: selecting a method or planned date does not mark submitted.
  if new.status not in ('prepared','pending_client_review','ready') and not v_submitted then
    raise exception 'tracker_unconfirmed_submission: % requires an actual sent date, method and confirmation', new.status
      using errcode = 'P0001';
  end if;
  -- §08: deletion/correction only from actual results or updated reporting.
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
  -- §05: citations must be verified, counsel-approved and applicable to this recipient once an item
  -- is labelled ready or beyond (drafting may proceed while verification is pending).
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
create trigger dispute_items_guard before insert or update on public.dispute_items
  for each row execute function app.dispute_item_guard();

create function app.dispute_item_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into dispute_item_events (tenant_id, item_id, actor_id, from_status, to_status, snapshot)
    values (new.tenant_id, new.id, auth.uid(), case when tg_op = 'UPDATE' then old.status end, new.status,
            to_jsonb(new) - 'notes');
  end if;
  return new;
end $$;
create trigger dispute_items_log after insert or update on public.dispute_items
  for each row execute function app.dispute_item_log();

alter table public.dispute_items enable row level security;
alter table public.dispute_item_events enable row level security;

create policy dispute_items_read on public.dispute_items for select to authenticated using (
  app.is_company_manager(tenant_id)
  or exists (select 1 from public.cases c where c.id = case_id and c.assigned_agent_id = auth.uid())
);
create policy dispute_items_update on public.dispute_items for update to authenticated using (
  app.is_company_manager(tenant_id)
  or exists (select 1 from public.cases c where c.id = case_id and c.assigned_agent_id = auth.uid())
) with check (app.is_company_staff(tenant_id));
create policy dispute_item_events_read on public.dispute_item_events for select to authenticated using (
  app.is_company_manager(tenant_id)
  or exists (select 1 from public.dispute_items d join public.cases c on c.id = d.case_id
             where d.id = item_id and c.assigned_agent_id = auth.uid())
);

-- Consumer-facing view: the client portal can show their own tracker rows (no internal notes).
create view public.my_dispute_items with (security_invoker = true) as
  select d.id, d.round, d.recipient, d.creditor, d.account_ref_masked, d.item_type, d.status, d.method,
         d.actual_sent_at, d.actual_received_at, d.result_date
  from public.dispute_items d join public.cases c on c.id = d.case_id
  join public.consumers k on k.id = c.consumer_id
  where k.user_id = auth.uid();
create policy dispute_items_consumer_read on public.dispute_items for select to authenticated using (
  exists (select 1 from public.cases c join public.consumers k on k.id = c.consumer_id
          where c.id = case_id and k.user_id = auth.uid())
);

grant select on public.legal_citations, public.dispute_items, public.dispute_item_events, public.my_dispute_items to authenticated;
grant update on public.dispute_items to authenticated;
grant all on public.legal_citations, public.dispute_items, public.dispute_item_events to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke execute on function app.dispute_item_guard(), app.dispute_item_log() from public;
grant execute on function app.dispute_item_guard(), app.dispute_item_log() to authenticated, service_role;
