-- V2.3 tracker and legal-library rules. Rolled back at the end.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\o /dev/null
begin;

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true); execute 'set local role authenticated'; end $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', true); execute 'reset role'; end $$;
create function pg_temp.expect_error(p_sql text, p_fragment text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if position(p_fragment in sqlerrm) = 0 then raise exception 'expected "%", got "%"', p_fragment, sqlerrm; end if;
    raise notice 'ok: rejected (%): %', p_fragment, left(sqlerrm, 80); return;
  end;
  raise exception 'expected error "%", but statement succeeded: %', p_fragment, p_sql;
end $$;
create function pg_temp.check(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin if not coalesce(p_cond, false) then raise exception 'FAILED: %', p_msg; end if; raise notice 'ok: %', p_msg; end $$;

insert into tenants (id, kind, name, plan_code) values ('00000000-0000-0000-0000-0000000000a0', 'company', 'Company A', 'solo'),
                                                       ('00000000-0000-0000-0000-0000000000c0', 'company', 'Company C', 'solo');
insert into memberships (tenant_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000a2', 'credit_agent'),
  ('00000000-0000-0000-0000-0000000000c0', '00000000-0000-0000-0000-0000000000c1', 'company_owner');
insert into consumers (id, tenant_id, user_id, first_name, last_name) values
  ('00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000e1', 'Test', 'Alpha');
insert into cases (id, tenant_id, consumer_id, assigned_agent_id) values
  ('00000000-0000-0000-0000-0000000ca5a1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-0000000000a2');

insert into legal_citations (id, label, summary, applies_to) values
  ('15usc1681i-a1', '15 U.S.C. § 1681i(a)(1)', 'Reinvestigation', '{cra,secondary_bureau}'),
  ('15usc1692g', '15 U.S.C. § 1692g(a)-(b)', 'Validation', '{debt_collector}');
select pg_temp.expect_error($$update legal_citations set verified_at = current_date where id = '15usc1681i-a1'$$, 'check constraint');

-- Insert helper
create function pg_temp.item(p_status tracker_status, p_basis issue_basis default 'confirmed', p_strategy dispute_strategy default 'factual',
                             p_fp text default 'cra|1234|balance', p_round int default 1) returns uuid language sql as $$
  insert into dispute_items (tenant_id, case_id, round, phase, recipient, recipient_type, creditor, account_ref_masked,
    item_type, disputed_fact, basis, strategy, fingerprint, citation_ids, protocol_version, status)
  values ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000ca5a1', p_round, 2, 'Equifax', 'cra', 'Fixture Bank', '••••1234',
    'charge_off', 'Balance should be $0', p_basis, p_strategy, p_fp, '{15usc1681i-a1}', '2.3.0', p_status)
  returning id $$;

-- Classification
select pg_temp.expect_error($$select pg_temp.item('prepared', 'accurate_negative')$$, 'dispute_items_basis_check');
select pg_temp.expect_error($$select pg_temp.item('prepared', 'insufficient', 'factual')$$, 'check constraint');
select pg_temp.item('prepared', 'insufficient', 'information_request', 'cra|5555|owner');
select pg_temp.check(true, 'insufficient info allowed as an information request');
select pg_temp.expect_error($$insert into dispute_items (tenant_id, case_id, round, phase, recipient, recipient_type, account_ref_masked, item_type, disputed_fact, basis, strategy, fingerprint, protocol_version) values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000ca5a1',1,1,'Equifax','cra','4111111111111111','x','y','confirmed','factual','fp-x','2.3.0')$$, 'account_ref_masked');

-- Statute gate: ready requires verified + approved + applicable citations
create temp table t as select pg_temp.item('prepared') as id;
select pg_temp.expect_error($$update dispute_items set status = 'ready' where id = (select id from t)$$, 'tracker_unverified_citation');
update legal_citations set verified_at = current_date, verified_by = '00000000-0000-0000-0000-0000000000f1', source_url = 'https://uscode.house.gov/' where id in ('15usc1681i-a1','15usc1692g');
select pg_temp.expect_error($$update dispute_items set status = 'ready' where id = (select id from t)$$, 'tracker_unverified_citation');
update legal_citations set approved_at = now(), approved_by = '00000000-0000-0000-0000-0000000000f2' where id in ('15usc1681i-a1','15usc1692g');
select pg_temp.expect_error($$update dispute_items set status = 'ready', citation_ids = '{15usc1692g}' where id = (select id from t)$$, 'tracker_unverified_citation');
update dispute_items set status = 'ready' where id = (select id from t);
select pg_temp.check((select status from dispute_items where id = (select id from t)) = 'ready', 'ready once citation verified, approved and applicable');

-- Submission requires actual, confirmed facts
select pg_temp.expect_error($$update dispute_items set status = 'submitted', method = 'certified_mail' where id = (select id from t)$$, 'tracker_unconfirmed_submission');
select pg_temp.expect_error($$update dispute_items set status = 'investigation_pending' where id = (select id from t)$$, 'tracker_unconfirmed_submission');
update dispute_items set status = 'submitted', method = 'certified_mail', actual_sent_at = '2026-11-01',
  submission_confirmed_by = '00000000-0000-0000-0000-0000000000a2' where id = (select id from t);
select pg_temp.check(true, 'confirmed submission accepted');

-- No response needs receipt + passed deadline
select pg_temp.expect_error($$update dispute_items set status = 'no_response' where id = (select id from t)$$, 'tracker_premature_no_response');
select pg_temp.expect_error($$update dispute_items set status = 'no_response', actual_received_at = '2026-11-03', deadline_at = current_date + 1 where id = (select id from t)$$, 'tracker_premature_no_response');

-- Outcomes need evidence
select pg_temp.expect_error($$update dispute_items set status = 'deleted' where id = (select id from t)$$, 'tracker_unsupported_outcome');
select pg_temp.expect_error($$update dispute_items set status = 'reinserted' where id = (select id from t)$$, 'tracker_invalid_reinsertion');
update dispute_items set status = 'deleted', result_date = '2026-12-01', result_evidence_ref = 'resp-1', outcome_source = 'bureau_reported' where id = (select id from t);
update dispute_items set status = 'reinserted' where id = (select id from t);
select pg_temp.check((select ever_deleted from dispute_items where id = (select id from t)), 'reinsertion allowed after deletion');

-- History is append-only and complete
select pg_temp.check((select array_agg(to_status::text order by id) from dispute_item_events where item_id = (select id from t))
  = array['prepared','ready','submitted','deleted','reinserted'], 'event history records every status change in order');
select pg_temp.expect_error($$update dispute_item_events set to_status = 'resolved'$$, 'append_only');
select pg_temp.expect_error($$delete from dispute_item_events$$, 'append_only');

-- Repeat guard: same fingerprint twice in one round rejected; next round is a new row
select pg_temp.expect_error($$select pg_temp.item('prepared')$$, 'one_item_per_fingerprint_round');
select pg_temp.item('prepared', p_round => 2);
select pg_temp.check(true, 'round 2 creates a new tracked row, history preserved');

-- RLS: assigned agent sees items; other tenant and consumer-other do not; consumer sees own via view
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from dispute_items) = 3, 'assigned agent sees case items');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from dispute_items) = 0, 'other tenant sees no items');
select pg_temp.check((select count(*) from dispute_item_events) = 0, 'other tenant sees no item history');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from my_dispute_items) = 3, 'consumer sees own tracker rows through the portal view');
select pg_temp.as_service();

\o
\echo ALL_ACCEPTANCE_TESTS_PASSED
rollback;
