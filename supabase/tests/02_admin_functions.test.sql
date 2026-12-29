-- T2: Hàm dành cho admin, bảo vệ admin cuối cùng, nhật ký bất biến, tự tạo hồ sơ.
-- Dữ liệu test tự tạo trong transaction (rollback cuối file), không phụ thuộc seed.sql.
begin;
create extension if not exists pgtap with schema extensions;

select plan(29);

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
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_id::text, 'role', 'authenticated')::text, true);
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- a1, a2: admin; d1: director; l1: leader; s1, s2: sale; m1: marketing
select tests.create_user('40000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('40000000-0000-4000-8000-0000000000a2', 'a2@test.local', 'admin');
select tests.create_user('40000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('40000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('40000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('40000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('40000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');
insert into public.teams (id, name) values ('50000000-0000-4000-8000-00000000000a', 'Nhóm test admin');

-- ---------------------------------------------------------------------------
-- Tự tạo hồ sơ khi có tài khoản mới, không tự có vai trò
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '40000000-0000-4000-8000-0000000000b1', 'authenticated',
        'authenticated', 'moi@test.local', '{"full_name": "Người mới", "role": "admin"}', now(), now());
select is((select full_name from public.profiles where id = '40000000-0000-4000-8000-0000000000b1'),
  'Người mới', 'tài khoản mới: tự tạo hồ sơ kèm họ tên');
select is_empty($$select 1 from public.user_roles where user_id = '40000000-0000-4000-8000-0000000000b1'$$,
  'tài khoản mới: không tự có vai trò (kể cả khi metadata ghi role=admin)');
select throws_ok(
  $$delete from auth.users where id = '40000000-0000-4000-8000-0000000000e1'$$,
  '23503', null, 'không xóa được tài khoản đã có hồ sơ (chỉ được khóa)');

-- ---------------------------------------------------------------------------
-- Đổi vai trò
-- ---------------------------------------------------------------------------
select tests.login('40000000-0000-4000-8000-0000000000a1');
select lives_ok(
  $$select public.admin_set_user_role('40000000-0000-4000-8000-0000000000b1', 'sale', 'Nhân viên mới')$$,
  'admin: gán vai trò cho tài khoản mới');
select lives_ok(
  $$select public.admin_set_user_role('40000000-0000-4000-8000-0000000000e2', 'sale_leader', 'Thăng chức')$$,
  'admin: đổi sale2 thành sale_leader');
select throws_like(
  $$select public.admin_set_user_role('40000000-0000-4000-8000-0000000000a1', 'sale')$$,
  '%tự đổi vai trò%', 'admin: không tự đổi vai trò của chính mình');
select throws_like(
  $$select public.admin_set_user_active('40000000-0000-4000-8000-0000000000a1', false)$$,
  '%tự khóa%', 'admin: không tự khóa chính mình');
select throws_like(
  $$select public.admin_set_user_role('40000000-0000-4000-8000-00000000ffff', 'sale')$$,
  '%Không tìm thấy%', 'admin: báo lỗi khi người dùng không tồn tại');

reset role;
select is((select role from public.user_roles where user_id = '40000000-0000-4000-8000-0000000000e2'),
  'sale_leader'::public.app_role, 'sale2 đã thành sale_leader');
select is(
  (select count(*)::int from public.role_change_history
   where user_id = '40000000-0000-4000-8000-0000000000e2' and action = 'set_role'
     and old_value = 'sale' and new_value = 'sale_leader' and reason = 'Thăng chức'
     and created_by = '40000000-0000-4000-8000-0000000000a1'),
  1, 'nhật ký ghi đủ: ai đổi, từ gì sang gì, lý do');

-- ---------------------------------------------------------------------------
-- Admin cuối cùng
-- ---------------------------------------------------------------------------
select tests.login('40000000-0000-4000-8000-0000000000a1');
select lives_ok(
  $$select public.admin_set_user_role('40000000-0000-4000-8000-0000000000a2', 'director')$$,
  'admin a1: hạ quyền admin a2 (vẫn còn a1)');
reset role;
select ok(
  (select count(*) from public.user_roles ur join public.profiles p on p.id = ur.user_id
   where ur.role = 'admin' and p.is_active
     and ur.user_id::text like '40000000-%') = 1,
  'còn đúng 1 admin test đang hoạt động');
select tests.login('40000000-0000-4000-8000-0000000000a2');
select throws_ok(
  $$select public.admin_set_user_role('40000000-0000-4000-8000-0000000000a1', 'sale')$$,
  '42501', null, 'a2 đã mất quyền admin: không hạ được a1');

-- Khi trong hệ thống chỉ còn đúng 1 admin, không có đường nào gỡ được admin đó.
reset role;
create temp table other_admins as
  select user_id from public.user_roles where role = 'admin'
    and user_id <> '40000000-0000-4000-8000-0000000000a1';
update public.user_roles set role = 'director'
  where user_id in (select user_id from other_admins);
select tests.login('40000000-0000-4000-8000-0000000000a1');
select throws_like(
  $$select public.admin_set_user_role('40000000-0000-4000-8000-0000000000a1', 'director')$$,
  '%tự đổi vai trò%', 'admin duy nhất: không tự gỡ được quyền');
reset role;
select is(
  (select count(*)::int from public.user_roles ur join public.profiles p on p.id = ur.user_id
   where ur.role = 'admin' and p.is_active),
  1, 'hệ thống vẫn còn 1 admin đang hoạt động');

-- ---------------------------------------------------------------------------
-- Khóa / mở khóa tài khoản
-- ---------------------------------------------------------------------------
select tests.login('40000000-0000-4000-8000-0000000000a1');
select lives_ok(
  $$select public.admin_set_user_active('40000000-0000-4000-8000-0000000000e1', false, 'Nghỉ việc')$$,
  'admin: khóa tài khoản sale1');
reset role;
select ok(
  (select not is_active and deactivated_at is not null from public.profiles
   where id = '40000000-0000-4000-8000-0000000000e1'),
  'sale1: is_active = false và có thời điểm khóa');
select tests.login('40000000-0000-4000-8000-0000000000e1');
select is(public.current_app_role(), null, 'sale1 bị khóa: mất quyền ngay');
select tests.login('40000000-0000-4000-8000-0000000000a1');
select lives_ok(
  $$select public.admin_set_user_active('40000000-0000-4000-8000-0000000000e1', true, 'Quay lại làm')$$,
  'admin: mở khóa sale1');
reset role;
select ok(
  (select is_active and deactivated_at is null from public.profiles
   where id = '40000000-0000-4000-8000-0000000000e1'),
  'sale1: đã hoạt động lại');
select is(
  (select array_agg(action order by created_at, action) from public.role_change_history
   where user_id = '40000000-0000-4000-8000-0000000000e1'),
  array['deactivate', 'reactivate'], 'nhật ký ghi cả khóa và mở khóa');

-- ---------------------------------------------------------------------------
-- Nhóm
-- ---------------------------------------------------------------------------
select tests.login('40000000-0000-4000-8000-0000000000a1');
select lives_ok(
  $$select public.admin_add_team_member('50000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-0000000000c1', true)$$,
  'admin: xếp leader vào nhóm');
select throws_like(
  $$select public.admin_add_team_member('50000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-0000000000f1')$$,
  '%Chỉ sale hoặc sale_leader%', 'admin: không xếp marketing vào nhóm sale');
select throws_like(
  $$select public.admin_add_team_member('50000000-0000-4000-8000-00000000000a', '40000000-0000-4000-8000-0000000000e1', true)$$,
  '%Chỉ sale_leader mới được làm leader%', 'admin: sale thường không làm leader được');
select throws_ok(
  $$select public.admin_create_team('Nhóm test admin')$$,
  '23505', null, 'admin: không tạo được nhóm trùng tên');

-- Hạ leader xuống sale thì tự bỏ cờ leader
select lives_ok(
  $$select public.admin_set_user_role('40000000-0000-4000-8000-0000000000c1', 'sale')$$,
  'admin: hạ leader xuống sale');
reset role;
select is(
  (select is_leader from public.team_members
   where team_id = '50000000-0000-4000-8000-00000000000a' and user_id = '40000000-0000-4000-8000-0000000000c1'),
  false, 'leader bị hạ xuống sale: không còn cờ leader trong nhóm');

-- ---------------------------------------------------------------------------
-- Nhật ký bất biến (kể cả với postgres/service_role)
-- ---------------------------------------------------------------------------
select throws_ok('update public.role_change_history set reason = $$sửa$$', '42501', null,
  'nhật ký: không sửa được');
select throws_ok('delete from public.role_change_history', '42501', null,
  'nhật ký: không xóa được');

select * from finish();
rollback;
