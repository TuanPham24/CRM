-- T4: Giao / chuyển / thu hồi / trả khách, bàn giao khi nghỉ việc, lịch sử chủ sở hữu.
-- Dữ liệu test tự tạo trong transaction (rollback cuối file), không phụ thuộc seed.sql.
begin;
create extension if not exists pgtap with schema extensions;

select plan(48);

-- ---------------------------------------------------------------------------
-- Helper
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

-- ---------------------------------------------------------------------------
-- Dữ liệu test
--   Nhóm A: leader l1, sale s1, s2, s3 (khóa). Nhóm B: leader l2, sale s4.
--   Khách: c11, c12 (s1), c21 (s2), c31, c32 (s3), c41 (s4), c00, c01 (kho), cdel (s1, đã xóa mềm)
-- ---------------------------------------------------------------------------
select tests.create_user('61000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('61000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('61000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('61000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('61000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('61000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('61000000-0000-4000-8000-0000000000e3', 's3@test.local', 'sale', false);
select tests.create_user('61000000-0000-4000-8000-0000000000e4', 's4@test.local', 'sale');
select tests.create_user('61000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');
select tests.create_user('61000000-0000-4000-8000-0000000000b1', 'n1@test.local', null);

insert into public.teams (id, name) values
  ('71000000-0000-4000-8000-00000000000a', 'Nhóm CK A'),
  ('71000000-0000-4000-8000-00000000000b', 'Nhóm CK B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('71000000-0000-4000-8000-00000000000a', '61000000-0000-4000-8000-0000000000c1', true),
  ('71000000-0000-4000-8000-00000000000a', '61000000-0000-4000-8000-0000000000e1', false),
  ('71000000-0000-4000-8000-00000000000a', '61000000-0000-4000-8000-0000000000e2', false),
  ('71000000-0000-4000-8000-00000000000a', '61000000-0000-4000-8000-0000000000e3', false),
  ('71000000-0000-4000-8000-00000000000b', '61000000-0000-4000-8000-0000000000c2', true),
  ('71000000-0000-4000-8000-00000000000b', '61000000-0000-4000-8000-0000000000e4', false);

insert into public.customers (id, full_name, phone, source_id, owner_id) values
  ('81000000-0000-4000-8000-000000000011', 'Khách 11', '0922 000 011', tests.src('facebook'), '61000000-0000-4000-8000-0000000000e1'),
  ('81000000-0000-4000-8000-000000000012', 'Khách 12', '0922 000 012', tests.src('facebook'), '61000000-0000-4000-8000-0000000000e1'),
  ('81000000-0000-4000-8000-000000000021', 'Khách 21', '0922 000 021', tests.src('facebook'), '61000000-0000-4000-8000-0000000000e2'),
  ('81000000-0000-4000-8000-000000000031', 'Khách 31', '0922 000 031', tests.src('zalo'), '61000000-0000-4000-8000-0000000000e3'),
  ('81000000-0000-4000-8000-000000000032', 'Khách 32', '0922 000 032', tests.src('zalo'), '61000000-0000-4000-8000-0000000000e3'),
  ('81000000-0000-4000-8000-000000000041', 'Khách 41', '0922 000 041', tests.src('zalo'), '61000000-0000-4000-8000-0000000000e4'),
  ('81000000-0000-4000-8000-000000000000', 'Khách kho 0', '0922 000 000', tests.src('website'), null),
  ('81000000-0000-4000-8000-000000000001', 'Khách kho 1', '0922 000 001', tests.src('website'), null),
  ('81000000-0000-4000-8000-0000000000de', 'Khách xóa', '0922 000 099', tests.src('tu_tim'), '61000000-0000-4000-8000-0000000000e1');
update public.customers set deleted_at = now() where id = '81000000-0000-4000-8000-0000000000de';

-- Chỉ xét dữ liệu test (bỏ qua seed nếu có).
create view tests.my_history with (security_invoker = true) as
  select h.* from public.ownership_history h where h.customer_id::text like '81000000-%';
grant select on tests.my_history to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Chưa đăng nhập / không có quyền
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok('select 1 from public.ownership_history', '42501', null, 'anon: không đọc được lịch sử chủ sở hữu');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000011', null, 'x')$$,
  '42501', null, 'anon: không gọi được transfer_customer');
select throws_ok($$select public.handover_user_customers('61000000-0000-4000-8000-0000000000e1', '61000000-0000-4000-8000-0000000000e2', 'x')$$,
  '42501', null, 'anon: không gọi được handover_user_customers');

select tests.login('61000000-0000-4000-8000-0000000000f1');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000011', null, 'x')$$,
  '42501', null, 'marketing: không đổi được người phụ trách');
select tests.login('61000000-0000-4000-8000-0000000000d1');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000011', null, 'x')$$,
  '42501', null, 'director: không đổi được người phụ trách (chỉ xem)');
select tests.login('61000000-0000-4000-8000-0000000000b1');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000011', null, 'x')$$,
  '42501', null, 'chưa có vai trò: không đổi được người phụ trách');
select tests.login('61000000-0000-4000-8000-0000000000e3');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000031', null, 'x')$$,
  '42501', null, 'tài khoản đã khóa: không trả được khách của mình');

-- ---------------------------------------------------------------------------
-- sale1
-- ---------------------------------------------------------------------------
select tests.login('61000000-0000-4000-8000-0000000000e1');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000012', null, '   ')$$,
  'P0001', 'Cần ghi lý do', 'sale1: trả khách thiếu lý do bị chặn');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000011', '61000000-0000-4000-8000-0000000000e2', 'nhờ bạn')$$,
  '42501', null, 'sale1: không chuyển thẳng khách cho sale2');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000021', null, 'x')$$,
  'P0001', 'Không tìm thấy khách', 'sale1: không đụng được khách của sale2 (báo không tìm thấy)');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000000', '61000000-0000-4000-8000-0000000000e1', 'tự nhận')$$,
  'P0001', 'Không tìm thấy khách', 'sale1: không tự nhận lead trong kho');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-0000000000de', null, 'x')$$,
  'P0001', 'Không tìm thấy khách', 'sale1: không đổi được khách đã xóa mềm');
select throws_ok($$select public.handover_user_customers('61000000-0000-4000-8000-0000000000e1', '61000000-0000-4000-8000-0000000000e2', 'x')$$,
  '42501', null, 'sale1: không gọi được bàn giao hàng loạt');
select throws_ok($$insert into public.ownership_history (customer_id, to_owner_id, action, reason) values ('81000000-0000-4000-8000-000000000011', '61000000-0000-4000-8000-0000000000e1', 'assign', 'giả')$$,
  '42501', null, 'sale1: không tự ghi lịch sử chủ sở hữu');
select lives_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000012', null, 'Khách cần sản phẩm khác')$$,
  'sale1: trả khách của mình về kho kèm lý do');
select is_empty($$select 1 from public.customers where id = '81000000-0000-4000-8000-000000000012'$$,
  'sale1: sau khi trả, không còn thấy khách đó');

-- ---------------------------------------------------------------------------
-- leader1 (nhóm A)
-- ---------------------------------------------------------------------------
select tests.login('61000000-0000-4000-8000-0000000000c1');
select lives_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000000', '61000000-0000-4000-8000-0000000000e1', 'Giao lead mới')$$,
  'leader1: giao lead trong kho cho sale1');
select lives_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000012', '61000000-0000-4000-8000-0000000000e2', 'Giao lại khách sale1 trả')$$,
  'leader1: giao khách sale1 vừa trả cho sale2');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000021', '61000000-0000-4000-8000-0000000000e4', 'chuyển nhóm')$$,
  '42501', null, 'leader1: không giao được cho sale nhóm B');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000041', '61000000-0000-4000-8000-0000000000e1', 'lấy khách')$$,
  'P0001', 'Không tìm thấy khách', 'leader1: không đụng được khách của nhóm B');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000021', '61000000-0000-4000-8000-0000000000e3', 'x')$$,
  'P0001', 'Người nhận phải là sale hoặc leader đang hoạt động', 'leader1: không giao cho sale đã khóa');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000021', '61000000-0000-4000-8000-0000000000f1', 'x')$$,
  'P0001', 'Người nhận phải là sale hoặc leader đang hoạt động', 'leader1: không giao cho marketing');
select throws_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000021', '61000000-0000-4000-8000-0000000000e2', 'x')$$,
  'P0001', 'Khách đang thuộc người này', 'leader1: giao cho chính người đang giữ bị chặn');
select lives_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000021', null, 'Chăm sóc chậm 7 ngày')$$,
  'leader1: thu hồi khách của sale2 về kho');
select throws_ok($$select public.handover_user_customers('61000000-0000-4000-8000-0000000000e4', '61000000-0000-4000-8000-0000000000c1', 'x')$$,
  '42501', null, 'leader1: không bàn giao được khách của sale nhóm B');
select throws_ok($$select public.handover_user_customers('61000000-0000-4000-8000-0000000000e3', '61000000-0000-4000-8000-0000000000c1', '')$$,
  'P0001', 'Cần ghi lý do', 'leader1: bàn giao thiếu lý do bị chặn');
select is(public.handover_user_customers('61000000-0000-4000-8000-0000000000e3', '61000000-0000-4000-8000-0000000000c1', 'Sale3 nghỉ việc'),
  2, 'leader1: bàn giao 2 khách của sale3 (đã khóa) về cho mình');

-- ---------------------------------------------------------------------------
-- admin
-- ---------------------------------------------------------------------------
select tests.login('61000000-0000-4000-8000-0000000000a1');
select lives_ok($$select public.transfer_customer('81000000-0000-4000-8000-000000000041', '61000000-0000-4000-8000-0000000000e1', 'Điều chuyển giữa nhóm')$$,
  'admin: chuyển khách giữa hai nhóm');
select throws_ok($$select public.handover_user_customers('61000000-0000-4000-8000-0000000000e2', '61000000-0000-4000-8000-0000000000e2', 'x')$$,
  'P0001', 'Người nhận phải khác người bàn giao', 'admin: bàn giao cho chính người đó bị chặn');
select is(public.handover_user_customers('61000000-0000-4000-8000-0000000000e4', '61000000-0000-4000-8000-0000000000c2', 'Không có khách'),
  0, 'admin: bàn giao người không còn khách -> 0');

-- ---------------------------------------------------------------------------
-- Kết quả sau các thao tác
-- ---------------------------------------------------------------------------
reset role;
select is(tests.owner_of('81000000-0000-4000-8000-000000000000'), '61000000-0000-4000-8000-0000000000e1'::uuid, 'c00 đã thuộc sale1');
select is(tests.owner_of('81000000-0000-4000-8000-000000000012'), '61000000-0000-4000-8000-0000000000e2'::uuid, 'c12 đã thuộc sale2');
select is(tests.owner_of('81000000-0000-4000-8000-000000000021'), null, 'c21 đã về kho');
select is(tests.owner_of('81000000-0000-4000-8000-000000000031'), '61000000-0000-4000-8000-0000000000c1'::uuid, 'c31 đã về leader1');
select is(tests.owner_of('81000000-0000-4000-8000-000000000041'), '61000000-0000-4000-8000-0000000000e1'::uuid, 'c41 đã thuộc sale1');
select is(tests.owner_of('81000000-0000-4000-8000-0000000000de'), '61000000-0000-4000-8000-0000000000e1'::uuid, 'khách đã xóa mềm không bị đổi chủ');
select ok((select assigned_at is not null from public.customers where id = '81000000-0000-4000-8000-000000000000'),
  'giao khách: ghi thời điểm nhận (assigned_at)');

select results_eq(
  $$select action, count(*)::int from tests.my_history group by action order by action$$,
  $$values ('assign', 2), ('handover', 2), ('recall', 1), ('return', 1), ('transfer', 1)$$,
  'lịch sử: đúng số dòng theo loại thao tác');
select is(
  (select row(from_owner_id, to_owner_id, reason, created_by)::text from tests.my_history
   where customer_id = '81000000-0000-4000-8000-000000000012' and action = 'return'),
  row('61000000-0000-4000-8000-0000000000e1'::uuid, null::uuid, 'Khách cần sản phẩm khác', '61000000-0000-4000-8000-0000000000e1'::uuid)::text,
  'lịch sử: ghi đủ từ ai, sang ai, lý do, người thực hiện');
select is(
  (select count(*)::int from public.audit_log
   where record_id = '81000000-0000-4000-8000-000000000021' and changes ? 'owner_id' and reason = 'Chăm sóc chậm 7 ngày'),
  1, 'audit_log: ghi đổi owner kèm lý do');
select throws_ok($$update public.ownership_history set reason = 'sửa' where customer_id = '81000000-0000-4000-8000-000000000021'$$,
  '42501', null, 'lịch sử: không sửa được (kể cả postgres)');
select throws_ok($$delete from public.ownership_history where customer_id = '81000000-0000-4000-8000-000000000021'$$,
  '42501', null, 'lịch sử: không xóa được (kể cả postgres)');

-- ---------------------------------------------------------------------------
-- Ai xem được lịch sử nào (theo khách đang xem được)
-- ---------------------------------------------------------------------------
select tests.login('61000000-0000-4000-8000-0000000000e1');
select results_eq($$select distinct customer_id from tests.my_history order by 1$$,
  $$values ('81000000-0000-4000-8000-000000000000'::uuid), ('81000000-0000-4000-8000-000000000041'::uuid)$$,
  'sale1: chỉ thấy lịch sử khách đang thuộc mình (không thấy khách đã trả)');
select tests.login('61000000-0000-4000-8000-0000000000e2');
select results_eq($$select distinct customer_id from tests.my_history order by 1$$,
  $$values ('81000000-0000-4000-8000-000000000012'::uuid)$$,
  'sale2: chỉ thấy lịch sử khách của mình');
select tests.login('61000000-0000-4000-8000-0000000000c1');
select is((select count(distinct customer_id)::int from tests.my_history), 6,
  'leader1: thấy lịch sử khách trong nhóm + kho (c00, c12, c21, c31, c32, c41 nay thuộc sale1)');
select tests.login('61000000-0000-4000-8000-0000000000c2');
select results_eq($$select distinct customer_id from tests.my_history order by 1$$,
  $$values ('81000000-0000-4000-8000-000000000021'::uuid)$$,
  'leader2: chỉ thấy lịch sử khách trong kho, không thấy khách nhóm A');
select tests.login('61000000-0000-4000-8000-0000000000f1');
select is_empty('select 1 from tests.my_history', 'marketing: không thấy lịch sử nào');
select tests.login('61000000-0000-4000-8000-0000000000d1');
select is((select count(*)::int from tests.my_history), 7, 'director: thấy toàn bộ lịch sử');

select * from finish();
rollback;
