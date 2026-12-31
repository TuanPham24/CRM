-- T1: Form website / Google Form (lead_forms, website_lead_events, ingest_website_lead).
begin;
create extension if not exists pgtap with schema extensions;

select plan(31);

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

create function tests.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;
grant execute on function tests.as_service() to anon, authenticated;

select tests.create_user('63000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('63000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('63000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('63000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('63000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');
create temp table t_key (form text, key text, id uuid);
grant all on t_key to authenticated, service_role, anon;

-- Ai được tạo form
set local role anon;
select throws_ok($$select public.admin_create_lead_form('X', (select id from public.lead_sources where code = 'website'))$$,
  '42501', null, 'anon: không tạo form');
select tests.login('63000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.admin_create_lead_form('X', (select id from public.lead_sources where code = 'website'))$$,
  '42501', null, 'leader: không tạo form (chỉ admin)');
select tests.login('63000000-0000-4000-8000-0000000000e1');
select throws_ok($$select public.admin_create_lead_form('X', (select id from public.lead_sources where code = 'website'))$$,
  '42501', null, 'sale: không tạo form');

select tests.login('63000000-0000-4000-8000-0000000000a1');
select throws_like($$select public.admin_create_lead_form('  ', (select id from public.lead_sources where code = 'website'))$$,
  '%Tên form%', 'admin: tên form rỗng bị từ chối');
insert into t_key select 'ws', r->>'key', (r->>'id')::uuid
  from (select public.admin_create_lead_form('Đăng ký workshop', (select id from public.lead_sources where code = 'su_kien'), 'Workshop 01/2027', true, 'v1-2026') as r) x;
insert into t_key select 'nc', r->>'key', (r->>'id')::uuid
  from (select public.admin_create_lead_form('Form không cần đồng ý', (select id from public.lead_sources where code = 'website'), null, false) as r) x;
select matches((select key from t_key where form = 'ws'), '^lf_[0-9a-f]{64}$', 'admin: nhận mã khóa dạng lf_ + 64 hex');
select is((select key_hash from public.lead_forms where id = (select id from t_key where form = 'ws')),
  encode(sha256(convert_to((select key from t_key where form = 'ws'), 'UTF8')), 'hex'), 'DB chỉ lưu SHA-256 của mã khóa');
select isnt((select key_hash from public.lead_forms where id = (select id from t_key where form = 'ws')),
  (select key from t_key where form = 'ws'), 'mã khóa gốc không nằm trong DB');
select is((select count(*)::int from public.lead_forms), 2, 'admin: thấy danh sách form');

-- Ai thấy gì
select tests.login('63000000-0000-4000-8000-0000000000c1');
select is_empty('select 1 from public.lead_forms', 'leader: không thấy cấu hình form');
select tests.login('63000000-0000-4000-8000-0000000000d1');
select is_empty('select 1 from public.lead_forms', 'director: không thấy cấu hình form');
select tests.login('63000000-0000-4000-8000-0000000000e1');
select is_empty('select 1 from public.website_lead_events', 'sale: không thấy nhật ký nhận lead');
select tests.login('63000000-0000-4000-8000-0000000000f1');
select is_empty('select 1 from public.website_lead_events', 'marketing: không thấy nhật ký nhận lead');

-- Người dùng đăng nhập không gọi được hàm nhận lead
select tests.login('63000000-0000-4000-8000-0000000000a1');
select throws_ok($$select public.ingest_website_lead('x', 'A', '0912345678', null)$$,
  '42501', null, 'admin (JWT người dùng): không gọi trực tiếp hàm nhận lead');
set local role anon;
select throws_ok($$select public.ingest_website_lead('x', 'A', '0912345678', null)$$,
  '42501', null, 'anon: không gọi hàm nhận lead');

-- Edge Function (service_role)
select tests.as_service();
select is(public.ingest_website_lead(repeat('0', 64), 'A', '0912345678', null, null, null, true), '{"status": "unknown_form"}'::jsonb,
  'mã khóa sai: unknown_form, không ghi gì');
select is(public.ingest_website_lead(public.lead_form_key_hash((select key from t_key where form = 'ws')),
  'Khách Form Một', '0933 100 001', 'form1@example.com', 'Muốn học AI', null, true, true),
  '{"status": "inserted"}'::jsonb, 'câu trả lời hợp lệ: tạo khách');
select is(public.ingest_website_lead(public.lead_form_key_hash((select key from t_key where form = 'ws')),
  'Khách Form Hai', '0933 100 002', null, null, null, false), '{"status": "invalid", "error": "consent_required"}'::jsonb,
  'form bắt buộc đồng ý: không tick thì từ chối');
select is(public.ingest_website_lead(public.lead_form_key_hash((select key from t_key where form = 'nc')),
  'Khách Form Ba', '0933 100 003', null, null, 'utm-ba', false), '{"status": "inserted"}'::jsonb,
  'form không bắt buộc đồng ý: vẫn nhận');
select is(public.ingest_website_lead(public.lead_form_key_hash((select key from t_key where form = 'ws')),
  'Trùng', '+84 933.100.001', null, null, null, true), '{"status": "duplicate"}'::jsonb,
  'trùng SĐT (khác cách viết): duplicate');
select is(public.ingest_website_lead(public.lead_form_key_hash((select key from t_key where form = 'ws')),
  'Sai', '12345', null, null, null, true), '{"status": "invalid", "error": "invalid_phone"}'::jsonb, 'SĐT sai');
select is(public.ingest_website_lead(public.lead_form_key_hash((select key from t_key where form = 'ws')),
  'Không liên hệ', '', '', null, null, true), '{"status": "invalid", "error": "missing_contact"}'::jsonb, 'thiếu SĐT và email');
select is(public.ingest_website_lead(public.lead_form_key_hash((select key from t_key where form = 'nc')),
  '', null, 'khongten@example.com', null, null, false), '{"status": "inserted"}'::jsonb, 'không có tên: vẫn nhận, đặt tên tạm');

reset role;
select results_eq(
  $$select owner_id, (select code from public.lead_sources s where s.id = c.source_id), campaign, consent_text_version, marketing_consent, legal_basis::text
      from public.customers c where phone_normalized = '0933100001'$$,
  $$values (null::uuid, 'su_kien'::text, 'Workshop 01/2027'::text, 'v1-2026'::text, true, 'consent'::text)$$,
  'khách mới: vào kho, nguồn & chiến dịch theo form, lưu phiên bản điều khoản, đồng ý quảng cáo');
select is((select campaign from public.customers where phone_normalized = '0933100003'), 'utm-ba', 'chiến dịch gửi kèm câu trả lời được ưu tiên');
select is((select full_name from public.customers where email_normalized = 'khongten@example.com'), 'Khách từ Form không cần đồng ý',
  'tên tạm theo tên form');
select is((select full_name from public.customers where phone_normalized = '0933100001'), 'Khách Form Một',
  'gửi trùng không ghi đè khách cũ');
select is((select received_count from public.lead_forms where id = (select id from t_key where form = 'ws')), 5,
  'đếm số câu trả lời đã nhận của form');
select is((select count(*)::int from public.website_lead_events where status = 'invalid'), 3, 'nhật ký ghi cả câu trả lời bị từ chối');
select throws_ok($$update public.website_lead_events set status = 'inserted'$$, '42501', null, 'nhật ký nhận lead không sửa được');

-- Đổi mã khóa: mã cũ hết hiệu lực
select tests.login('63000000-0000-4000-8000-0000000000a1');
select lives_ok($$select public.admin_rotate_lead_form_key((select id from t_key where form = 'ws'))$$, 'admin: đổi mã khóa');
select tests.as_service();
select is(public.ingest_website_lead(public.lead_form_key_hash((select key from t_key where form = 'ws')),
  'Sau đổi mã', '0933 100 009', null, null, null, true), '{"status": "unknown_form"}'::jsonb, 'mã khóa cũ không dùng được nữa');

select * from finish();
rollback;
