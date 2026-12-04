-- Agent workspace: stage gates, strategy approval, column-level writes, submission guard. Rolled back.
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

-- a0 company: a1 owner, a2 agent (assigned), a3 other agent; e1 consumer
insert into tenants (id, kind, name, plan_code) values ('00000000-0000-0000-0000-0000000000a0', 'company', 'Company A', 'solo');
insert into memberships (tenant_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000a1', 'company_owner'),
  ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000a2', 'credit_agent'),
  ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000a3', 'credit_agent');
insert into consumers (id, tenant_id, user_id, first_name, last_name) values
  ('00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000e1', 'Test', 'Alpha');
insert into cases (id, tenant_id, consumer_id, assigned_agent_id, stage) values
  ('00000000-0000-0000-0000-0000000ca5a1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-0000000000a2', 'intake');

-- ── Stage gates ──
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error($$update cases set stage = 'letters' where id = '00000000-0000-0000-0000-0000000ca5a1'$$, 'case_stage_invalid');
select pg_temp.expect_error($$update cases set stage = 'strategy' where id = '00000000-0000-0000-0000-0000000ca5a1'$$, 'authorized report');
select pg_temp.expect_error($$update cases set round = 5 where id = '00000000-0000-0000-0000-0000000ca5a1'$$, 'permission denied');
select pg_temp.expect_error($$update cases set assigned_agent_id = '00000000-0000-0000-0000-0000000000a2' where id = '00000000-0000-0000-0000-0000000ca5a1'$$, 'permission denied');

select pg_temp.as_service();
insert into consents (tenant_id, consumer_id, type, disclosure_version, evidence_hash)
  values ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-00000000e0a1', 'report_import', 'demo-1', 'h');
insert into reports (id, tenant_id, consumer_id, source, bureau, pulled_at)
  values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-00000000e0a1', 'mock', 'tri_merge', now());
insert into report_accounts (id, tenant_id, report_id, consumer_id, bureau, creditor, account_ref_masked, account_type, status)
  values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000d1',
          '00000000-0000-0000-0000-00000000e0a1', 'equifax', 'Fixture Bank', '••••1234', 'charge_off', 'Charged off');
select pg_temp.expect_error($$insert into report_accounts (tenant_id, report_id, consumer_id, bureau, creditor, account_ref_masked, account_type, status) values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-00000000e0a1','equifax','X','4111111111111111','charge_off','x')$$, 'account_ref_masked');

-- intake: the assigned agent records answers as themselves; another agent cannot
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error($$update cases set stage = 'strategy' where id = '00000000-0000-0000-0000-0000000ca5a1'$$, 'intake must confirm');
insert into intake_answers (tenant_id, case_id, report_account_id, answer, updated_by)
  values ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000ca5a1', '00000000-0000-0000-0000-0000000000d2', 'disputes', '00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error($$insert into case_intake (case_id, tenant_id, identity_confirmed, authorization_confirmed, confirmed_by) values ('00000000-0000-0000-0000-0000000ca5a1','00000000-0000-0000-0000-0000000000a0',true,true,'00000000-0000-0000-0000-0000000000a1')$$, 'row-level security');
insert into case_intake (case_id, tenant_id, identity_confirmed, authorization_confirmed, confirmed_by, confirmed_at)
  values ('00000000-0000-0000-0000-0000000ca5a1', '00000000-0000-0000-0000-0000000000a0', true, true, '00000000-0000-0000-0000-0000000000a2', now());
select pg_temp.check((select count(*) from report_accounts) = 1, 'assigned agent sees the report accounts');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select count(*) from intake_answers) = 0 and (select count(*) from report_accounts) = 0, 'unassigned agent sees no intake or report accounts');
select pg_temp.expect_error($$insert into intake_answers (tenant_id, case_id, report_account_id, answer, updated_by) values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000ca5a1','00000000-0000-0000-0000-0000000000d2','paid','00000000-0000-0000-0000-0000000000a3')$$, 'row-level security');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from strategies) = 0 and (select count(*) from audit_findings) = 0, 'consumer cannot read internal strategy or findings');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
update cases set stage = 'strategy' where id = '00000000-0000-0000-0000-0000000ca5a1';
select pg_temp.check((select stage from cases where id = '00000000-0000-0000-0000-0000000ca5a1') = 'strategy', 'intake → strategy once report, consent, identity and authorization are confirmed');
select pg_temp.expect_error($$update cases set stage = 'letters' where id = '00000000-0000-0000-0000-0000000ca5a1'$$, 'approve the strategy');

-- ── Strategy approval: by a human, of exactly the stored content ──
select pg_temp.as_service();
insert into strategies (id, tenant_id, case_id, round, option, output, content_hash, protocol_version, generated_by) values
  ('00000000-0000-0000-0000-0000000005a1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000ca5a1', 1, 'A', '{"items":[]}', 'hash-a', '2.3.0', 'mock'),
  ('00000000-0000-0000-0000-0000000005a2', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000ca5a1', 1, 'B', '{"items":[]}', 'hash-b', '2.3.0', 'mock');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error($$insert into approvals (tenant_id, kind, case_id, strategy_id, content_hash, approved_by) values ('00000000-0000-0000-0000-0000000000a0','strategy','00000000-0000-0000-0000-0000000ca5a1','00000000-0000-0000-0000-0000000005a1','hash-a','00000000-0000-0000-0000-0000000000a1')$$, 'row-level security');
select pg_temp.expect_error($$insert into approvals (tenant_id, kind, case_id, strategy_id, content_hash, approved_by) values ('00000000-0000-0000-0000-0000000000a0','strategy','00000000-0000-0000-0000-0000000ca5a1','00000000-0000-0000-0000-0000000005a1','tampered','00000000-0000-0000-0000-0000000000a2')$$, 'approval_stale');
select pg_temp.expect_error($$insert into approvals (tenant_id, kind, case_id, content_hash, approved_by) values ('00000000-0000-0000-0000-0000000000a0','strategy','00000000-0000-0000-0000-0000000ca5a1','hash-a','00000000-0000-0000-0000-0000000000a2')$$, 'approvals_strategy_ref');
insert into approvals (tenant_id, kind, case_id, strategy_id, content_hash, approved_by)
  values ('00000000-0000-0000-0000-0000000000a0', 'strategy', '00000000-0000-0000-0000-0000000ca5a1', '00000000-0000-0000-0000-0000000005a1', 'hash-a', '00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select status from strategies where id = '00000000-0000-0000-0000-0000000005a1') = 'approved', 'approved option is marked approved');
select pg_temp.check((select status from strategies where id = '00000000-0000-0000-0000-0000000005a2') = 'superseded', 'other options are superseded');
select pg_temp.expect_error($$insert into approvals (tenant_id, kind, case_id, strategy_id, content_hash, approved_by) values ('00000000-0000-0000-0000-0000000000a0','strategy','00000000-0000-0000-0000-0000000ca5a1','00000000-0000-0000-0000-0000000005a2','hash-b','00000000-0000-0000-0000-0000000000a2')$$, 'not awaiting approval');
update cases set stage = 'letters' where id = '00000000-0000-0000-0000-0000000ca5a1';
select pg_temp.check((select stage from cases where id = '00000000-0000-0000-0000-0000000ca5a1') = 'letters', 'strategy → letters after human strategy approval');

-- ── Letters: browser sessions can edit text, not QC status; tracker needs final approval ──
select pg_temp.as_service();
insert into letters (id, tenant_id, case_id, recipient, body, status) values
  ('00000000-0000-0000-0000-0000000001e1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000ca5a1', 'Equifax', 'Body', 'draft');
insert into dispute_items (id, tenant_id, case_id, letter_id, round, phase, recipient, recipient_type, creditor, account_ref_masked,
    item_type, disputed_fact, basis, strategy, fingerprint, citation_ids, protocol_version, status)
  values ('00000000-0000-0000-0000-00000000017a', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000ca5a1',
          '00000000-0000-0000-0000-0000000001e1', 1, 2, 'Equifax', 'cra', 'Fixture Bank', '••••1234', 'charge_off',
          'Balance should be $0', 'confirmed', 'factual', 'cra|1234|balance', '{15usc1681i-a1}', '2.3.0', 'ready');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error($$update letters set status = 'qc_passed' where id = '00000000-0000-0000-0000-0000000001e1'$$, 'permission denied');
select pg_temp.expect_error($$update dispute_items set citation_ids = '{15usc1681e-b}' where id = '00000000-0000-0000-0000-00000000017a'$$, 'permission denied');
select pg_temp.expect_error($$update cases set stage = 'tracker' where id = '00000000-0000-0000-0000-0000000ca5a1'$$, 'final human approval');
select pg_temp.expect_error($$update dispute_items set status = 'submitted', method = 'certified_mail', actual_sent_at = current_date, submission_confirmed_by = '00000000-0000-0000-0000-0000000000a2' where id = '00000000-0000-0000-0000-00000000017a'$$, 'tracker_letter_not_approved');

select pg_temp.as_service();
update letters set status = 'qc_passed' where id = '00000000-0000-0000-0000-0000000001e1';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by)
  select tenant_id, 'letter_final', case_id, id, body_hash, '00000000-0000-0000-0000-0000000000a2' from letters where id = '00000000-0000-0000-0000-0000000001e1';
select pg_temp.check(app.letter_is_approved('00000000-0000-0000-0000-0000000001e1'), 'assigned agent gives final letter approval as themselves');
update cases set stage = 'tracker' where id = '00000000-0000-0000-0000-0000000ca5a1';
select pg_temp.check((select stage from cases where id = '00000000-0000-0000-0000-0000000ca5a1') = 'tracker', 'letters → tracker after final approval');
select pg_temp.expect_error($$update dispute_items set status = 'submitted', method = 'certified_mail', actual_sent_at = current_date, submission_confirmed_by = '00000000-0000-0000-0000-0000000000a1' where id = '00000000-0000-0000-0000-00000000017a'$$, 'tracker_confirmation_forged');
update dispute_items set status = 'submitted', method = 'certified_mail', actual_sent_at = current_date,
  submission_confirmed_by = '00000000-0000-0000-0000-0000000000a2' where id = '00000000-0000-0000-0000-00000000017a';
select pg_temp.check((select status from dispute_items where id = '00000000-0000-0000-0000-00000000017a') = 'submitted', 'agent records an actual, self-confirmed submission');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from my_dispute_items) = 1, 'consumer sees their own tracker row');

-- a new strategy after results starts the next round
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
update cases set stage = 'strategy' where id = '00000000-0000-0000-0000-0000000ca5a1';
select pg_temp.check((select round from cases where id = '00000000-0000-0000-0000-0000000ca5a1') = 2, 'tracker → strategy opens round 2');

-- audit writer: the actor is always the signed-in user, and only within their own tenant
select app.audit('00000000-0000-0000-0000-0000000000a0', 'test.action', 'case:1', '{}');
select pg_temp.as_service();
select pg_temp.check((select actor_id from audit_events where action = 'test.action') = '00000000-0000-0000-0000-0000000000a2', 'audit event records the signed-in actor');
select pg_temp.expect_error($$select app.audit('00000000-0000-0000-0000-0000000000a0', 'x', null)$$, 'audit_no_actor');
insert into tenants (id, kind, name, plan_code) values ('00000000-0000-0000-0000-0000000000c0', 'company', 'Company C', 'solo');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error($$select app.audit('00000000-0000-0000-0000-0000000000c0', 'x', null)$$, 'audit_forbidden');
select pg_temp.expect_error($$insert into audit_events (actor_kind, action) values ('user','forged')$$, 'permission denied');

-- sign-in factors are never readable by a session
select pg_temp.expect_error($$select * from auth_factors$$, 'permission denied');

\o
\echo ALL_ACCEPTANCE_TESTS_PASSED
rollback;
