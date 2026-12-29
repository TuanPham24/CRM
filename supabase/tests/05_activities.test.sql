-- T5: Ghi chú tư vấn & hoạt động — phân quyền theo vai trò, bất biến, đính chính, last_activity_at.
-- Dữ liệu test tự tạo trong transaction (rollback cuối file), không phụ thuộc seed.sql.
begin;
create extension if not exists pgtap with schema extensions;

select plan(35);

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

grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Dữ liệu test
--   Nhóm A: leader l1, sale s1, s2, s3 (khóa). Nhóm B: leader l2, sale s4.
--   Khách: c11 (s1), c21 (s2), c31 (s3), c41 (s4), c00 (kho), cdel (s1, đã xóa mềm)
--   Hoạt động có sẵn: a11 (c11), a21 (c21), a31 (c31), a41 (c41), a00 (c00)
-- ---------------------------------------------------------------------------
select tests.create_user('62000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('62000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('62000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('62000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('62000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('62000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('62000000-0000-4000-8000-0000000000e3', 's3@test.local', 'sale', false);
select tests.create_user('62000000-0000-4000-8000-0000000000e4', 's4@test.local', 'sale');
select tests.create_user('62000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');

insert into public.teams (id, name) values
  ('72000000-0000-4000-8000-00000000000a', 'Nhóm HĐ A'),
  ('72000000-0000-4000-8000-00000000000b', 'Nhóm HĐ B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('72000000-0000-4000-8000-00000000000a', '62000000-0000-4000-8000-0000000000c1', true),
  ('72000000-0000-4000-8000-00000000000a', '62000000-0000-4000-8000-0000000000e1', false),
  ('72000000-0000-4000-8000-00000000000a', '62000000-0000-4000-8000-0000000000e2', false),
  ('72000000-0000-4000-8000-00000000000a', '62000000-0000-4000-8000-0000000000e3', false),
  ('72000000-0000-4000-8000-00000000000b', '62000000-0000-4000-8000-0000000000c2', true),
  ('72000000-0000-4000-8000-00000000000b', '62000000-0000-4000-8000-0000000000e4', false);

insert into public.customers (id, full_name, phone, source_id, owner_id) values
  ('82000000-0000-4000-8000-000000000011', 'Khách 11', '0933 000 011', tests.src('facebook'), '62000000-0000-4000-8000-0000000000e1'),
  ('82000000-0000-4000-8000-000000000021', 'Khách 21', '0933 000 021', tests.src('facebook'), '62000000-0000-4000-8000-0000000000e2'),
  ('82000000-0000-4000-8000-000000000031', 'Khách 31', '0933 000 031', tests.src('zalo'), '62000000-0000-4000-8000-0000000000e3'),
  ('82000000-0000-4000-8000-000000000041', 'Khách 41', '0933 000 041', tests.src('zalo'), '62000000-0000-4000-8000-0000000000e4'),
  ('82000000-0000-4000-8000-000000000000', 'Khách kho', '0933 000 000', tests.src('website'), null),
  ('82000000-0000-4000-8000-0000000000de', 'Khách xóa', '0933 000 099', tests.src('tu_tim'), '62000000-0000-4000-8000-0000000000e1');
update public.customers set deleted_at = now() where id = '82000000-0000-4000-8000-0000000000de';

insert into public.activities (id, customer_id, activity_type, content) values
  ('92000000-0000-4000-8000-000000000011', '82000000-0000-4000-8000-000000000011', 'cuoc_goi', 'Gọi lần 1, khách hẹn tuần sau'),
  ('92000000-0000-4000-8000-000000000021', '82000000-0000-4000-8000-000000000021', 'ghi_chu', 'Đã gửi báo giá'),
  ('92000000-0000-4000-8000-000000000031', '82000000-0000-4000-8000-000000000031', 'ghi_chu', 'Khách quan tâm gói cơ bản'),
  ('92000000-0000-4000-8000-000000000041', '82000000-0000-4000-8000-000000000041', 'gap_mat', 'Gặp tại văn phòng'),
  ('92000000-0000-4000-8000-000000000000', '82000000-0000-4000-8000-000000000000', 'ghi_chu', 'Lead mới, chưa gọi');

create view tests.my_activities with (security_invoker = true) as
  select id, customer_id from public.activities where id::text like '92000000-%' or customer_id::text like '82000000-%';
grant select on tests.my_activities to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Chưa đăng nhập
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok('select 1 from public.activities', '42501', null, 'anon: không đọc được hoạt động');
select throws_ok($$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000011', 'x')$$,
  '42501', null, 'anon: không thêm được hoạt động');

-- ---------------------------------------------------------------------------
-- sale1
-- ---------------------------------------------------------------------------
select tests.login('62000000-0000-4000-8000-0000000000e1');
select results_eq('select id from tests.my_activities order by id',
  $$values ('92000000-0000-4000-8000-000000000011'::uuid)$$,
  'sale1: chỉ thấy hoạt động của khách mình');
select lives_ok(
  $$insert into public.activities (customer_id, activity_type, content) values ('82000000-0000-4000-8000-000000000011', 'ghi_chu', 'Khách tiềm năng cao, dự kiến chốt tháng sau')$$,
  'sale1: thêm ghi chú cho khách của mình');
select lives_ok(
  $$insert into public.activities (customer_id, activity_type, content, occurred_at) values ('82000000-0000-4000-8000-000000000011', 'cuoc_goi', 'Ghi bù cuộc gọi hôm qua', now() - interval '1 day')$$,
  'sale1: ghi bù hoạt động đã diễn ra');
select throws_ok(
  $$insert into public.activities (customer_id, content, occurred_at) values ('82000000-0000-4000-8000-000000000011', 'Tương lai', now() + interval '1 day')$$,
  '23514', null, 'sale1: thời điểm ở tương lai bị chặn');
select throws_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000011', '   ')$$,
  '23514', null, 'sale1: nội dung rỗng bị chặn');
select throws_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000021', 'Ghi vào khách người khác')$$,
  '42501', null, 'sale1: không thêm được hoạt động cho khách của sale2');
select throws_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000000', 'Ghi vào kho')$$,
  '42501', null, 'sale1: không thêm được hoạt động cho lead trong kho');
select throws_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-0000000000de', 'Ghi vào khách đã xóa')$$,
  '42501', null, 'sale1: không thêm được hoạt động cho khách đã xóa mềm');
select throws_ok(
  $$update public.activities set content = 'Sửa' where id = '92000000-0000-4000-8000-000000000011'$$,
  '42501', null, 'sale1: không sửa được ghi chú');
select throws_ok(
  $$delete from public.activities where id = '92000000-0000-4000-8000-000000000011'$$,
  '42501', null, 'sale1: không xóa được ghi chú');
select throws_ok(
  $$insert into public.activities (customer_id, content, created_by) values ('82000000-0000-4000-8000-000000000011', 'Giả danh', '62000000-0000-4000-8000-0000000000e2')$$,
  '42501', null, 'sale1: không tự đặt người viết');
select lives_ok(
  $$insert into public.activities (customer_id, content, corrects_activity_id) values ('82000000-0000-4000-8000-000000000011', 'Đính chính: khách hẹn thứ 5, không phải tuần sau', '92000000-0000-4000-8000-000000000011')$$,
  'sale1: thêm ghi chú đính chính cho ghi chú cũ');
select throws_ok(
  $$insert into public.activities (customer_id, content, corrects_activity_id) values ('82000000-0000-4000-8000-000000000011', 'Đính chính sai khách', '92000000-0000-4000-8000-000000000021')$$,
  '23514', null, 'sale1: đính chính ghi chú của khách khác bị chặn');

reset role;
select is((select count(*)::int from public.activities where customer_id = '82000000-0000-4000-8000-000000000011'), 4,
  'khách c11 có 4 hoạt động (1 cũ + 3 sale1 vừa thêm)');
select is((select count(*)::int from public.activities
           where customer_id = '82000000-0000-4000-8000-000000000011' and created_by = '62000000-0000-4000-8000-0000000000e1'), 3,
  'người viết được ghi tự động là sale1');
select is((select content from public.activities where id = '92000000-0000-4000-8000-000000000011'),
  'Gọi lần 1, khách hẹn tuần sau', 'ghi chú gốc giữ nguyên sau khi đính chính');
select ok((select last_activity_at is not null from public.customers where id = '82000000-0000-4000-8000-000000000011'),
  'thêm hoạt động: cập nhật last_activity_at của khách');
select throws_ok($$update public.activities set content = 'x' where id = '92000000-0000-4000-8000-000000000011'$$,
  '42501', null, 'không sửa được ghi chú (kể cả postgres)');
select throws_ok($$delete from public.activities where id = '92000000-0000-4000-8000-000000000011'$$,
  '42501', null, 'không xóa được ghi chú (kể cả postgres)');

-- ---------------------------------------------------------------------------
-- leader1 / leader2
-- ---------------------------------------------------------------------------
select tests.login('62000000-0000-4000-8000-0000000000c1');
select is((select count(distinct customer_id)::int from tests.my_activities), 4,
  'leader1: thấy hoạt động của khách nhóm A + kho (c11, c21, c31, c00)');
select lives_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000021', 'Leader nhắc sale2 gọi lại')$$,
  'leader1: thêm ghi chú cho khách của thành viên nhóm');
select lives_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000000', 'Leader gọi thử lead trong kho')$$,
  'leader1: thêm ghi chú cho lead trong kho');
select throws_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000041', 'Ngoài nhóm')$$,
  '42501', null, 'leader1: không thêm được cho khách nhóm B');

select tests.login('62000000-0000-4000-8000-0000000000c2');
select results_eq('select distinct customer_id from tests.my_activities order by 1',
  $$values ('82000000-0000-4000-8000-000000000000'::uuid), ('82000000-0000-4000-8000-000000000041'::uuid)$$,
  'leader2: chỉ thấy hoạt động của khách nhóm B + kho');

-- ---------------------------------------------------------------------------
-- marketing / director / tài khoản khóa / admin
-- ---------------------------------------------------------------------------
select tests.login('62000000-0000-4000-8000-0000000000f1');
select is_empty('select 1 from tests.my_activities', 'marketing: không thấy hoạt động nào');
select throws_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000011', 'x')$$,
  '42501', null, 'marketing: không thêm được hoạt động');

select tests.login('62000000-0000-4000-8000-0000000000d1');
select is((select count(distinct customer_id)::int from tests.my_activities), 5,
  'director: thấy hoạt động của mọi khách chưa xóa');
select throws_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000011', 'x')$$,
  '42501', null, 'director: chỉ xem, không thêm được hoạt động');

select tests.login('62000000-0000-4000-8000-0000000000e3');
select is_empty('select 1 from tests.my_activities', 'sale3 (đã khóa): không thấy hoạt động, kể cả khách cũ');

select tests.login('62000000-0000-4000-8000-0000000000a1');
select lives_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-000000000041', 'Admin ghi chú')$$,
  'admin: thêm hoạt động cho khách bất kỳ');
select throws_ok(
  $$insert into public.activities (customer_id, content) values ('82000000-0000-4000-8000-0000000000de', 'x')$$,
  '42501', null, 'admin: không thêm hoạt động cho khách đã xóa mềm');

-- Chuyển khách: sale mới thấy toàn bộ lịch sử chăm sóc cũ; sale cũ không còn thấy.
select public.transfer_customer('82000000-0000-4000-8000-000000000021', '62000000-0000-4000-8000-0000000000e1', 'Sale2 chăm chậm');
select tests.login('62000000-0000-4000-8000-0000000000e1');
select is((select count(*)::int from tests.my_activities where customer_id = '82000000-0000-4000-8000-000000000021'), 2,
  'sale1 nhận c21: thấy cả 2 hoạt động cũ do sale2/leader ghi');
select tests.login('62000000-0000-4000-8000-0000000000e2');
select is_empty('select 1 from tests.my_activities', 'sale2 sau khi bị thu hồi: không còn thấy hoạt động của c21');

select * from finish();
rollback;
