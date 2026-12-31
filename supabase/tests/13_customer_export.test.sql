-- T4: export_customers + export_logs.
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.create_user(p_id uuid, p_email text, p_role public.app_role, p_active boolean default true)
returns uuid language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          '{"provider":"email"}', jsonb_build_object('full_name', p_email), now(), now());
  insert into public.user_roles (user_id, role) values (p_id, p_role);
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

create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function tests.src(p_code text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.lead_sources where code = p_code
$$;

grant execute on all functions in schema tests to anon, authenticated;

select tests.create_user('43000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('43000000-0000-4000-8000-0000000000a2', 'a2@test.local', 'admin', false);
select tests.create_user('43000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('43000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('43000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('43000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');

-- Chiến dịch riêng để lọc đúng dữ liệu của test (seed có khách khác).
insert into public.customers (full_name, phone, source_id, owner_id, consult_status, campaign, created_at) values
  ('Xuất Một', '0977 000 001', tests.src('facebook'), '43000000-0000-4000-8000-0000000000e1', 'moi', 'T4-test', '2026-12-30 18:00+07'),
  ('Xuất Hai', '0977 000 002', tests.src('zalo'), null, 'da_goi', 'T4-test', '2026-12-31 08:00+07'),
  ('Xuất Ba', '0977 000 003', tests.src('facebook'), null, 'moi', 'T4-test', '2026-12-31 09:00+07');
insert into public.customers (full_name, phone, source_id, campaign, deleted_at) values
  ('Đã Xóa', '0977 000 004', tests.src('facebook'), 'T4-test', now());

-- Không được xuất
set local role anon;
select throws_ok($$select public.export_customers('{}')$$, '42501', null, 'anon: không xuất được');
select tests.login('43000000-0000-4000-8000-0000000000e1');
select throws_ok($$select public.export_customers('{}')$$, '42501', null, 'sale: không xuất được');
select tests.login('43000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.export_customers('{}')$$, '42501', null, 'leader: không xuất được');
select tests.login('43000000-0000-4000-8000-0000000000f1');
select throws_ok($$select public.export_customers('{}')$$, '42501', null, 'marketing: không xuất được');
select tests.login('43000000-0000-4000-8000-0000000000a2');
select throws_ok($$select public.export_customers('{}')$$, '42501', null, 'admin đã khóa: không xuất được');

-- Admin xuất, lọc theo nguồn + kho chưa giao
select tests.login('43000000-0000-4000-8000-0000000000a1');
select is(
  (select jsonb_agg(r ->> 'full_name' order by r ->> 'full_name')
     from jsonb_array_elements(public.export_customers(jsonb_build_object('owner', 'unassigned'))) r
    where r ->> 'campaign' = 'T4-test'),
  '["Xuất Ba", "Xuất Hai"]'::jsonb, 'admin: lọc khách trong kho, không có khách đã xóa');
select is(
  (select count(*)::int from jsonb_array_elements(public.export_customers(jsonb_build_object(
     'source_id', tests.src('facebook'), 'consult_status', 'moi'))) r where r ->> 'campaign' = 'T4-test'),
  2, 'admin: lọc theo nguồn + trạng thái');
select is(
  (select jsonb_agg(r ->> 'full_name') from jsonb_array_elements(public.export_customers(jsonb_build_object(
     'created_from', '2026-12-31', 'created_to', '2026-12-31', 'source_id', tests.src('zalo')))) r
    where r ->> 'campaign' = 'T4-test'),
  '["Xuất Hai"]'::jsonb, 'lọc theo ngày tạo tính giờ Việt Nam');
select is(
  (select r ->> 'owner_name' from jsonb_array_elements(public.export_customers(jsonb_build_object(
     'owner', '43000000-0000-4000-8000-0000000000e1'))) r where r ->> 'campaign' = 'T4-test'),
  's1@test.local', 'lọc theo người phụ trách, có tên người phụ trách');
select throws_ok($$select public.export_customers('{"consult_status": "khong-co"}')$$, 'P0001', 'Bộ lọc không hợp lệ',
  'bộ lọc sai thì báo lỗi');
select throws_ok($$select public.export_customers('{"owner": "1; drop table x"}')$$, 'P0001', 'Bộ lọc không hợp lệ',
  'giá trị lạ trong bộ lọc bị từ chối');

-- Director xuất được, nhật ký ghi đủ
select tests.login('43000000-0000-4000-8000-0000000000d1');
select ok(jsonb_array_length(public.export_customers('{}')) >= 3, 'director: xuất được');
select tests.logout();
select is((select count(*)::int from public.export_logs where created_by = '43000000-0000-4000-8000-0000000000a1'), 4,
  'mỗi lần xuất thành công ghi 1 dòng nhật ký (lần lỗi bộ lọc không ghi)');
select is((select filters from public.export_logs where created_by = '43000000-0000-4000-8000-0000000000a1'
            and filters ? 'owner' and filters ->> 'owner' = 'unassigned'),
  '{"owner": "unassigned"}'::jsonb, 'nhật ký lưu bộ lọc đã dùng');
select throws_ok($$delete from public.export_logs$$, '42501', null, 'nhật ký không xóa được');

select tests.login('43000000-0000-4000-8000-0000000000c1');
select is_empty($$select 1 from public.export_logs$$, 'leader không xem nhật ký xuất');

select * from finish();
rollback;
