-- T3: Khách hàng — chuẩn hóa SĐT, chặn trùng, ma trận quyền, định tuyến theo nguồn, xóa mềm, nhật ký.
-- Dữ liệu test tự tạo trong transaction (rollback cuối file), không phụ thuộc seed.sql.
begin;
create extension if not exists pgtap with schema extensions;

select plan(64);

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
--   Khách: c11, c12 (s1), c21 (s2), c31 (s3), c41 (s4), c00 (kho), cdel (s1, đã xóa mềm)
-- ---------------------------------------------------------------------------
select tests.create_user('60000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('60000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('60000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('60000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('60000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('60000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('60000000-0000-4000-8000-0000000000e3', 's3@test.local', 'sale', false);
select tests.create_user('60000000-0000-4000-8000-0000000000e4', 's4@test.local', 'sale');
select tests.create_user('60000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');
select tests.create_user('60000000-0000-4000-8000-0000000000b1', 'n1@test.local', null);

insert into public.teams (id, name) values
  ('70000000-0000-4000-8000-00000000000a', 'Nhóm KH A'),
  ('70000000-0000-4000-8000-00000000000b', 'Nhóm KH B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('70000000-0000-4000-8000-00000000000a', '60000000-0000-4000-8000-0000000000c1', true),
  ('70000000-0000-4000-8000-00000000000a', '60000000-0000-4000-8000-0000000000e1', false),
  ('70000000-0000-4000-8000-00000000000a', '60000000-0000-4000-8000-0000000000e2', false),
  ('70000000-0000-4000-8000-00000000000a', '60000000-0000-4000-8000-0000000000e3', false),
  ('70000000-0000-4000-8000-00000000000b', '60000000-0000-4000-8000-0000000000c2', true),
  ('70000000-0000-4000-8000-00000000000b', '60000000-0000-4000-8000-0000000000e4', false);

insert into public.customers (id, full_name, phone, email, source_id, owner_id) values
  ('80000000-0000-4000-8000-000000000011', 'Nguyễn Văn Tèo', '0911 111 011', 'teo@example.com', tests.src('tu_tim'), '60000000-0000-4000-8000-0000000000e1'),
  ('80000000-0000-4000-8000-000000000012', 'Trần Thị Bé', '0911 111 012', null, tests.src('facebook'), '60000000-0000-4000-8000-0000000000e1'),
  ('80000000-0000-4000-8000-000000000021', 'Nguyễn Thị Hoa', '0911 111 021', 'hoa@example.com', tests.src('facebook'), '60000000-0000-4000-8000-0000000000e2'),
  ('80000000-0000-4000-8000-000000000031', 'Lê Văn Cũ', '0911 111 031', null, tests.src('zalo'), '60000000-0000-4000-8000-0000000000e3'),
  ('80000000-0000-4000-8000-000000000041', 'Phạm Văn Bê', '0911 111 041', null, tests.src('zalo'), '60000000-0000-4000-8000-0000000000e4'),
  ('80000000-0000-4000-8000-000000000000', 'Đặng Thị Kho', '0911 111 000', null, tests.src('website'), null),
  ('80000000-0000-4000-8000-0000000000de', 'Vũ Văn Xóa', '0911 111 099', null, tests.src('tu_tim'), '60000000-0000-4000-8000-0000000000e1');
update public.customers set deleted_at = now() where id = '80000000-0000-4000-8000-0000000000de';

-- Chỉ xét dữ liệu test (bỏ qua khách seed nếu có).
create view tests.my_customers with (security_invoker = true) as
  select id from public.customers where id::text like '80000000-%';
grant select on tests.my_customers to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Chuẩn hóa SĐT / email
-- ---------------------------------------------------------------------------
select is(public.normalize_phone('0912 345 678'), '0912345678', 'SĐT: bỏ khoảng trắng');
select is(public.normalize_phone('0912.345.678'), '0912345678', 'SĐT: bỏ dấu chấm');
select is(public.normalize_phone('+84 912 345 678'), '0912345678', 'SĐT: +84 -> 0');
select is(public.normalize_phone('84912345678'), '0912345678', 'SĐT: 84 -> 0');
select is(public.normalize_phone('+84 0912-345-678'), '0912345678', 'SĐT: +84 kèm số 0 thừa');
select is(public.normalize_phone('+1 (415) 555-0100'), '+14155550100', 'SĐT nước ngoài giữ dấu +');
select is(public.normalize_phone('   '), null, 'SĐT rỗng -> NULL');
select is(public.normalize_email('  Teo@Example.COM '), 'teo@example.com', 'Email: chữ thường, bỏ khoảng trắng');
select is(public.vn_unaccent('Đặng Thị Ánh'), 'dang thi anh', 'Bỏ dấu tiếng Việt (kể cả đ)');

-- ---------------------------------------------------------------------------
-- Chưa đăng nhập
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok('select 1 from public.customers', '42501', null, 'anon: không đọc được customers');
select throws_ok($$insert into public.customers (full_name, phone) values ('X', '0911222333')$$,
  '42501', null, 'anon: không thêm được khách');
select throws_ok($$select * from public.search_customers('nguyen')$$, '42501', null, 'anon: không gọi được tìm kiếm');
select throws_ok('select 1 from public.audit_log', '42501', null, 'anon: không đọc được nhật ký');

-- ---------------------------------------------------------------------------
-- sale1
-- ---------------------------------------------------------------------------
select tests.login('60000000-0000-4000-8000-0000000000e1');
select results_eq('select id from tests.my_customers order by id',
  $$values ('80000000-0000-4000-8000-000000000011'::uuid), ('80000000-0000-4000-8000-000000000012'::uuid)$$,
  'sale1: chỉ thấy 2 khách của mình (không thấy khách đã xóa, của người khác, kho)');
select results_eq($$select id from public.search_customers('nguyen') where id::text like '80000000-%'$$,
  $$values ('80000000-0000-4000-8000-000000000011'::uuid)$$,
  'sale1: tìm "nguyen" chỉ ra khách của mình, không ra "Nguyễn Thị Hoa" của sale2');
select results_eq($$select id from public.search_customers('0911111012')$$,
  $$values ('80000000-0000-4000-8000-000000000012'::uuid)$$, 'sale1: tìm theo SĐT');
select is_empty($$select 1 from public.search_customers('0911111021')$$,
  'sale1: tìm SĐT khách của sale2 không ra kết quả');

-- Định tuyến theo nguồn
-- (sale không được tự đặt id; tìm lại khách theo SĐT)
insert into public.customers (full_name, phone, source_id)
values ('Khách tự tìm', '0911 222 001', tests.src('tu_tim'));
select isnt_empty($$select 1 from public.customers where phone_normalized = '0911222001'$$,
  'sale1: nhập khách nguồn "Tự tìm" -> khách thuộc về mình');
insert into public.customers (full_name, phone, source_id)
values ('Lead quảng cáo', '0911 222 002', tests.src('facebook'));
select isnt_empty($$select 1 from public.customers where phone_normalized = '0911222002'$$,
  'sale1: tự nhập khách nguồn Facebook -> vẫn là khách của mình (quyết định 31/12/2026)');
insert into public.customers (full_name, phone, source_id, owner_id)
values ('Gán cho sale2', '0911 222 003', tests.src('gioi_thieu'), '60000000-0000-4000-8000-0000000000e2');
insert into public.customers (full_name, phone)
values ('Không ghi nguồn', '0911 222 004');

-- Đặt id cố định cho 4 khách vừa nhập để các bước sau dễ kiểm tra.
reset role;
update public.customers set id = ('80000000-0000-4000-8000-0000000000a' || right(phone_normalized, 1))::uuid
where phone_normalized in ('0911222001', '0911222002', '0911222003', '0911222004');
select tests.login('60000000-0000-4000-8000-0000000000e1');

-- Chặn trùng
select throws_ok(
  $$insert into public.customers (full_name, phone, source_id) values ('Trùng', '+84 911.111.021', tests.src('tu_tim'))$$,
  '23505', null, 'sale1: trùng SĐT với khách của sale2 (khác cách viết) bị chặn');
select throws_ok(
  $$insert into public.customers (full_name, email, source_id) values ('Trùng', 'HOA@example.com', tests.src('tu_tim'))$$,
  '23505', null, 'sale1: trùng email (khác hoa/thường) bị chặn');
select throws_ok(
  $$insert into public.customers (full_name, source_id) values ('Không liên hệ', tests.src('tu_tim'))$$,
  '23514', null, 'sale1: thiếu cả SĐT lẫn email bị chặn');
select throws_ok(
  $$insert into public.customers (full_name, phone, source_id) values ('Sai số', '12345', tests.src('tu_tim'))$$,
  '23514', null, 'sale1: SĐT sai định dạng bị chặn');

-- Sửa / xóa
select lives_ok(
  $$update public.customers set consult_status = 'dang_tu_van', potential_level = 'cao' where id = '80000000-0000-4000-8000-000000000011'$$,
  'sale1: cập nhật trạng thái tư vấn khách của mình');
select lives_ok(
  $$update public.customers set full_name = 'Bị sửa' where id = '80000000-0000-4000-8000-000000000021'$$,
  'sale1: lệnh sửa khách của sale2 chạy nhưng không đổi dòng nào');
select throws_ok(
  $$update public.customers set owner_id = '60000000-0000-4000-8000-0000000000e1' where id = '80000000-0000-4000-8000-000000000011'$$,
  '42501', null, 'sale1: không sửa được owner_id');
select throws_ok(
  $$update public.customers set deleted_at = now() where id = '80000000-0000-4000-8000-000000000011'$$,
  '42501', null, 'sale1: không tự xóa mềm bằng UPDATE');
select throws_ok(
  $$delete from public.customers where id = '80000000-0000-4000-8000-000000000011'$$,
  '42501', null, 'sale1: không xóa cứng được');
select throws_ok(
  $$select public.soft_delete_customer('80000000-0000-4000-8000-000000000011', 'thử')$$,
  '42501', null, 'sale1: không gọi được hàm xóa khách');
select is_empty('select 1 from public.audit_log', 'sale1: không đọc được nhật ký');

reset role;
select is((select owner_id from public.customers where id = '80000000-0000-4000-8000-0000000000a2'),
  '60000000-0000-4000-8000-0000000000e1'::uuid, 'khách nguồn Facebook do sale tự nhập: thuộc sale đó');
select is((select owner_id from public.customers where id = '80000000-0000-4000-8000-0000000000a3'),
  '60000000-0000-4000-8000-0000000000e1'::uuid, 'sale1 cố gán khách cho sale2: khách vẫn thuộc sale1 (không gán hộ được)');
select is((select owner_id from public.customers where id = '80000000-0000-4000-8000-0000000000a4'),
  '60000000-0000-4000-8000-0000000000e1'::uuid, 'sale nhập khách không ghi nguồn: thuộc sale đó');
select is((select created_by from public.customers where id = '80000000-0000-4000-8000-0000000000a2'),
  '60000000-0000-4000-8000-0000000000e1'::uuid, 'ghi người nhập');
select is((select full_name from public.customers where id = '80000000-0000-4000-8000-000000000021'),
  'Nguyễn Thị Hoa', 'khách của sale2 không bị sale1 sửa');
select is((select consult_status from public.customers where id = '80000000-0000-4000-8000-000000000011'),
  'dang_tu_van'::public.consult_status, 'trạng thái khách của sale1 đã đổi');

-- ---------------------------------------------------------------------------
-- sale2 / leader / marketing / director / admin / khóa / chưa có vai trò
-- ---------------------------------------------------------------------------
select tests.login('60000000-0000-4000-8000-0000000000e2');
select results_eq('select id from tests.my_customers',
  $$values ('80000000-0000-4000-8000-000000000021'::uuid)$$, 'sale2: chỉ thấy khách của mình');

select tests.login('60000000-0000-4000-8000-0000000000c1');
select results_eq('select id from tests.my_customers order by id',
  $$values ('80000000-0000-4000-8000-000000000000'::uuid), ('80000000-0000-4000-8000-000000000011'::uuid),
           ('80000000-0000-4000-8000-000000000012'::uuid), ('80000000-0000-4000-8000-000000000021'::uuid),
           ('80000000-0000-4000-8000-000000000031'::uuid), ('80000000-0000-4000-8000-0000000000a1'::uuid),
           ('80000000-0000-4000-8000-0000000000a2'::uuid), ('80000000-0000-4000-8000-0000000000a3'::uuid),
           ('80000000-0000-4000-8000-0000000000a4'::uuid)$$,
  'leader A: thấy khách nhóm A (kể cả của sale đã nghỉ) + kho; không thấy nhóm B, khách đã xóa');
select lives_ok(
  $$insert into public.customers (full_name, phone, source_id, owner_id) values ('Leader giao', '0911 333 001', tests.src('facebook'), '60000000-0000-4000-8000-0000000000e1')$$,
  'leader A: thêm khách cho sale trong nhóm');
select throws_ok(
  $$insert into public.customers (full_name, phone, owner_id) values ('Sai nhóm', '0911 333 002', '60000000-0000-4000-8000-0000000000e4')$$,
  '42501', null, 'leader A: không thêm khách cho sale nhóm B');
select lives_ok(
  $$update public.customers set consult_status = 'hen_lai' where id = '80000000-0000-4000-8000-000000000021'$$,
  'leader A: sửa khách của sale trong nhóm');
select lives_ok(
  $$select public.soft_delete_customer('80000000-0000-4000-8000-000000000012', 'Khách nhập trùng')$$,
  'leader A: xóa mềm khách trong nhóm');
select is_empty($$select 1 from public.customers where id = '80000000-0000-4000-8000-000000000012'$$,
  'leader A: khách đã xóa mềm không còn hiện');
select throws_like(
  $$select public.soft_delete_customer('80000000-0000-4000-8000-000000000041', 'thử')$$,
  '%Không tìm thấy khách%', 'leader A: không xóa được khách nhóm B (báo như không tồn tại)');
select throws_like(
  $$select public.soft_delete_customer('80000000-0000-4000-8000-000000000011', '  ')$$,
  '%lý do%', 'leader A: xóa khách bắt buộc ghi lý do');

select tests.login('60000000-0000-4000-8000-0000000000c2');
select results_eq('select id from tests.my_customers order by id',
  $$values ('80000000-0000-4000-8000-000000000000'::uuid), ('80000000-0000-4000-8000-000000000041'::uuid)$$,
  'leader B: thấy khách nhóm B + kho, không thấy khách nhóm A (kể cả khách sale nhóm A tự nhập)');

select tests.login('60000000-0000-4000-8000-0000000000f1');
select is_empty('select 1 from tests.my_customers', 'marketing: không thấy khách nào');
select is_empty($$select 1 from public.search_customers('nguyen')$$, 'marketing: tìm kiếm không ra khách');
select throws_ok(
  $$insert into public.customers (full_name, phone) values ('MKT nhập', '0911 444 001')$$,
  '42501', null, 'marketing: không thêm khách trực tiếp');

select tests.login('60000000-0000-4000-8000-0000000000d1');
select is((select count(*)::int from tests.my_customers), 9, 'director: thấy toàn bộ 9 khách test chưa xóa');
select lives_ok(
  $$update public.customers set full_name = 'Director sửa' where id = '80000000-0000-4000-8000-000000000011'$$,
  'director: lệnh sửa chạy nhưng không đổi dòng nào');
select throws_ok(
  $$insert into public.customers (full_name, phone) values ('Dir', '0911 444 002')$$,
  '42501', null, 'director: không thêm khách');
select isnt_empty('select 1 from public.audit_log', 'director: xem được nhật ký');

select tests.login('60000000-0000-4000-8000-0000000000a1');
select is((select count(*)::int from tests.my_customers), 11, 'admin: thấy cả khách đã xóa mềm (11)');
select lives_ok(
  $$select public.restore_customer('80000000-0000-4000-8000-000000000012', 'Leader xóa nhầm')$$,
  'admin: khôi phục khách đã xóa');
select throws_ok(
  $$select public.restore_customer('80000000-0000-4000-8000-000000000012', 'x')$$,
  'P0001', null, 'admin: khôi phục khách chưa bị xóa báo lỗi');

select tests.login('60000000-0000-4000-8000-0000000000e3');
select is_empty('select 1 from tests.my_customers', 'sale3 bị khóa: không thấy khách nào, kể cả khách cũ của mình');

select tests.login('60000000-0000-4000-8000-0000000000b1');
select is_empty('select 1 from tests.my_customers', 'chưa có vai trò: không thấy khách nào');

-- ---------------------------------------------------------------------------
-- Nhật ký & đồng ý quảng cáo
-- ---------------------------------------------------------------------------
reset role;
select is(
  (select count(*)::int from public.audit_log
   where record_id = '80000000-0000-4000-8000-000000000012' and action = 'soft_delete'
     and reason = 'Khách nhập trùng' and created_by = '60000000-0000-4000-8000-0000000000c1'),
  1, 'nhật ký: ghi xóa mềm kèm lý do và người xóa');
select is(
  (select count(*)::int from public.audit_log
   where record_id = '80000000-0000-4000-8000-000000000012' and action = 'restore'),
  1, 'nhật ký: ghi khôi phục');
select is(
  (select count(*)::int from public.audit_log
   where table_name = 'customers'
     and (changes::text ~* '(0911|@example\.com|full_name|phone|email|Nguyễn|Trần)')),
  0, 'nhật ký: không chứa tên, SĐT, email của khách');
select throws_ok('delete from public.audit_log', '42501', null, 'nhật ký: không xóa được');

update public.customers set marketing_consent = true where id = '80000000-0000-4000-8000-000000000011';
select ok((select consent_at is not null and unsubscribed_at is null from public.customers
           where id = '80000000-0000-4000-8000-000000000011'), 'bật đồng ý quảng cáo: tự ghi thời điểm đồng ý');
update public.customers set marketing_consent = false where id = '80000000-0000-4000-8000-000000000011';
select ok((select unsubscribed_at is not null from public.customers
           where id = '80000000-0000-4000-8000-000000000011'), 'tắt đồng ý quảng cáo: tự ghi thời điểm hủy');

select * from finish();
rollback;
