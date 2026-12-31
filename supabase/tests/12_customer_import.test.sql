-- T2: Import khách hàng (import_start / import_customers_batch / import_finish / import_check_duplicates).
begin;
create extension if not exists pgtap with schema extensions;

select plan(33);

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.create_user(p_id uuid, p_email text, p_role public.app_role)
returns uuid language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          '{"provider":"email"}', jsonb_build_object('full_name', p_email), now(), now());
  insert into public.user_roles (user_id, role) values (p_id, p_role);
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

-- Lưu id lượt import giữa các bước (bảng tạm, không phải dữ liệu thật).
create table tests.ctx (k text primary key, v uuid);
grant all on tests.ctx to authenticated;

grant execute on all functions in schema tests to anon, authenticated;

select tests.create_user('42000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('42000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('42000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('42000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('42000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('42000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('42000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');

insert into public.teams (id, name) values
  ('52000000-0000-4000-8000-00000000000a', 'Nhóm import A'),
  ('52000000-0000-4000-8000-00000000000b', 'Nhóm import B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('52000000-0000-4000-8000-00000000000a', '42000000-0000-4000-8000-0000000000c1', true),
  ('52000000-0000-4000-8000-00000000000a', '42000000-0000-4000-8000-0000000000e1', false),
  ('52000000-0000-4000-8000-00000000000b', '42000000-0000-4000-8000-0000000000c2', true),
  ('52000000-0000-4000-8000-00000000000b', '42000000-0000-4000-8000-0000000000e2', false);

-- Khách đã có (dữ liệu giả).
insert into public.customers (full_name, phone, email, source_id, owner_id) values
  ('Khách Có Sẵn', '0988 000 001', 'cosan@example.com', tests.src('facebook'), '42000000-0000-4000-8000-0000000000e2');

-- ---------------------------------------------------------------------------
-- Quyền bắt đầu import
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok($$select public.import_start('a.xlsx', 1, tests.src('facebook'))$$, '42501', null, 'anon: không import được');
select tests.login('42000000-0000-4000-8000-0000000000e1');
select throws_ok($$select public.import_start('a.xlsx', 1, tests.src('facebook'))$$, '42501', null, 'sale: không import được');
select tests.login('42000000-0000-4000-8000-0000000000f1');
select throws_ok($$select public.import_start('a.xlsx', 1, tests.src('facebook'))$$, '42501', null, 'marketing: không import được');
select tests.login('42000000-0000-4000-8000-0000000000d1');
select throws_ok($$select public.import_start('a.xlsx', 1, tests.src('facebook'))$$, '42501', null, 'director: không import được');
select throws_ok($$select * from public.import_check_duplicates(array['0988000001'], null)$$, '42501', null,
  'director: không dò trùng được');

select tests.login('42000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.import_start('a.xlsx', 1, tests.src('facebook'), '42000000-0000-4000-8000-0000000000e2')$$,
  '42501', null, 'leader: không giao cho sale nhóm khác');
select throws_ok($$select public.import_start('a.xlsx', 0, tests.src('facebook'))$$,
  'P0001', 'Mỗi lần import từ 1 đến 5000 dòng', 'số dòng phải từ 1');
select throws_ok($$select public.import_start('a.xlsx', 5001, tests.src('facebook'))$$,
  'P0001', 'Mỗi lần import từ 1 đến 5000 dòng', 'tối đa 5000 dòng');

-- Dò trùng khi xem trước
select set_eq(
  $$select kind || ':' || value from public.import_check_duplicates(array['+84 988 000 001', '0988000999'], array['COSAN@example.com', 'moi@example.com'])$$,
  array['phone:0988000001', 'email:cosan@example.com'],
  'leader: dò trùng trả về đúng SĐT/email đã có (đã chuẩn hóa)');

-- ---------------------------------------------------------------------------
-- Leader import, giao cho sale trong nhóm
-- ---------------------------------------------------------------------------
insert into tests.ctx values ('job1', public.import_start(' danh-sach.xlsx ', 7, tests.src('facebook'), '42000000-0000-4000-8000-0000000000e1'));
select ok((select v from tests.ctx where k = 'job1') is not null, 'leader: bắt đầu import giao cho sale trong nhóm');

select results_eq(
  $$select row_number, status, coalesce(error_code, '') from public.import_customers_batch(
      (select v from tests.ctx where k = 'job1'),
      jsonb_build_array(
        jsonb_build_object('row_number', 2, 'full_name', 'Khách Mới Một', 'phone', '0988 000 101', 'campaign', 'Tết 2027'),
        jsonb_build_object('row_number', 3, 'full_name', 'Khách Mới Hai', 'email', 'hai@example.com', 'source_id', tests.src('zalo')::text),
        jsonb_build_object('row_number', 4, 'full_name', 'Trùng Có Sẵn', 'phone', '84988000001'),
        jsonb_build_object('row_number', 5, 'full_name', 'Trùng Trong File', 'phone', '0988.000.101'),
        jsonb_build_object('row_number', 6, 'full_name', 'Sai SĐT', 'phone', '12345'),
        jsonb_build_object('row_number', 7, 'full_name', 'Không Liên Hệ'),
        jsonb_build_object('row_number', 8, 'full_name', 'Nguồn Lạ', 'phone', '0988 000 108', 'source_id', gen_random_uuid()::text)
      ))
     order by 1$$,
  $$values (2, 'inserted', ''), (3, 'inserted', ''), (4, 'duplicate', ''), (5, 'duplicate', ''),
           (6, 'error', 'invalid_phone'), (7, 'error', 'missing_contact'), (8, 'error', 'invalid_source')$$,
  'lô: thêm mới, bỏ qua trùng (khách cũ + trong file), báo lỗi theo dòng');

select throws_ok(
  $$select * from public.import_customers_batch((select v from tests.ctx where k = 'job1'),
      jsonb_build_array(jsonb_build_object('row_number', 9, 'full_name', 'Thừa', 'phone', '0988 000 109')))$$,
  'P0001', 'Số dòng gửi lên vượt quá số dòng đã khai báo', 'không gửi quá số dòng đã khai báo');

-- Người khác không ghi vào lượt import của leader
select tests.login('42000000-0000-4000-8000-0000000000a1');
select throws_ok(
  $$select * from public.import_customers_batch((select v from tests.ctx where k = 'job1'), '[]'::jsonb)$$,
  '42501', null, 'admin khác: không ghi vào lượt import của người khác');
select tests.login('42000000-0000-4000-8000-0000000000c2');
select is_empty($$select 1 from public.import_jobs where id = (select v from tests.ctx where k = 'job1')$$,
  'leader khác: không xem lượt import của người khác');

select tests.login('42000000-0000-4000-8000-0000000000c1');
select is((select (j).inserted_rows from (select public.import_finish((select v from tests.ctx where k = 'job1')) j) x), 2,
  'kết thúc: 2 dòng thêm mới');
select throws_ok(
  $$select * from public.import_customers_batch((select v from tests.ctx where k = 'job1'), '[]'::jsonb)$$,
  'P0001', 'Lượt import đã kết thúc', 'không ghi tiếp sau khi kết thúc');
select throws_ok($$select public.import_finish((select v from tests.ctx where k = 'job1'))$$,
  '42501', null, 'không kết thúc 2 lần');

select tests.logout();
select row_eq(
  $$select received_rows, inserted_rows, duplicate_rows, error_rows, status, file_name
      from public.import_jobs where id = (select v from tests.ctx where k = 'job1')$$,
  row(7, 2, 2, 3, 'done'::text, 'danh-sach.xlsx'::text),
  'nhật ký lượt import: đếm đúng, tên file đã cắt khoảng trắng');
select is((select count(*)::int from public.customers where phone_normalized = '0988000101'
             and owner_id = '42000000-0000-4000-8000-0000000000e1' and campaign = 'Tết 2027'
             and source_id = tests.src('facebook')), 1, 'khách mới giao cho sale đã chọn, nguồn mặc định');
select is((select source_id from public.customers where email_normalized = 'hai@example.com'), tests.src('zalo'),
  'nguồn riêng của dòng được dùng thay nguồn mặc định');
select is((select full_name from public.customers where phone_normalized = '0988000001'), 'Khách Có Sẵn',
  'không ghi đè khách đã có');
select is((select count(*)::int from public.import_job_rows where job_id = (select v from tests.ctx where k = 'job1')), 7,
  'lưu kết quả từng dòng');
select hasnt_column('public', 'import_job_rows', 'phone', 'kết quả từng dòng không lưu SĐT');
select hasnt_column('public', 'import_job_rows', 'full_name', 'kết quả từng dòng không lưu tên');
select is((select count(*)::int from public.audit_log where table_name = 'import_jobs'
             and record_id = (select v from tests.ctx where k = 'job1')), 2, 'audit log: bắt đầu + kết thúc');
select throws_ok($$update public.import_job_rows set status = 'inserted'$$, '42501', null,
  'kết quả từng dòng không sửa được');

-- Sale thấy khách được giao, không thấy lượt import
select tests.login('42000000-0000-4000-8000-0000000000e1');
select is((select count(*)::int from public.customers where phone_normalized = '0988000101'), 1, 'sale thấy khách vừa được giao');
select is_empty($$select 1 from public.import_jobs$$, 'sale không xem lượt import');
select throws_ok($$insert into public.import_jobs (file_name, total_rows, default_source_id, created_by)
                   values ('x', 1, tests.src('facebook'), '42000000-0000-4000-8000-0000000000e1')$$,
  '42501', null, 'không ghi thẳng vào import_jobs');

-- Admin import vào kho; director xem được nhật ký
select tests.login('42000000-0000-4000-8000-0000000000a1');
insert into tests.ctx values ('job2', public.import_start('kho.csv', 1, tests.src('website')));
select results_eq(
  $$select status from public.import_customers_batch((select v from tests.ctx where k = 'job2'),
      jsonb_build_array(jsonb_build_object('row_number', 2, 'full_name', 'Vào Kho', 'phone', '0988 000 201')))$$,
  $$values ('inserted'::text)$$, 'admin: import vào kho');
select tests.logout();
select ok((select owner_id is null from public.customers where phone_normalized = '0988000201'), 'khách vào kho (chưa giao)');
select tests.login('42000000-0000-4000-8000-0000000000d1');
select is((select count(*)::int from public.import_jobs where id in (select v from tests.ctx)), 2, 'director xem được nhật ký import');
select tests.login('42000000-0000-4000-8000-0000000000e2');
select is((select count(*)::int from public.customers where phone_normalized in ('0988000201', '0988000101')), 0,
  'sale khác không thấy khách vào kho hay của người khác');

select * from finish();
rollback;
