-- T6: Ngày làm việc (bỏ T7, CN, ngày lễ) theo giờ VN và cảnh báo lead cho leader/admin.
-- Dữ liệu test tự tạo trong transaction (rollback cuối file), không phụ thuộc seed.sql.
-- Lịch tham chiếu: 01/01/2027 là thứ 6; 04/01/2027 là thứ 2; 15/01/2027 là thứ 6.
begin;
create extension if not exists pgtap with schema extensions;

select plan(32);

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

-- Giờ VN -> timestamptz
create function tests.vn(p_local text) returns timestamptz language sql immutable as $$
  select (p_local::timestamp) at time zone 'Asia/Ho_Chi_Minh'
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- Bỏ ngày lễ có sẵn (seed) trong khoảng test để kết quả cố định, rồi thêm ngày lễ test.
delete from public.holidays where holiday_date between '2026-12-01' and '2027-02-28';
insert into public.holidays (holiday_date, name) values ('2027-01-01', 'Tết Dương lịch (test)');

-- ---------------------------------------------------------------------------
-- working_days_between
-- ---------------------------------------------------------------------------
select is(public.working_days_between(tests.vn('2027-01-04 09:00'), tests.vn('2027-01-07 17:00')), 3,
  'T2 -> T5: 3 ngày làm việc (không tính ngày bắt đầu)');
select is(public.working_days_between(tests.vn('2027-01-08 09:00'), tests.vn('2027-01-11 09:00')), 1,
  'T6 -> T2 tuần sau: 1 ngày (bỏ T7, CN)');
select is(public.working_days_between(tests.vn('2026-12-31 09:00'), tests.vn('2027-01-04 09:00')), 1,
  '31/12 -> 04/01: 1 ngày (bỏ ngày lễ 01/01 và cuối tuần)');
select is(public.working_days_between(tests.vn('2027-01-04 08:00'), tests.vn('2027-01-04 18:00')), 0,
  'cùng ngày: 0');
select is(public.working_days_between(tests.vn('2027-01-07 08:00'), tests.vn('2027-01-04 08:00')), 0,
  'mốc kết thúc trước mốc bắt đầu: 0');
select is(public.working_days_between(tests.vn('2027-01-04 23:30'), tests.vn('2027-01-05 01:00')), 1,
  'tính theo ngày giờ VN: 23:30 T2 -> 01:00 T3 là 1 ngày (cùng ngày nếu tính theo UTC)');
select is(public.working_days_between(null, tests.vn('2027-01-05 01:00')), 0, 'mốc NULL: 0');

-- ---------------------------------------------------------------------------
-- Người dùng & khách test
--   Nhóm A: leader l1, sale s1, s2. Nhóm B: leader l2, sale s4.
-- ---------------------------------------------------------------------------
select tests.create_user('63000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('63000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('63000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('63000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('63000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('63000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('63000000-0000-4000-8000-0000000000e4', 's4@test.local', 'sale');
select tests.create_user('63000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');

insert into public.teams (id, name) values
  ('73000000-0000-4000-8000-00000000000a', 'Nhóm CB A'),
  ('73000000-0000-4000-8000-00000000000b', 'Nhóm CB B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('73000000-0000-4000-8000-00000000000a', '63000000-0000-4000-8000-0000000000c1', true),
  ('73000000-0000-4000-8000-00000000000a', '63000000-0000-4000-8000-0000000000e1', false),
  ('73000000-0000-4000-8000-00000000000a', '63000000-0000-4000-8000-0000000000e2', false),
  ('73000000-0000-4000-8000-00000000000b', '63000000-0000-4000-8000-0000000000c2', true),
  ('73000000-0000-4000-8000-00000000000b', '63000000-0000-4000-8000-0000000000e4', false);

-- x01..x10: (owner, trạng thái, assigned_at, last_activity_at) — mốc tính 15/01/2027 10:00 (thứ 6).
insert into public.customers (id, full_name, phone, source_id, owner_id, consult_status) values
  ('83000000-0000-4000-8000-000000000001', 'X01', '0944 000 001', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e1', 'moi'),
  ('83000000-0000-4000-8000-000000000002', 'X02', '0944 000 002', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e1', 'moi'),
  ('83000000-0000-4000-8000-000000000003', 'X03', '0944 000 003', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e1', 'dang_tu_van'),
  ('83000000-0000-4000-8000-000000000004', 'X04', '0944 000 004', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e1', 'dang_tu_van'),
  ('83000000-0000-4000-8000-000000000005', 'X05', '0944 000 005', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e1', 'chot'),
  ('83000000-0000-4000-8000-000000000006', 'X06', '0944 000 006', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e4', 'moi'),
  ('83000000-0000-4000-8000-000000000007', 'X07', '0944 000 007', tests.src('facebook'), null, 'moi'),
  ('83000000-0000-4000-8000-000000000008', 'X08', '0944 000 008', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e1', 'moi'),
  ('83000000-0000-4000-8000-000000000009', 'X09', '0944 000 009', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e1', 'moi'),
  ('83000000-0000-4000-8000-000000000010', 'X10', '0944 000 010', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e2', 'moi'),
  ('83000000-0000-4000-8000-000000000011', 'X11', '0944 000 011', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e2', 'khong_tiem_nang');

update public.customers c set assigned_at = v.a, last_activity_at = v.l
from (values
  ('83000000-0000-4000-8000-000000000001'::uuid, tests.vn('2027-01-12 09:00'), null::timestamptz), -- chưa liên hệ đủ 3 ngày -> cảnh báo
  ('83000000-0000-4000-8000-000000000002'::uuid, tests.vn('2027-01-13 09:00'), null),               -- chưa liên hệ 2 ngày -> chưa
  ('83000000-0000-4000-8000-000000000003'::uuid, tests.vn('2027-01-04 09:00'), tests.vn('2027-01-06 15:00')), -- đủ 7 ngày không ghi chú -> cảnh báo
  ('83000000-0000-4000-8000-000000000004'::uuid, tests.vn('2027-01-04 09:00'), tests.vn('2027-01-07 15:00')), -- 6 ngày -> chưa
  ('83000000-0000-4000-8000-000000000005'::uuid, tests.vn('2026-12-01 09:00'), null),               -- đã chốt -> không cảnh báo
  ('83000000-0000-4000-8000-000000000006'::uuid, tests.vn('2027-01-04 09:00'), null),               -- nhóm B, chưa liên hệ 9 ngày
  ('83000000-0000-4000-8000-000000000008'::uuid, tests.vn('2027-01-04 09:00'), tests.vn('2027-01-14 09:00')), -- "Mới" nhưng có ghi chú sau khi nhận
  ('83000000-0000-4000-8000-000000000009'::uuid, tests.vn('2027-01-04 09:00'), tests.vn('2027-01-02 09:00')), -- chỉ có ghi chú trước khi nhận -> vẫn chưa liên hệ
  ('83000000-0000-4000-8000-000000000010'::uuid, tests.vn('2026-12-31 09:00'), null),               -- dùng để test ngày lễ
  ('83000000-0000-4000-8000-000000000011'::uuid, tests.vn('2026-12-01 09:00'), null)                -- không tiềm năng -> không cảnh báo
) as v(id, a, l)
where c.id = v.id;
-- Khách đã xóa mềm, quá hạn: không cảnh báo.
insert into public.customers (id, full_name, phone, source_id, owner_id) values
  ('83000000-0000-4000-8000-0000000000de', 'XDEL', '0944 000 099', tests.src('facebook'), '63000000-0000-4000-8000-0000000000e1');
update public.customers set assigned_at = tests.vn('2027-01-04 09:00'), deleted_at = now()
where id = '83000000-0000-4000-8000-0000000000de';

create view tests.alerts_jan15 with (security_invoker = true) as
  select a.customer_id, a.alert_type, a.working_days
  from public.lead_alerts(tests.vn('2027-01-15 10:00'), 200, 0) a
  where a.customer_id::text like '83000000-%';
grant select on tests.alerts_jan15 to authenticated;

-- ---------------------------------------------------------------------------
-- Quyền gọi
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok('select 1 from public.holidays', '42501', null, 'anon: không đọc được ngày lễ');
select throws_ok($$select * from public.lead_alerts()$$, '42501', null, 'anon: không gọi được cảnh báo lead');
select throws_ok($$select public.working_days_between(now(), now())$$, '42501', null, 'anon: không gọi được hàm đếm ngày');

select tests.login('63000000-0000-4000-8000-0000000000e1');
select throws_ok($$select * from public.lead_alerts()$$, '42501', null, 'sale: không xem cảnh báo lead (chỉ leader/admin)');
select isnt_empty($$select 1 from public.holidays where holiday_date = '2027-01-01'$$, 'sale: xem được lịch nghỉ lễ');
select throws_ok($$insert into public.holidays (holiday_date, name) values ('2027-04-30', 'Thử')$$,
  '42501', null, 'sale: không thêm được ngày lễ');
select lives_ok($$delete from public.holidays where holiday_date = '2027-01-01'$$, 'sale: lệnh xóa ngày lễ chạy nhưng không xóa dòng nào');

select tests.login('63000000-0000-4000-8000-0000000000f1');
select throws_ok($$select * from public.lead_alerts()$$, '42501', null, 'marketing: không xem cảnh báo lead');
select tests.login('63000000-0000-4000-8000-0000000000d1');
select throws_ok($$select * from public.lead_alerts()$$, '42501', null, 'director: không xem cảnh báo lead');
select throws_ok($$insert into public.holidays (holiday_date, name) values ('2027-04-30', 'Thử')$$,
  '42501', null, 'director: không thêm được ngày lễ');

-- ---------------------------------------------------------------------------
-- leader1: cảnh báo nhóm A tại 15/01/2027 10:00
-- ---------------------------------------------------------------------------
select tests.login('63000000-0000-4000-8000-0000000000c1');
select results_eq(
  'select customer_id, alert_type, working_days from tests.alerts_jan15 order by customer_id',
  $$values
    ('83000000-0000-4000-8000-000000000001'::uuid, 'chua_lien_he', 3),
    ('83000000-0000-4000-8000-000000000003'::uuid, 'cham_soc_cham', 7),
    ('83000000-0000-4000-8000-000000000009'::uuid, 'chua_lien_he', 9),
    ('83000000-0000-4000-8000-000000000010'::uuid, 'chua_lien_he', 10)$$,
  'leader1: đúng 4 cảnh báo của nhóm A');
select is_empty($$select 1 from tests.alerts_jan15 where customer_id = '83000000-0000-4000-8000-000000000002'$$,
  'chưa liên hệ 2 ngày làm việc: chưa cảnh báo (cảnh báo khi đủ 3)');
select is_empty($$select 1 from tests.alerts_jan15 where customer_id = '83000000-0000-4000-8000-000000000004'$$,
  '6 ngày làm việc không ghi chú: chưa cảnh báo (cảnh báo khi đủ 7)');
select is_empty($$select 1 from tests.alerts_jan15 where customer_id in ('83000000-0000-4000-8000-000000000005', '83000000-0000-4000-8000-000000000011')$$,
  'khách đã chốt / không tiềm năng: không cảnh báo');
select is_empty($$select 1 from tests.alerts_jan15 where customer_id = '83000000-0000-4000-8000-000000000008'$$,
  'trạng thái vẫn "Mới" nhưng đã có ghi chú sau khi nhận: không tính là chưa liên hệ');
select is_empty($$select 1 from tests.alerts_jan15 where customer_id in ('83000000-0000-4000-8000-000000000006', '83000000-0000-4000-8000-000000000007', '83000000-0000-4000-8000-0000000000de')$$,
  'leader1: không thấy khách nhóm B, kho, khách đã xóa mềm');

-- Ngày lễ: x10 nhận 31/12/2026. Đến 05/01/2027 (thứ 3): 04, 05 = 2 ngày (01/01 là lễ) -> chưa cảnh báo.
select is_empty(
  $$select 1 from public.lead_alerts(tests.vn('2027-01-05 10:00'), 200, 0) where customer_id = '83000000-0000-4000-8000-000000000010'$$,
  'ngày lễ 01/01 không tính: 2 ngày làm việc -> chưa cảnh báo');

-- ---------------------------------------------------------------------------
-- admin: thêm/xóa ngày lễ ảnh hưởng ngay tới cảnh báo; thấy mọi nhóm
-- ---------------------------------------------------------------------------
select tests.login('63000000-0000-4000-8000-0000000000a1');
select lives_ok($$delete from public.holidays where holiday_date = '2027-01-01'$$, 'admin: xóa ngày lễ');
select isnt_empty(
  $$select 1 from public.lead_alerts(tests.vn('2027-01-05 10:00'), 200, 0) where customer_id = '83000000-0000-4000-8000-000000000010'$$,
  'bỏ ngày lễ 01/01: thành 3 ngày làm việc -> cảnh báo');
select lives_ok($$insert into public.holidays (holiday_date, name) values ('2027-01-01', 'Tết Dương lịch')$$, 'admin: thêm ngày lễ');
select is((select created_by from public.holidays where holiday_date = '2027-01-01'),
  '63000000-0000-4000-8000-0000000000a1'::uuid, 'ngày lễ ghi người nhập');
select throws_ok($$insert into public.holidays (holiday_date, name) values ('2027-01-01', 'Trùng')$$,
  '23505', null, 'admin: không nhập trùng ngày lễ');
select is((select count(*)::int from tests.alerts_jan15), 5, 'admin: thấy cảnh báo của mọi nhóm (4 nhóm A + 1 nhóm B)');
select is(
  (select alert_type || ':' || working_days from tests.alerts_jan15 where customer_id = '83000000-0000-4000-8000-000000000006'),
  'chua_lien_he:9', 'admin: thấy cảnh báo của nhóm B');

select tests.login('63000000-0000-4000-8000-0000000000c2');
select results_eq('select customer_id from tests.alerts_jan15',
  $$values ('83000000-0000-4000-8000-000000000006'::uuid)$$, 'leader2: chỉ thấy cảnh báo của nhóm B');

select * from finish();
rollback;
