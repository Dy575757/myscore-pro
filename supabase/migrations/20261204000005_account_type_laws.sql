-- Owner decision 2026-12-04: the AI applies the specific laws for each type of negative account.
-- Code selects the applicable laws per item (src/server/legal/selection.ts); this table is the
-- database's outer bound, so no item can cite a law that doesn't belong to its account type.

create table public.account_type_citations (
  account_type text not null check (account_type in ('personal_info','collection','charge_off','late_payment','obsolete',
    'inquiry','reinsertion','identity_theft','student_loan','repossession','bankruptcy','secondary_freeze')),
  citation_id  text not null references public.legal_citations(id) on delete cascade,
  primary key (account_type, citation_id)
);
alter table public.account_type_citations enable row level security;
create policy account_type_citations_read on public.account_type_citations for select to authenticated using (true);
grant select on public.account_type_citations to authenticated;
grant all on public.account_type_citations to service_role;

alter table public.dispute_items add constraint dispute_items_item_type_check check (item_type in (
  'personal_info','collection','charge_off','late_payment','obsolete','inquiry','reinsertion','identity_theft',
  'student_loan','repossession','bankruptcy','secondary_freeze'));

create function app.dispute_item_account_laws() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_bad text;
begin
  select string_agg(cid, ', ') into v_bad
    from unnest(new.citation_ids) cid
    where not exists (select 1 from account_type_citations a where a.account_type = new.item_type and a.citation_id = cid);
  if v_bad is not null then
    raise exception 'tracker_citation_not_for_account_type: % not applicable to a % item', v_bad, new.item_type
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger dispute_items_account_laws before insert or update of citation_ids, item_type on public.dispute_items
  for each row execute function app.dispute_item_account_laws();
revoke execute on function app.dispute_item_account_laws() from public;
grant execute on function app.dispute_item_account_laws() to authenticated, service_role;
