-- Acceptance tests for the foundation migration. Run with ON_ERROR_STOP=1; any failed
-- assertion raises and aborts. Everything runs in one transaction and is rolled back.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\o /dev/null
begin;

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'reset role';
end $$;
create function pg_temp.expect_error(p_sql text, p_fragment text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_fragment in sqlerrm) = 0 then
      raise exception 'expected error containing "%", got "%"', p_fragment, sqlerrm;
    end if;
    raise notice 'ok: rejected (%): %', p_fragment, left(sqlerrm, 80);
    return;
  end;
  raise exception 'expected error containing "%", but statement succeeded: %', p_fragment, p_sql;
end $$;
create function pg_temp.check(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'FAILED: %', p_msg; end if;
  raise notice 'ok: %', p_msg;
end $$;

-- ── Fixtures (as service role) ──
insert into tenants (id, kind, name) values ('00000000-0000-0000-0000-0000000000f0', 'platform', 'High Rise');
insert into tenants (id, kind, name, plan_code) values ('00000000-0000-0000-0000-0000000000b0', 'bureau', 'Bureau B', 'bureau');
insert into tenants (id, kind, name, plan_code, parent_bureau_id)
  values ('00000000-0000-0000-0000-0000000000a0', 'company', 'Company A', 'solo', '00000000-0000-0000-0000-0000000000b0');
insert into tenants (id, kind, name, plan_code) values ('00000000-0000-0000-0000-0000000000c0', 'company', 'Company C', 'starter');

-- users: a1 owner A, a2 agent A, a3 other agent A, a4 referral A, c1 owner C, b1 bureau owner, e1 consumer, s1 super admin
insert into memberships (tenant_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000a1', 'company_owner'),
  ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000a2', 'credit_agent'),
  ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000a3', 'credit_agent'),
  ('00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000a4', 'referral_partner'),
  ('00000000-0000-0000-0000-0000000000c0', '00000000-0000-0000-0000-0000000000c1', 'company_owner'),
  ('00000000-0000-0000-0000-0000000000b0', '00000000-0000-0000-0000-0000000000b1', 'bureau_owner'),
  ('00000000-0000-0000-0000-0000000000f0', '00000000-0000-0000-0000-0000000000f1', 'super_admin');

insert into consumers (id, tenant_id, user_id, first_name, last_name, ssn_last4) values
  ('00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000000e1', 'Test', 'Alpha', '1234'),
  ('00000000-0000-0000-0000-00000000e0a2', '00000000-0000-0000-0000-0000000000a0', null, 'Test', 'Beta', '5678'),
  ('00000000-0000-0000-0000-00000000e0c1', '00000000-0000-0000-0000-0000000000c0', null, 'Test', 'Gamma', '9012');
insert into cases (id, tenant_id, consumer_id, assigned_agent_id) values
  ('00000000-0000-0000-0000-0000000ca5a1', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000ca5a2', '00000000-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-00000000e0a2', '00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000ca5c1', '00000000-0000-0000-0000-0000000000c0', '00000000-0000-0000-0000-00000000e0c1', null);

-- ── IC-1: cross-tenant reads fail ──
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from consumers) = 1, 'owner C sees only its 1 consumer');
select pg_temp.check((select count(*) from consumers where tenant_id = '00000000-0000-0000-0000-0000000000a0') = 0, 'owner C cannot read company A consumers');
select pg_temp.check((select count(*) from cases where tenant_id = '00000000-0000-0000-0000-0000000000a0') = 0, 'owner C cannot read company A cases');
select pg_temp.expect_error($$insert into consumers (tenant_id, first_name, last_name) values ('00000000-0000-0000-0000-0000000000a0','X','Y')$$, 'row-level security');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from consumers) = 2, 'owner A sees both company A consumers');

-- RO-5: assigned-case access
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from consumers) = 1, 'agent a2 sees only assigned consumer');
select pg_temp.check((select count(*) from cases) = 1, 'agent a2 sees only assigned case');

-- referral partner: no client data, no seat
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select count(*) from consumers) = 0, 'referral partner sees no consumers');

-- consumer sees self only
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from consumers) = 1 and (select last_name from consumers) = 'Alpha', 'consumer sees only own record');

-- RO-3 / SB-3: bureau sees aggregates only
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from consumers) = 0, 'bureau owner cannot read consumer rows');
select pg_temp.check((select count(*) from app.bureau_company_stats('00000000-0000-0000-0000-0000000000b0')) = 1, 'bureau owner gets aggregate row for child company');
select pg_temp.check((select active_clients from app.bureau_company_stats('00000000-0000-0000-0000-0000000000b0')) = 2, 'aggregate counts 2 active clients');

-- super admin has no blanket consumer access (support access is a separate, logged grant)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select count(*) from consumers) = 0, 'super admin has no implicit consumer access');
select pg_temp.check((select count(*) from tenants) = 4, 'super admin can list tenants');

-- anonymous sees nothing
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from consumers) = 0, 'anonymous JWT sees no consumers');

-- RO-5: revocation is immediate
select pg_temp.as_service();
update memberships set revoked_at = now() where user_id = '00000000-0000-0000-0000-0000000000a2';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from consumers) = 0, 'revoked agent immediately loses access');
select pg_temp.as_service();
update memberships set revoked_at = null where user_id = '00000000-0000-0000-0000-0000000000a2';

-- ── Seats & capacity (RO-2, PR-2, MO-4) ──
select pg_temp.check(app.seat_count('00000000-0000-0000-0000-0000000000a0') = 3, 'referral partner does not consume a seat (3 seats)');
insert into consumers (tenant_id, first_name, last_name)
  select '00000000-0000-0000-0000-0000000000a0', 'Fill', 'Er' || g from generate_series(1, 8) g;  -- 10/10 (solo)
select pg_temp.expect_error($$insert into consumers (tenant_id, first_name, last_name) values ('00000000-0000-0000-0000-0000000000a0','Over','Limit')$$, 'capacity_exceeded');
insert into consumers (tenant_id, first_name, last_name, scope) values ('00000000-0000-0000-0000-0000000000a0','Mon','Only','monitoring_only');
select pg_temp.check(true, 'monitoring-only client does not consume a repair slot');
update consumers set archived_at = now() where last_name = 'Er1';
insert into consumers (tenant_id, first_name, last_name) values ('00000000-0000-0000-0000-0000000000a0','After','Archive');
select pg_temp.check(true, 'archiving frees a slot');
select pg_temp.expect_error($$update consumers set archived_at = null where last_name = 'Er1'$$, 'capacity_exceeded');

-- ── IC-4: missing consent blocks import ──
select pg_temp.expect_error($$insert into reports (tenant_id, consumer_id, source, bureau, pulled_at) values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-00000000e0a1','mock','equifax',now())$$, 'consent_required');
insert into consents (tenant_id, consumer_id, type, disclosure_version, evidence_hash)
  values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-00000000e0a1','report_import','v0-draft','deadbeef');
insert into reports (tenant_id, consumer_id, source, bureau, pulled_at)
  values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-00000000e0a1','mock','equifax',now());
select pg_temp.check(true, 'import succeeds once consent exists');
update consents set revoked_at = now() where consumer_id = '00000000-0000-0000-0000-00000000e0a1';
select pg_temp.expect_error($$insert into reports (tenant_id, consumer_id, source, bureau, pulled_at) values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-00000000e0a1','mock','experian',now())$$, 'consent_required');

-- composite FK: a case cannot reference another tenant's consumer
select pg_temp.expect_error($$insert into cases (tenant_id, consumer_id) values ('00000000-0000-0000-0000-0000000000c0','00000000-0000-0000-0000-00000000e0a1')$$, 'foreign key');

-- ── Letters, approvals (IC-3, RO-4) ──
insert into letters (id, tenant_id, case_id, recipient, body, status) values
  ('00000000-0000-0000-0000-0000000001e1','00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000ca5a1','Equifax','Original body {{SSN_LAST4}}','qc_passed');
select pg_temp.expect_error($$insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by) values ('00000000-0000-0000-0000-0000000000a0','letter_final','00000000-0000-0000-0000-0000000ca5a1','00000000-0000-0000-0000-0000000001e1','wronghash','00000000-0000-0000-0000-0000000000a2')$$, 'approval_stale');
select pg_temp.expect_error($$insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by) select '00000000-0000-0000-0000-0000000000a0','letter_final','00000000-0000-0000-0000-0000000ca5a1',id,body_hash,'00000000-0000-0000-0000-0000000000a4' from letters where id='00000000-0000-0000-0000-0000000001e1'$$, 'approval_forbidden');
select pg_temp.expect_error($$insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by) select '00000000-0000-0000-0000-0000000000a0','letter_final','00000000-0000-0000-0000-0000000ca5a1',id,body_hash,null from letters where id='00000000-0000-0000-0000-0000000001e1'$$, 'approval_forbidden');
insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by)
  select '00000000-0000-0000-0000-0000000000a0','letter_final','00000000-0000-0000-0000-0000000ca5a1',id,body_hash,'00000000-0000-0000-0000-0000000000a2'
  from letters where id='00000000-0000-0000-0000-0000000001e1';
select pg_temp.check(app.letter_is_approved('00000000-0000-0000-0000-0000000001e1'), 'letter approved by assigned human agent');

-- edit as the assigned agent through RLS → approval invalidated
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
update letters set body = 'Edited body {{SSN_LAST4}}' where id = '00000000-0000-0000-0000-0000000001e1';
select pg_temp.as_service();
select pg_temp.check(not app.letter_is_approved('00000000-0000-0000-0000-0000000001e1'), 'IC-3: edited letter is no longer approved');
select pg_temp.check((select status from letters where id='00000000-0000-0000-0000-0000000001e1') = 'draft', 'edited letter returns to draft');
select pg_temp.check((select invalidated_reason from approvals where letter_id='00000000-0000-0000-0000-0000000001e1') = 'content_changed', 'approval row records invalidation');
-- recipient change also invalidates
update letters set status = 'qc_passed' where id='00000000-0000-0000-0000-0000000001e1';
insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by)
  select tenant_id,'letter_final',case_id,id,body_hash,'00000000-0000-0000-0000-0000000000a2' from letters where id='00000000-0000-0000-0000-0000000001e1';
update letters set recipient = 'Experian' where id='00000000-0000-0000-0000-0000000001e1';
select pg_temp.check(not app.letter_is_approved('00000000-0000-0000-0000-0000000001e1'), 'IC-3: recipient change invalidates approval');
-- QC gate: cannot approve a draft
select pg_temp.expect_error($$insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by) select tenant_id,'letter_final',case_id,id,body_hash,'00000000-0000-0000-0000-0000000000a2' from letters where id='00000000-0000-0000-0000-0000000001e1'$$, 'approval_blocked');

-- ── IC-5 + ML-2: wallet ──
update letters set status = 'qc_passed' where id='00000000-0000-0000-0000-0000000001e1';
insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by)
  select tenant_id,'letter_final',case_id,id,body_hash,'00000000-0000-0000-0000-0000000000a1' from letters where id='00000000-0000-0000-0000-0000000001e1';
insert into letters (id, tenant_id, case_id, recipient, body) values
  ('00000000-0000-0000-0000-0000000001e2','00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000ca5a1','TransUnion','Unapproved');

select pg_temp.expect_error($$select app.mail_reserve('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000001e1','certified',950,'mock','k1')$$, 'insufficient_credits');
select app.wallet_top_up('00000000-0000-0000-0000-0000000000a0', 1000, 'topup-1');
select app.wallet_top_up('00000000-0000-0000-0000-0000000000a0', 1000, 'topup-1');  -- replay
select pg_temp.check((select available_cents from wallets where tenant_id='00000000-0000-0000-0000-0000000000a0') = 1000, 'replayed top-up credited once');
select pg_temp.expect_error($$select app.mail_reserve('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000001e2','first_class',250,'mock','k-unapproved')$$, 'approval_required');
select pg_temp.expect_error($$select app.mail_reserve('00000000-0000-0000-0000-0000000000c0','00000000-0000-0000-0000-0000000001e1','first_class',250,'mock','k-x')$$, 'not_found');

create temp table t_order as select app.mail_reserve('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000001e1','certified',950,'mock','k1') as id;
select pg_temp.check((select app.mail_reserve('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000001e1','certified',950,'mock','k1')) = (select id from t_order), 'reserve replay returns same order');
select pg_temp.check((select available_cents = 50 and reserved_cents = 950 from wallets where tenant_id='00000000-0000-0000-0000-0000000000a0'), 'reserve moves 950 to reserved');
select pg_temp.expect_error($$select app.mail_reserve('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000001e1','first_class',10,'mock','k2')$$, 'one_live_order_per_letter');

select pg_temp.check(app.mail_finalize((select id from t_order), true, 'prov_123'), 'settle on acceptance');
select pg_temp.check(not app.mail_finalize((select id from t_order), true, 'prov_123'), 'IC-2: duplicate acceptance webhook is a no-op');
select pg_temp.check(not app.mail_finalize((select id from t_order), false), 'late failure after acceptance cannot refund');
select pg_temp.check((select available_cents = 50 and reserved_cents = 0 from wallets where tenant_id='00000000-0000-0000-0000-0000000000a0'), 'balance after settle: 50 available, 0 reserved');
select pg_temp.check((select count(*) from wallet_ledger where entry = 'settle') = 1, 'exactly one settle entry');
select pg_temp.check((select status from letters where id='00000000-0000-0000-0000-0000000001e1') = 'mailed', 'letter marked mailed');
select pg_temp.expect_error($$update letters set body = 'tamper' where id='00000000-0000-0000-0000-0000000001e1'$$, 'letter_locked');

-- release path
update letters set status='qc_passed' where id='00000000-0000-0000-0000-0000000001e2';
insert into approvals (tenant_id, kind, case_id, letter_id, content_hash, approved_by)
  select tenant_id,'letter_final',case_id,id,body_hash,'00000000-0000-0000-0000-0000000000a2' from letters where id='00000000-0000-0000-0000-0000000001e2';
select app.wallet_top_up('00000000-0000-0000-0000-0000000000a0', 500, 'topup-2');
create temp table t_order2 as select app.mail_reserve('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000001e2','first_class',250,'mock','k3') as id;
select pg_temp.check(app.mail_finalize((select id from t_order2), false), 'release on provider failure');
select pg_temp.check((select available_cents = 550 and reserved_cents = 0 from wallets where tenant_id='00000000-0000-0000-0000-0000000000a0'), 'released credits return to available');
select pg_temp.check((select count(*) from app.wallet_reconcile()) = 0, 'wallet reconciles exactly against ledger');

-- ML-3: immutable ledger and audit
select pg_temp.expect_error($$update wallet_ledger set amount_cents = 1$$, 'append_only');
select pg_temp.expect_error($$delete from wallet_ledger$$, 'append_only');
insert into audit_events (actor_kind, action) values ('system', 'test');
select pg_temp.expect_error($$delete from audit_events$$, 'append_only');

-- IC-2: webhook dedupe at storage layer
insert into webhook_events (provider, event_id, payload_sha256) values ('stripe', 'evt_1', 'h');
select pg_temp.expect_error($$insert into webhook_events (provider, event_id, payload_sha256) values ('stripe', 'evt_1', 'h')$$, 'duplicate key');

-- wallet RLS: agents cannot read wallets, owners can; other tenant cannot
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from wallets) = 0, 'agent cannot read wallet');
select pg_temp.check((select count(*) from webhook_events) = 0, 'authenticated users cannot read webhook store');
select pg_temp.expect_error($$select app.wallet_top_up('00000000-0000-0000-0000-0000000000a0', 100000, 'evil')$$, 'permission denied');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select available_cents from wallets) = 550, 'owner reads own wallet');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from wallets) = 0, 'other tenant cannot read wallet');
select pg_temp.as_service();

-- SA-4: protocol cannot be active without an approver; only one active
select pg_temp.expect_error($$insert into protocol_versions (name, version, status, content_ref, content_sha256) values ('ai_disputer','2.3.0','active','vault://x','h')$$, 'check constraint');

\o
\echo ALL_ACCEPTANCE_TESTS_PASSED
rollback;
