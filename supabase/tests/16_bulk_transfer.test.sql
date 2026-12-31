-- T2: transfer_customers_bulk (giao nhiều khách cùng lúc).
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

create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

create function tests.src(p_code text) returns uuid language sql stable as $$
  select id from public.lead_sources where code = p_code
$$;

-- Chủ hiện tại (đọc bằng quyền postgres, dùng sau reset role).
create function tests.owner_of(p_id uuid) returns uuid language sql stable as $$
  select owner_id from public.customers where id = p_id
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- Nhóm A: leader l1, sale s1, s2. Nhóm B: leader l2, sale s4.
select tests.create_user('62000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('62000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('62000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('62000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('62000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('62000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('62000000-0000-4000-8000-0000000000e4', 's4@test.local', 'sale');
select tests.create_user('62000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');
insert into public.teams (id, name) values
  ('72000000-0000-4000-8000-00000000000a', 'Nhóm BK A'), ('72000000-0000-4000-8000-00000000000b', 'Nhóm BK B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('72000000-0000-4000-8000-00000000000a', '62000000-0000-4000-8000-0000000000c1', true),
  ('72000000-0000-4000-8000-00000000000a', '62000000-0000-4000-8000-0000000000e1', false),
  ('72000000-0000-4000-8000-00000000000a', '62000000-0000-4000-8000-0000000000e2', false),
  ('72000000-0000-4000-8000-00000000000b', '62000000-0000-4000-8000-0000000000c2', true),
  ('72000000-0000-4000-8000-00000000000b', '62000000-0000-4000-8000-0000000000e4', false);

-- Kho: k1..k3; s1: x1; s4 (nhóm B): y1
insert into public.customers (id, full_name, phone, source_id, owner_id) values
  ('82000000-0000-4000-8000-000000000001', 'Kho Một', '0922 000 001', tests.src('website'), null),
  ('82000000-0000-4000-8000-000000000002', 'Kho Hai', '0922 000 002', tests.src('website'), null),
  ('82000000-0000-4000-8000-000000000003', 'Kho Ba', '0922 000 003', tests.src('website'), null),
  ('82000000-0000-4000-8000-000000000011', 'Của S1', '0922 000 011', tests.src('tu_tim'), '62000000-0000-4000-8000-0000000000e1'),
  ('82000000-0000-4000-8000-000000000041', 'Của S4', '0922 000 041', tests.src('tu_tim'), '62000000-0000-4000-8000-0000000000e4');

-- Không có quyền
set local role anon;
select throws_ok($$select public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000001']::uuid[], '62000000-0000-4000-8000-0000000000e1', 'x')$$,
  '42501', null, 'anon: không gọi được');
select tests.login('62000000-0000-4000-8000-0000000000e1');
select throws_ok($$select public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000011']::uuid[], null, 'x')$$,
  '42501', null, 'sale: không giao hàng loạt (kể cả trả về kho)');
select tests.login('62000000-0000-4000-8000-0000000000d1');
select throws_ok($$select public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000001']::uuid[], '62000000-0000-4000-8000-0000000000e1', 'x')$$,
  '42501', null, 'director: không giao được (chỉ xem)');
select tests.login('62000000-0000-4000-8000-0000000000f1');
select throws_ok($$select public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000001']::uuid[], '62000000-0000-4000-8000-0000000000e1', 'x')$$,
  '42501', null, 'marketing: không giao được');

-- Leader nhóm A
select tests.login('62000000-0000-4000-8000-0000000000c1');
select throws_like($$select public.transfer_customers_bulk('{}'::uuid[], '62000000-0000-4000-8000-0000000000e1', 'x')$$,
  '%Chưa chọn khách%', 'leader: danh sách rỗng bị từ chối');
select throws_like($$select public.transfer_customers_bulk(array(select gen_random_uuid() from generate_series(1, 201)), '62000000-0000-4000-8000-0000000000e1', 'x')$$,
  '%Tối đa 200%', 'leader: quá 200 khách bị từ chối');
select throws_like($$select public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000001']::uuid[], '62000000-0000-4000-8000-0000000000e1', '  ')$$,
  '%lý do%', 'leader: bắt buộc lý do');
select throws_ok($$select public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000002']::uuid[], '62000000-0000-4000-8000-0000000000e4', 'Giao lead')$$,
  '42501', null, 'leader A: không giao cho sale nhóm B');
select throws_like($$select public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000041']::uuid[], '62000000-0000-4000-8000-0000000000e1', 'Giao lead')$$,
  '%Khách thứ 2%Không tìm thấy khách%', 'leader A: lô có khách nhóm B => báo khách thứ mấy, không lộ thông tin');
select is(tests.owner_of('82000000-0000-4000-8000-000000000001'), null::uuid, 'lô lỗi: khách hợp lệ trong lô cũng không bị đổi (cả lô hoàn tác)');

select is(public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000011', '82000000-0000-4000-8000-000000000001']::uuid[], '62000000-0000-4000-8000-0000000000e1', 'Phân bổ lead workshop'),
  '{"transferred": 2, "skipped": 1}'::jsonb, 'leader A: giao 2 khách kho cho s1; khách đã của s1 bỏ qua; trùng id tính 1 lần');

select tests.logout();
reset role;
select is(tests.owner_of('82000000-0000-4000-8000-000000000002'), '62000000-0000-4000-8000-0000000000e1'::uuid, 'khách kho đã về s1');
select is((select count(*)::int from public.ownership_history where customer_id in ('82000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000002') and action = 'assign' and to_owner_id = '62000000-0000-4000-8000-0000000000e1'),
  2, 'ownership_history ghi từng khách (assign)');
select is((select (changes->>'transferred')::int from public.audit_log where table_name = 'customers_bulk_transfer' and created_by = '62000000-0000-4000-8000-0000000000c1'),
  2, 'audit_log ghi 1 dòng cho cả lô, đúng người thao tác');

-- Admin thu hồi hàng loạt về kho
select tests.login('62000000-0000-4000-8000-0000000000a1');
select is(public.transfer_customers_bulk(array['82000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000041']::uuid[], null, 'Thu hồi kiểm tra'),
  '{"transferred": 3, "skipped": 0}'::jsonb, 'admin: thu hồi khách mọi nhóm về kho');
reset role;
select is((select count(*)::int from public.customers where id in ('82000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000041') and owner_id is null),
  3, 'cả 3 khách đã về kho');

select * from finish();
rollback;
