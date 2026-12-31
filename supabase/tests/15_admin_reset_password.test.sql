-- T3: admin_prepare_password_reset (đặt lại mật khẩu nhân viên).
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.create_user(p_id uuid, p_email text, p_role public.app_role)
returns uuid language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          '{"provider":"email"}', jsonb_build_object('full_name', p_email), now(), now());
  if p_role is not null then
    insert into public.user_roles (user_id, role) values (p_id, p_role);
  end if;
  return p_id;
end $$;

create function tests.login(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_id::text, 'role', 'authenticated')::text, true);
end $$;

create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

grant execute on all functions in schema tests to anon, authenticated;

select tests.create_user('42000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('42000000-0000-4000-8000-0000000000a2', 'a2@test.local', 'admin');
select tests.create_user('42000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('42000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('42000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
-- Phiên đăng nhập cũ của sale (sẽ bị thu hồi khi đặt lại mật khẩu).
insert into auth.sessions (id, user_id, created_at, updated_at)
values ('43000000-0000-4000-8000-000000000001', '42000000-0000-4000-8000-0000000000e1', now(), now());

set local role anon;
select throws_ok($$select public.admin_prepare_password_reset('42000000-0000-4000-8000-0000000000e1')$$,
  '42501', null, 'anon: không gọi được');
select tests.login('42000000-0000-4000-8000-0000000000e1');
select throws_ok($$select public.admin_prepare_password_reset('42000000-0000-4000-8000-0000000000c1')$$,
  '42501', null, 'sale: không đặt lại mật khẩu người khác');
select tests.login('42000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.admin_prepare_password_reset('42000000-0000-4000-8000-0000000000e1')$$,
  '42501', null, 'sale_leader: không đặt lại được (chỉ admin)');
select tests.login('42000000-0000-4000-8000-0000000000d1');
select throws_ok($$select public.admin_prepare_password_reset('42000000-0000-4000-8000-0000000000e1')$$,
  '42501', null, 'director: không đặt lại được');

select tests.login('42000000-0000-4000-8000-0000000000a1');
select throws_ok($$select public.admin_prepare_password_reset('42000000-0000-4000-8000-0000000000a2')$$,
  '42501', null, 'admin: không đặt lại mật khẩu cho admin khác');
select throws_like($$select public.admin_prepare_password_reset('42000000-0000-4000-8000-0000000000a1')$$,
  '%trang đổi mật khẩu%', 'admin: không dùng chức năng này cho chính mình');
select throws_like($$select public.admin_prepare_password_reset('42000000-0000-4000-8000-0000000000ff')$$,
  '%Không tìm thấy%', 'admin: người dùng không tồn tại');
select lives_ok($$select public.admin_prepare_password_reset('42000000-0000-4000-8000-0000000000e1')$$,
  'admin: đặt lại mật khẩu cho sale');

select tests.logout();
select is((select must_change_password from public.profiles where id = '42000000-0000-4000-8000-0000000000e1'), true,
  'sale bị bắt đổi mật khẩu ở lần đăng nhập tới');
select is_empty($$select 1 from auth.sessions where user_id = '42000000-0000-4000-8000-0000000000e1'$$,
  'phiên đăng nhập cũ của sale đã bị thu hồi');
select results_eq(
  $$select action, created_by from public.role_change_history where user_id = '42000000-0000-4000-8000-0000000000e1' and action = 'reset_password'$$,
  $$values ('reset_password'::text, '42000000-0000-4000-8000-0000000000a1'::uuid)$$,
  'nhật ký ghi admin nào đặt lại cho ai');
select is((select must_change_password from public.profiles where id = '42000000-0000-4000-8000-0000000000a2'), false,
  'admin khác không bị đổi gì');

select * from finish();
rollback;
