-- T9: led_member_ids() và policy dùng mảng thành viên nhóm phải cho kết quả
-- GIỐNG HỆT is_leader_of() (chỉ nhanh hơn). Dữ liệu tự tạo, rollback cuối file.
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.create_user(p_id uuid, p_email text, p_role public.app_role, p_active boolean default true)
returns uuid language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          '{"provider":"email"}', jsonb_build_object('full_name', p_email), now(), now());
  if p_role is not null then
    insert into public.user_roles (user_id, role) values (p_id, p_role);
  end if;
  if not p_active then
    update public.profiles set is_active = false, deactivated_at = now() where id = p_id;
  end if;
  return p_id;
end $$;

create function tests.login(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_id::text, 'role', 'authenticated')::text, true);
end $$;

create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- Nhóm A: leader la, sale sa1, sa2.  Nhóm B: leader lb, sale sb1; la cũng là THÀNH VIÊN (không leader) nhóm B.
-- Leader bị khóa lx (leader nhóm A). Ngoài nhóm: director d, sale s0.
select tests.create_user('29000000-0000-4000-8000-0000000000a0', 'la@t9.local', 'sale_leader');
select tests.create_user('29000000-0000-4000-8000-0000000000a1', 'sa1@t9.local', 'sale');
select tests.create_user('29000000-0000-4000-8000-0000000000a2', 'sa2@t9.local', 'sale');
select tests.create_user('29000000-0000-4000-8000-0000000000b0', 'lb@t9.local', 'sale_leader');
select tests.create_user('29000000-0000-4000-8000-0000000000b1', 'sb1@t9.local', 'sale');
select tests.create_user('29000000-0000-4000-8000-0000000000c0', 'lx@t9.local', 'sale_leader', false);
select tests.create_user('29000000-0000-4000-8000-0000000000d0', 'd@t9.local', 'director');
select tests.create_user('29000000-0000-4000-8000-0000000000e0', 's0@t9.local', 'sale');

insert into public.teams (id, name) values
  ('39000000-0000-4000-8000-00000000000a', 'T9 nhóm A'),
  ('39000000-0000-4000-8000-00000000000b', 'T9 nhóm B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('39000000-0000-4000-8000-00000000000a', '29000000-0000-4000-8000-0000000000a0', true),
  ('39000000-0000-4000-8000-00000000000a', '29000000-0000-4000-8000-0000000000a1', false),
  ('39000000-0000-4000-8000-00000000000a', '29000000-0000-4000-8000-0000000000a2', false),
  ('39000000-0000-4000-8000-00000000000a', '29000000-0000-4000-8000-0000000000c0', true),
  ('39000000-0000-4000-8000-00000000000b', '29000000-0000-4000-8000-0000000000b0', true),
  ('39000000-0000-4000-8000-00000000000b', '29000000-0000-4000-8000-0000000000b1', false),
  ('39000000-0000-4000-8000-00000000000b', '29000000-0000-4000-8000-0000000000a0', false);

-- Khách: của la, sa1, sa2 (nhóm A), lb, sb1 (nhóm B), s0 (ngoài nhóm), 1 khách trong kho, 1 khách sa1 đã xóa mềm.
insert into public.customers (id, full_name, phone, source_id, owner_id) values
  ('49000000-0000-4000-8000-0000000000a0', 'K la',  '0901900000', (select id from public.lead_sources limit 1), '29000000-0000-4000-8000-0000000000a0'),
  ('49000000-0000-4000-8000-0000000000a1', 'K sa1', '0901900001', (select id from public.lead_sources limit 1), '29000000-0000-4000-8000-0000000000a1'),
  ('49000000-0000-4000-8000-0000000000a2', 'K sa2', '0901900002', (select id from public.lead_sources limit 1), '29000000-0000-4000-8000-0000000000a2'),
  ('49000000-0000-4000-8000-0000000000b0', 'K lb',  '0901900003', (select id from public.lead_sources limit 1), '29000000-0000-4000-8000-0000000000b0'),
  ('49000000-0000-4000-8000-0000000000b1', 'K sb1', '0901900004', (select id from public.lead_sources limit 1), '29000000-0000-4000-8000-0000000000b1'),
  ('49000000-0000-4000-8000-0000000000e0', 'K s0',  '0901900005', (select id from public.lead_sources limit 1), '29000000-0000-4000-8000-0000000000e0'),
  ('49000000-0000-4000-8000-000000000000', 'K kho', '0901900006', (select id from public.lead_sources limit 1), null),
  ('49000000-0000-4000-8000-0000000000ad', 'K xóa', '0901900007', (select id from public.lead_sources limit 1), '29000000-0000-4000-8000-0000000000a1');
update public.customers set deleted_at = now() where id = '49000000-0000-4000-8000-0000000000ad';

-- Deal: sa1 đã thắng (credited_to = sa1) nhưng khách đã chuyển sang s0 (ngoài nhóm).
-- Tắt trigger khi dựng dữ liệu để đặt thẳng trạng thái Thắng.
set local session_replication_role = replica;
insert into public.deals (id, customer_id, title, stage, list_amount, owner_id, credited_to, credited_at, contract_signed_date, revenue_month, approved_at, approved_by) values
  ('59000000-0000-4000-8000-000000000001', '49000000-0000-4000-8000-0000000000e0', 'Deal sa1 thắng, khách đã chuyển', 'thang', 1000000,
   '29000000-0000-4000-8000-0000000000a1', '29000000-0000-4000-8000-0000000000a1', now(), current_date, date_trunc('month', current_date)::date, now(), '29000000-0000-4000-8000-0000000000a0'),
  ('59000000-0000-4000-8000-000000000002', '49000000-0000-4000-8000-0000000000e0', 'Deal của s0', 'moi', 1000000,
   '29000000-0000-4000-8000-0000000000e0', null, null, null, null, null, null);
set local session_replication_role = origin;

-- ---------------------------------------------------------------------------
-- 1. led_member_ids()
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok($$select public.led_member_ids()$$, '42501', null, 'anon: không gọi được led_member_ids');

select tests.login('29000000-0000-4000-8000-0000000000a0');
select set_eq($$select unnest(public.led_member_ids())$$,
  $$values ('29000000-0000-4000-8000-0000000000a0'::uuid), ('29000000-0000-4000-8000-0000000000a1'), ('29000000-0000-4000-8000-0000000000a2'), ('29000000-0000-4000-8000-0000000000c0')$$,
  'leader A: mảng = thành viên nhóm A (không gồm nhóm B dù là thành viên ở đó)');
select is(
  (select count(*)::int from unnest(public.led_member_ids()) x where not public.is_leader_of(x)), 0,
  'leader A: mọi id trong mảng đều thỏa is_leader_of');
select is(
  (select count(*)::int from public.profiles p where public.is_leader_of(p.id) and not p.id = any (public.led_member_ids())), 0,
  'leader A: không có ai thỏa is_leader_of mà thiếu trong mảng');

select tests.login('29000000-0000-4000-8000-0000000000a1');
select is(public.led_member_ids(), '{}'::uuid[], 'sale: mảng rỗng');
select tests.login('29000000-0000-4000-8000-0000000000d0');
select is(public.led_member_ids(), '{}'::uuid[], 'director: mảng rỗng');
select tests.login('29000000-0000-4000-8000-0000000000c0');
select is(public.led_member_ids(), '{}'::uuid[], 'leader bị khóa: mảng rỗng');

-- ---------------------------------------------------------------------------
-- 2. customers_select (giữ nguyên phạm vi)
-- ---------------------------------------------------------------------------
select tests.login('29000000-0000-4000-8000-0000000000a0');
select set_eq($$select id from public.customers where id::text like '49000000%'$$,
  $$values ('49000000-0000-4000-8000-0000000000a0'::uuid), ('49000000-0000-4000-8000-0000000000a1'), ('49000000-0000-4000-8000-0000000000a2'), ('49000000-0000-4000-8000-000000000000')$$,
  'leader A: thấy khách của mình, thành viên nhóm A và kho; không thấy nhóm B, ngoài nhóm, đã xóa');

select tests.login('29000000-0000-4000-8000-0000000000b0');
select set_eq($$select id from public.customers where id::text like '49000000%'$$,
  $$values ('49000000-0000-4000-8000-0000000000b0'::uuid), ('49000000-0000-4000-8000-0000000000b1'), ('49000000-0000-4000-8000-0000000000a0'), ('49000000-0000-4000-8000-000000000000')$$,
  'leader B: thấy nhóm B (gồm la là thành viên) và kho');

select tests.login('29000000-0000-4000-8000-0000000000a1');
select set_eq($$select id from public.customers where id::text like '49000000%'$$,
  $$values ('49000000-0000-4000-8000-0000000000a1'::uuid)$$, 'sale: chỉ thấy khách của mình');

select tests.login('29000000-0000-4000-8000-0000000000c0');
select is((select count(*)::int from public.customers), 0, 'leader bị khóa: không thấy khách nào');

select tests.login('29000000-0000-4000-8000-0000000000d0');
select is((select count(*)::int from public.customers where id::text like '49000000%'), 7, 'director: thấy mọi khách chưa xóa');

select tests.logout();
select throws_ok($$select count(*) from public.customers$$, '42501', null, 'anon: không đọc được customers');

-- ---------------------------------------------------------------------------
-- 3. customers_update (giữ nguyên phạm vi)
-- ---------------------------------------------------------------------------
select tests.login('29000000-0000-4000-8000-0000000000a0');
update public.customers set potential_level = 'cao' where id = '49000000-0000-4000-8000-0000000000a1';
update public.customers set potential_level = 'cao' where id = '49000000-0000-4000-8000-000000000000';
update public.customers set potential_level = 'cao' where id = '49000000-0000-4000-8000-0000000000b1';
update public.customers set potential_level = 'cao' where id = '49000000-0000-4000-8000-0000000000e0';
select tests.login('29000000-0000-4000-8000-0000000000d0');
select is((select potential_level::text from public.customers where id = '49000000-0000-4000-8000-0000000000a1'), 'cao', 'leader A: sửa được khách thành viên nhóm');
select is((select potential_level::text from public.customers where id = '49000000-0000-4000-8000-000000000000'), 'cao', 'leader A: sửa được khách trong kho');
select is((select potential_level from public.customers where id = '49000000-0000-4000-8000-0000000000b1'), null, 'leader A: KHÔNG sửa được khách nhóm B');
select is((select potential_level from public.customers where id = '49000000-0000-4000-8000-0000000000e0'), null, 'leader A: KHÔNG sửa được khách ngoài nhóm');

update public.customers set potential_level = 'thap' where id = '49000000-0000-4000-8000-0000000000a2';
select tests.login('29000000-0000-4000-8000-0000000000a0');
select is((select potential_level from public.customers where id = '49000000-0000-4000-8000-0000000000a2'), null, 'director: KHÔNG sửa được khách');

select tests.login('29000000-0000-4000-8000-0000000000a1');
update public.customers set potential_level = 'thap' where id = '49000000-0000-4000-8000-0000000000a2';
select tests.login('29000000-0000-4000-8000-0000000000a0');
select is((select potential_level from public.customers where id = '49000000-0000-4000-8000-0000000000a2'), null, 'sale: KHÔNG sửa được khách của sale khác');

-- ---------------------------------------------------------------------------
-- 4. deals_select (deal được ghi số cho thành viên nhóm vẫn thấy dù khách đã chuyển đi)
-- ---------------------------------------------------------------------------
select tests.login('29000000-0000-4000-8000-0000000000a0');
select set_eq($$select id from public.deals where id::text like '59000000%'$$,
  $$values ('59000000-0000-4000-8000-000000000001'::uuid)$$,
  'leader A: thấy deal sa1 được ghi số (khách đã chuyển), không thấy deal của s0');

select tests.login('29000000-0000-4000-8000-0000000000b0');
select is((select count(*)::int from public.deals where id::text like '59000000%'), 0, 'leader B: không thấy deal nhóm A / ngoài nhóm');

select tests.login('29000000-0000-4000-8000-0000000000a1');
select set_eq($$select id from public.deals where id::text like '59000000%'$$,
  $$values ('59000000-0000-4000-8000-000000000001'::uuid)$$, 'sale sa1: thấy deal mình được ghi số');

select tests.login('29000000-0000-4000-8000-0000000000e0');
select set_eq($$select id from public.deals where id::text like '59000000%'$$,
  $$values ('59000000-0000-4000-8000-000000000001'::uuid), ('59000000-0000-4000-8000-000000000002')$$,
  'sale s0: thấy deal của khách mình đang phụ trách');

select tests.login('29000000-0000-4000-8000-0000000000c0');
select is((select count(*)::int from public.deals), 0, 'leader bị khóa: không thấy deal nào');

select * from finish();
rollback;
