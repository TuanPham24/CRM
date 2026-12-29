-- T2: Ma trận quyền xem trên profiles / user_roles / teams / team_members / role_change_history.
-- Dữ liệu test tự tạo trong transaction (rollback cuối file), không phụ thuộc seed.sql.
begin;
create extension if not exists pgtap with schema extensions;

select plan(52);

-- ---------------------------------------------------------------------------
-- Helper đăng nhập giả lập
-- ---------------------------------------------------------------------------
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

create function tests.login(p_id uuid, p_extra jsonb default '{}') returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    (jsonb_build_object('sub', p_id::text, 'role', 'authenticated') || p_extra)::text, true);
end $$;

create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Dữ liệu test
--   Nhóm A: leader l1, sale s1, s2, s3 (bị khóa)
--   Nhóm B: leader l2, sale s4
--   Ngoài nhóm: admin a1, director d1, marketing m1, chưa có vai trò n1, admin bị khóa a9
-- ---------------------------------------------------------------------------
select tests.create_user('20000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('20000000-0000-4000-8000-0000000000a9', 'a9@test.local', 'admin', false);
select tests.create_user('20000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('20000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('20000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('20000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('20000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('20000000-0000-4000-8000-0000000000e3', 's3@test.local', 'sale', false);
select tests.create_user('20000000-0000-4000-8000-0000000000e4', 's4@test.local', 'sale');
select tests.create_user('20000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');
select tests.create_user('20000000-0000-4000-8000-0000000000b1', 'n1@test.local', null);

insert into public.teams (id, name) values
  ('30000000-0000-4000-8000-00000000000a', 'Nhóm test A'),
  ('30000000-0000-4000-8000-00000000000b', 'Nhóm test B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-0000000000c1', true),
  ('30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-0000000000e1', false),
  ('30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-0000000000e2', false),
  ('30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-0000000000e3', false),
  ('30000000-0000-4000-8000-00000000000b', '20000000-0000-4000-8000-0000000000c2', true),
  ('30000000-0000-4000-8000-00000000000b', '20000000-0000-4000-8000-0000000000e4', false);
insert into public.role_change_history (user_id, action, new_value, created_by) values
  ('20000000-0000-4000-8000-0000000000e1', 'set_role', 'sale', '20000000-0000-4000-8000-0000000000a1');

-- Chỉ xét dữ liệu test (bỏ qua tài khoản seed nếu có).
create view tests.my_profiles with (security_invoker = true) as
  select id from public.profiles where id::text like '20000000-%';
create view tests.my_roles with (security_invoker = true) as
  select user_id from public.user_roles where user_id::text like '20000000-%';
create view tests.my_members with (security_invoker = true) as
  select team_id, user_id from public.team_members where team_id::text like '30000000-%';
create view tests.my_teams with (security_invoker = true) as
  select id from public.teams where id::text like '30000000-%';
grant select on all tables in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Chưa đăng nhập (anon): không có quyền gì
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok('select 1 from public.profiles', '42501', null, 'anon: không đọc được profiles');
select throws_ok('select 1 from public.user_roles', '42501', null, 'anon: không đọc được user_roles');
select throws_ok('select 1 from public.teams', '42501', null, 'anon: không đọc được teams');
select throws_ok('select 1 from public.team_members', '42501', null, 'anon: không đọc được team_members');
select throws_ok('select 1 from public.role_change_history', '42501', null, 'anon: không đọc được nhật ký');
select throws_ok('select public.current_app_role()', '42501', null, 'anon: không gọi được current_app_role');
select throws_ok(
  $$select public.admin_set_user_role('20000000-0000-4000-8000-0000000000e1', 'admin')$$,
  '42501', null, 'anon: không gọi được hàm admin');

-- ---------------------------------------------------------------------------
-- sale1 (nhóm A)
-- ---------------------------------------------------------------------------
select tests.login('20000000-0000-4000-8000-0000000000e1');
select is(public.current_app_role(), 'sale'::public.app_role, 'sale1: vai trò là sale');
select results_eq('select id from tests.my_profiles order by id',
  $$values ('20000000-0000-4000-8000-0000000000c1'::uuid), ('20000000-0000-4000-8000-0000000000e1'::uuid)$$,
  'sale1: chỉ thấy hồ sơ của mình và leader của mình');
select results_eq('select user_id from tests.my_roles',
  $$values ('20000000-0000-4000-8000-0000000000e1'::uuid)$$, 'sale1: chỉ thấy vai trò của mình');
select results_eq('select user_id from tests.my_members',
  $$values ('20000000-0000-4000-8000-0000000000e1'::uuid)$$, 'sale1: chỉ thấy dòng thành viên của mình');
select results_eq('select id from tests.my_teams',
  $$values ('30000000-0000-4000-8000-00000000000a'::uuid)$$, 'sale1: chỉ thấy nhóm của mình');
select is_empty('select 1 from public.role_change_history', 'sale1: không thấy nhật ký đổi quyền');

select lives_ok(
  $$update public.profiles set full_name = 'Tên mới' where id = '20000000-0000-4000-8000-0000000000e1'$$,
  'sale1: tự sửa được họ tên của mình');
select lives_ok(
  $$update public.profiles set full_name = 'Bị sửa' where id = '20000000-0000-4000-8000-0000000000e2'$$,
  'sale1: lệnh sửa họ tên người khác chạy nhưng không có dòng nào bị đổi');
select throws_ok(
  $$update public.profiles set is_active = true where id = '20000000-0000-4000-8000-0000000000e1'$$,
  '42501', null, 'sale1: không sửa được cột is_active');
select throws_ok(
  $$update public.user_roles set role = 'admin' where user_id = '20000000-0000-4000-8000-0000000000e1'$$,
  '42501', null, 'sale1: không tự nâng vai trò bằng UPDATE');
select throws_ok(
  $$insert into public.user_roles (user_id, role) values ('20000000-0000-4000-8000-0000000000b1', 'admin')$$,
  '42501', null, 'sale1: không INSERT được vai trò');
select throws_ok(
  $$insert into public.team_members (team_id, user_id) values ('30000000-0000-4000-8000-00000000000b', '20000000-0000-4000-8000-0000000000e1')$$,
  '42501', null, 'sale1: không tự vào nhóm khác');
select throws_ok(
  $$select public.admin_set_user_role('20000000-0000-4000-8000-0000000000e1', 'admin')$$,
  '42501', null, 'sale1: không gọi được hàm đổi vai trò');

-- role trong user_metadata (người dùng tự sửa được) không có tác dụng
select tests.login('20000000-0000-4000-8000-0000000000e1',
  '{"user_metadata": {"role": "admin"}, "app_role": "admin"}');
select is(public.current_app_role(), 'sale'::public.app_role,
  'sale1: đặt role=admin trong JWT/user_metadata không đổi vai trò');
select is(public.is_admin(), false, 'sale1: is_admin vẫn false');

reset role;
update auth.users set raw_user_meta_data = '{"role": "admin"}'
where id = '20000000-0000-4000-8000-0000000000e1';
select is((select full_name from public.profiles where id = '20000000-0000-4000-8000-0000000000e1'),
  'Tên mới', 'sale1: họ tên của mình đã được đổi');
select is((select full_name from public.profiles where id = '20000000-0000-4000-8000-0000000000e2'),
  's2@test.local', 'sale2: họ tên không bị sale1 đổi');
select tests.login('20000000-0000-4000-8000-0000000000e1');
select is(public.is_admin(), false, 'sale1: raw_user_meta_data.role=admin không biến thành admin');

-- ---------------------------------------------------------------------------
-- sale2: không thấy sale1
-- ---------------------------------------------------------------------------
select tests.login('20000000-0000-4000-8000-0000000000e2');
select is_empty($$select 1 from public.profiles where id = '20000000-0000-4000-8000-0000000000e1'$$,
  'sale2: không thấy hồ sơ sale1');
select is_empty($$select 1 from public.user_roles where user_id = '20000000-0000-4000-8000-0000000000e1'$$,
  'sale2: không thấy vai trò sale1');

-- ---------------------------------------------------------------------------
-- leader l1 (nhóm A)
-- ---------------------------------------------------------------------------
select tests.login('20000000-0000-4000-8000-0000000000c1');
select results_eq('select id from tests.my_profiles order by id',
  $$values ('20000000-0000-4000-8000-0000000000c1'::uuid), ('20000000-0000-4000-8000-0000000000e1'::uuid),
           ('20000000-0000-4000-8000-0000000000e2'::uuid), ('20000000-0000-4000-8000-0000000000e3'::uuid)$$,
  'leader A: thấy mình + thành viên nhóm A (kể cả người bị khóa)');
select results_eq('select user_id from tests.my_roles order by user_id',
  $$values ('20000000-0000-4000-8000-0000000000c1'::uuid), ('20000000-0000-4000-8000-0000000000e1'::uuid),
           ('20000000-0000-4000-8000-0000000000e2'::uuid), ('20000000-0000-4000-8000-0000000000e3'::uuid)$$,
  'leader A: thấy vai trò thành viên nhóm A');
select is((select count(*)::int from tests.my_members), 4, 'leader A: thấy 4 dòng thành viên nhóm A');
select is_empty($$select 1 from tests.my_members where team_id = '30000000-0000-4000-8000-00000000000b'$$,
  'leader A: không thấy thành viên nhóm B');
select results_eq('select id from tests.my_teams',
  $$values ('30000000-0000-4000-8000-00000000000a'::uuid)$$, 'leader A: chỉ thấy nhóm A');
select is_empty('select 1 from public.role_change_history', 'leader A: không thấy nhật ký đổi quyền');
select throws_ok(
  $$select public.admin_add_team_member('30000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-0000000000e4')$$,
  '42501', null, 'leader A: không tự kéo sale nhóm khác vào nhóm');

-- ---------------------------------------------------------------------------
-- marketing
-- ---------------------------------------------------------------------------
select tests.login('20000000-0000-4000-8000-0000000000f1');
select is(public.current_app_role(), 'marketing'::public.app_role, 'marketing: vai trò là marketing');
select results_eq('select id from tests.my_profiles',
  $$values ('20000000-0000-4000-8000-0000000000f1'::uuid)$$, 'marketing: chỉ thấy hồ sơ của mình');
select is_empty('select 1 from tests.my_members', 'marketing: không thấy thành viên nhóm');
select is_empty('select 1 from tests.my_teams', 'marketing: không thấy nhóm');

-- ---------------------------------------------------------------------------
-- director: xem tất cả, không sửa
-- ---------------------------------------------------------------------------
select tests.login('20000000-0000-4000-8000-0000000000d1');
select is((select count(*)::int from tests.my_profiles), 11, 'director: thấy toàn bộ 11 hồ sơ test');
select is((select count(*)::int from tests.my_members), 6, 'director: thấy toàn bộ thành viên các nhóm');
select isnt_empty('select 1 from public.role_change_history', 'director: xem được nhật ký');
select throws_ok(
  $$select public.admin_set_user_active('20000000-0000-4000-8000-0000000000e1', false)$$,
  '42501', null, 'director: không khóa được tài khoản');

-- ---------------------------------------------------------------------------
-- admin
-- ---------------------------------------------------------------------------
select tests.login('20000000-0000-4000-8000-0000000000a1');
select is(public.is_admin(), true, 'admin: is_admin = true');
select is((select count(*)::int from tests.my_profiles), 11, 'admin: thấy toàn bộ 11 hồ sơ test');
select is((select count(*)::int from tests.my_teams), 2, 'admin: thấy mọi nhóm');

-- ---------------------------------------------------------------------------
-- Tài khoản bị khóa / chưa có vai trò: không có quyền
-- ---------------------------------------------------------------------------
select tests.login('20000000-0000-4000-8000-0000000000e3');
select is(public.current_app_role(), null, 'sale3 bị khóa: không còn vai trò hiệu lực');
select results_eq('select id from tests.my_profiles',
  $$values ('20000000-0000-4000-8000-0000000000e3'::uuid)$$, 'sale3 bị khóa: chỉ thấy hồ sơ của mình');
select is_empty('select 1 from tests.my_members', 'sale3 bị khóa: không thấy nhóm');

select tests.login('20000000-0000-4000-8000-0000000000a9');
select is(public.is_admin(), false, 'admin bị khóa: mất quyền admin');
select throws_ok(
  $$select public.admin_set_user_active('20000000-0000-4000-8000-0000000000a1', false)$$,
  '42501', null, 'admin bị khóa: không gọi được hàm admin');

select tests.login('20000000-0000-4000-8000-0000000000b1');
select is(public.current_app_role(), null, 'chưa có vai trò: current_app_role = null');
select results_eq('select id from tests.my_profiles',
  $$values ('20000000-0000-4000-8000-0000000000b1'::uuid)$$, 'chưa có vai trò: chỉ thấy hồ sơ của mình');

select * from finish();
rollback;
