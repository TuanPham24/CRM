-- T1: admin_setup_new_user / clear_must_change_password.
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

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

select tests.create_user('41000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('41000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('41000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
-- Tài khoản mới (chưa có vai trò), như sau khi Edge Function tạo auth user.
select tests.create_user('41000000-0000-4000-8000-0000000000b1', 'moi1@test.local', null);
select tests.create_user('41000000-0000-4000-8000-0000000000b2', 'moi2@test.local', null);
select tests.create_user('41000000-0000-4000-8000-0000000000b3', 'moi3@test.local', null);
select tests.create_user('41000000-0000-4000-8000-0000000000b4', 'moi4@test.local', null);
insert into public.teams (id, name) values ('51000000-0000-4000-8000-00000000000a', 'Nhóm test T1');

-- Chưa đăng nhập / không phải admin
set local role anon;
select throws_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000b1', 'sale')$$,
  '42501', null, 'anon: không gọi được');
select tests.login('41000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000b1', 'sale')$$,
  '42501', null, 'sale_leader: không tạo được tài khoản');
select tests.login('41000000-0000-4000-8000-0000000000d1');
select throws_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000b1', 'sale')$$,
  '42501', null, 'director: không tạo được tài khoản');

-- Admin
select tests.login('41000000-0000-4000-8000-0000000000a1');
select throws_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000b1', 'admin')$$,
  'P0001', 'Không tạo tài khoản admin từ trang quản trị', 'admin: không tạo admin qua đường này');
select throws_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000c1', 'sale')$$,
  'P0001', 'Tài khoản này đã có vai trò', 'không dùng để đổi vai trò người đã có vai trò');
select throws_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000b4', 'director', '51000000-0000-4000-8000-00000000000a')$$,
  'P0001', 'Chỉ sale hoặc sale_leader mới được xếp vào nhóm', 'director không xếp vào nhóm');

select lives_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000b1', 'sale')$$,
  'admin: tạo sale');
select lives_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000b2', 'sale_leader', '51000000-0000-4000-8000-00000000000a')$$,
  'admin: tạo leader vào nhóm chỉ định');
select lives_ok($$select public.admin_setup_new_user('41000000-0000-4000-8000-0000000000b3', 'marketing')$$,
  'admin: tạo marketing');

select tests.logout();
select is((select role::text from public.user_roles where user_id = '41000000-0000-4000-8000-0000000000b1'),
  'sale', 'sale mới có vai trò sale');
select ok((select must_change_password from public.profiles where id = '41000000-0000-4000-8000-0000000000b1'),
  'sale mới phải đổi mật khẩu');
select ok(exists(select 1 from public.team_members tm join public.teams t on t.id = tm.team_id
  where tm.user_id = '41000000-0000-4000-8000-0000000000b1' and t.name = 'Sale chung' and not tm.is_leader),
  'sale mới vào nhóm Sale chung');
select ok(exists(select 1 from public.team_members where user_id = '41000000-0000-4000-8000-0000000000b2'
  and team_id = '51000000-0000-4000-8000-00000000000a' and is_leader),
  'leader mới là leader của nhóm chỉ định');
select is((select created_by from public.role_change_history
  where user_id = '41000000-0000-4000-8000-0000000000b1' and action = 'set_role'),
  '41000000-0000-4000-8000-0000000000a1'::uuid, 'nhật ký ghi đúng admin đã tạo');

-- Người dùng tự gỡ cờ của chính mình, không gỡ được của người khác
select tests.login('41000000-0000-4000-8000-0000000000b1');
select public.clear_must_change_password();
select tests.logout();
select ok(not (select must_change_password from public.profiles where id = '41000000-0000-4000-8000-0000000000b1'),
  'tự gỡ cờ đổi mật khẩu của mình');
select ok((select must_change_password from public.profiles where id = '41000000-0000-4000-8000-0000000000b2'),
  'không ảnh hưởng cờ của người khác');

select * from finish();
rollback;
