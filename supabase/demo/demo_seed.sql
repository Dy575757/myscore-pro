-- DEMO DATA ONLY. Synthetic people and accounts; no real consumer data. Never load into production.
-- Applied by scripts/db-setup.sh --demo. Fixed ids so the demo can be reset and E2E-tested.
begin;

insert into public.tenants (id, kind, name, plan_code, is_demo) values
  ('d0000000-0000-4000-8000-000000000001', 'company', 'Evergreen Credit Partners (demo)', 'starter', true)
on conflict (id) do nothing;

-- People: owner, two agents, one consumer with portal access.
insert into public.user_profiles (user_id, display_name, email) values
  ('d0000000-0000-4000-8000-0000000000a1', 'Avery Lane (company owner)', 'owner@demo.myscorepro.invalid'),
  ('d0000000-0000-4000-8000-0000000000a2', 'Casey Brooks (credit agent)', 'casey@demo.myscorepro.invalid'),
  ('d0000000-0000-4000-8000-0000000000a3', 'Morgan Reyes (credit agent)', 'morgan@demo.myscorepro.invalid'),
  ('d0000000-0000-4000-8000-0000000000e1', 'Jordan Sample (consumer)', 'jordan@demo.myscorepro.invalid')
on conflict (user_id) do nothing;

-- Two-step sign-in factors. Demo secrets are public by design; the demo screen also shows the code.
insert into public.auth_factors (user_id, secret) values
  ('d0000000-0000-4000-8000-0000000000a1', 'JBSWY3DPEHPK3PXPDEMOOWNR'),
  ('d0000000-0000-4000-8000-0000000000a2', 'JBSWY3DPEHPK3PXPDEMOAGNT'),
  ('d0000000-0000-4000-8000-0000000000a3', 'JBSWY3DPEHPK3PXPDEMOAGTB'),
  ('d0000000-0000-4000-8000-0000000000e1', 'JBSWY3DPEHPK3PXPDEMOCNSR')
on conflict (user_id) do nothing;

insert into public.memberships (tenant_id, user_id, role) values
  ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000a1', 'company_owner'),
  ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000a2', 'credit_agent'),
  ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000a3', 'credit_agent')
on conflict do nothing;

insert into public.consumers (id, tenant_id, user_id, first_name, last_name, ssn_last4) values
  ('d0000000-0000-4000-8000-0000000000c1', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000e1', 'Jordan', 'Sample', '0000'),
  ('d0000000-0000-4000-8000-0000000000c2', 'd0000000-0000-4000-8000-000000000001', null, 'Riley', 'Example', '0000')
on conflict (id) do nothing;

insert into public.consents (tenant_id, consumer_id, type, disclosure_version, evidence_hash) values
  ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c1', 'report_import', 'demo-disclosure-1', 'demo-evidence'),
  ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c2', 'report_import', 'demo-disclosure-1', 'demo-evidence');

insert into public.cases (id, tenant_id, consumer_id, assigned_agent_id, stage) values
  ('d0000000-0000-4000-8000-00000000ca51', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c1', 'd0000000-0000-4000-8000-0000000000a2', 'intake'),
  ('d0000000-0000-4000-8000-00000000ca52', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c2', 'd0000000-0000-4000-8000-0000000000a3', 'intake')
on conflict (id) do nothing;

insert into public.reports (id, tenant_id, consumer_id, source, bureau, pulled_at) values
  ('d0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c1', 'mock', 'tri_merge', '2026-11-20T15:00:00Z'),
  ('d0000000-0000-4000-8000-0000000000d2', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c2', 'mock', 'tri_merge', '2026-11-21T15:00:00Z')
on conflict (id) do nothing;

insert into public.score_snapshots (tenant_id, consumer_id, bureau, score, score_model, source, as_of) values
  ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c1', 'equifax', 584, 'MOCK-MODEL (synthetic)', 'mock-monitoring', '2026-11-20'),
  ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c1', 'experian', 571, 'MOCK-MODEL (synthetic)', 'mock-monitoring', '2026-11-20'),
  ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000c1', 'transunion', 590, 'MOCK-MODEL (synthetic)', 'mock-monitoring', '2026-11-20');

insert into public.report_accounts (id, tenant_id, report_id, consumer_id, bureau, creditor, account_ref_masked, account_type,
    ownership, status, balance_cents, credit_limit_cents, date_opened, first_delinquency, last_reported, remarks) values
  ('d0000000-0000-4000-8000-0000000000f1', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000c1',
   'equifax', 'Northwind Collections', '••••4821', 'collection', 'individual', 'Collection — open', 84200, null, '2024-01-12', '2023-05-10', '2026-11-01', 'Placed for collection'),
  ('d0000000-0000-4000-8000-0000000000f2', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000c1',
   'transunion', 'Northwind Collections', '••••4821', 'collection', 'individual', 'Collection — open', 84200, null, '2024-01-12', '2023-05-10', '2026-11-03', 'Placed for collection'),
  ('d0000000-0000-4000-8000-0000000000f3', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000c1',
   'experian', 'Harbor Bank', '••••1190', 'charge_off', 'individual', 'Charged off — paid in full', 125000, 300000, '2019-06-02', '2024-02-15', '2026-10-28', 'Paid charge-off'),
  ('d0000000-0000-4000-8000-0000000000f4', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000c1',
   'equifax', 'Old Mill Recovery', '••••3307', 'obsolete', 'individual', 'Collection — open', 41000, null, '2019-09-30', '2019-03-01', '2026-10-15', 'Placed for collection'),
  ('d0000000-0000-4000-8000-0000000000f5', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000c1',
   'transunion', 'Summit Auto Finance', '••••7733', 'late_payment', 'individual', 'Current — was 30 days late', 1120000, null, '2022-08-19', null, '2026-11-05', '30 days late 02/2025'),
  ('d0000000-0000-4000-8000-0000000000f6', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d1', 'd0000000-0000-4000-8000-0000000000c1',
   'experian', 'Brightline Telecom', 'inquiry', 'inquiry', 'individual', 'Hard inquiry 2026-06-14', null, null, '2026-06-14', null, '2026-06-14', null),
  ('d0000000-0000-4000-8000-0000000000f7', 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d2', 'd0000000-0000-4000-8000-0000000000c2',
   'experian', 'Lakeside Card Services', '••••5512', 'late_payment', 'individual', 'Current — was 60 days late', 210000, 500000, '2020-03-01', null, '2026-11-02', '60 days late 07/2024')
on conflict (id) do nothing;

-- Recipient directory. Addresses are DEMO values and MUST be verified against each bureau's current
-- official instructions before any real mailing (V2.3 §06). verified_at stays null until then.
insert into public.recipient_directory (id, name, type, address, verified_at, source_url, is_demo) values
  ('equifax', 'Equifax Information Services LLC', 'cra', 'P.O. Box 740256, Atlanta, GA 30374', null, null, true),
  ('experian', 'Experian', 'cra', 'P.O. Box 4500, Allen, TX 75013', null, null, true),
  ('transunion', 'TransUnion Consumer Solutions', 'cra', 'P.O. Box 2000, Chester, PA 19016', null, null, true)
on conflict (id) do nothing;

commit;
