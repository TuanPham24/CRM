-- T5: Lead Facebook (Messenger + Lead Ads).
begin;
create extension if not exists pgtap with schema extensions;

select plan(30);

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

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

create function tests.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;

create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function tests.contact(p_psid text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.social_contacts where page_id = 'PAGE1' and external_id = p_psid
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

select tests.create_user('44000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('44000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('44000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('44000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('44000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('44000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');
insert into public.teams (id, name) values ('54000000-0000-4000-8000-00000000000a', 'Nhóm FB');
insert into public.team_members (team_id, user_id, is_leader) values
  ('54000000-0000-4000-8000-00000000000a', '44000000-0000-4000-8000-0000000000c1', true),
  ('54000000-0000-4000-8000-00000000000a', '44000000-0000-4000-8000-0000000000e1', false);

-- Khách đã có của sale s2 (dữ liệu giả).
insert into public.customers (full_name, phone, source_id, owner_id) values
  ('Khách Cũ', '0966 000 001', (select id from public.lead_sources where code = 'zalo'), '44000000-0000-4000-8000-0000000000e2');

-- ---------------------------------------------------------------------------
-- Chỉ service_role (Edge Function) gọi được hàm ingest
-- ---------------------------------------------------------------------------
select tests.login('44000000-0000-4000-8000-0000000000a1');
select throws_ok($$select * from public.ingest_facebook_message('PAGE1', 'P1', 'xin chào', now())$$, '42501', null,
  'admin: không gọi thẳng hàm webhook');
select throws_ok($$select public.ingest_facebook_lead('L1', 'PAGE1', 'F1', 'A', '0966000999', null, 'x')$$, '42501', null,
  'admin: không gọi thẳng hàm Lead Ads');
set local role anon;
select throws_ok($$select public.set_social_contact_name(gen_random_uuid(), 'x')$$, '42501', null, 'anon: không gọi được');

-- ---------------------------------------------------------------------------
-- Messenger
-- ---------------------------------------------------------------------------
select tests.as_service();
select row_eq($$select needs_name, customer_id from public.ingest_facebook_message('PAGE1', 'P1', '  Cho mình hỏi giá gói video  ', '2026-12-31 09:00+07')$$,
  row(true, null::uuid), 'tin nhắn đầu, chưa có SĐT: tạo lead, cần lấy tên');
select public.set_social_contact_name(tests.contact('P1'), 'Nguyễn Khách FB');
select row_eq($$select needs_name from public.ingest_facebook_message('PAGE1', 'P1', 'alo', '2026-12-31 09:05+07')$$,
  row(false), 'tin nhắn sau: đã có tên');
select tests.logout();
select row_eq($$select display_name, first_message_excerpt, message_count, status from public.social_contacts where id = tests.contact('P1')$$,
  row('Nguyễn Khách FB'::text, 'Cho mình hỏi giá gói video'::text, 2, 'new'::text),
  'chỉ giữ đoạn đầu tin nhắn đầu tiên, đếm số tin');

select tests.as_service();
select ok((select customer_id is not null from public.ingest_facebook_message('PAGE1', 'P1', 'sđt em 0966 000 111', now(), '0966 000 111')),
  'tin nhắn có SĐT: tạo khách');
select tests.logout();
select row_eq($$select c.full_name, c.owner_id, s.code, c.campaign, c.phone_normalized
                 from public.customers c join public.lead_sources s on s.id = c.source_id
                where c.id = (select customer_id from public.social_contacts where id = tests.contact('P1'))$$,
  row('Nguyễn Khách FB'::text, null::uuid, 'facebook'::text, 'Messenger'::text, '0966000111'::text),
  'khách mới vào kho, nguồn Facebook, tên lấy từ Facebook');
select is((select status from public.social_contacts where id = tests.contact('P1')), 'converted', 'lead chuyển trạng thái đã có khách');

-- Lead mới, chưa lấy được tên, có SĐT: tên tạm rồi cập nhật tên thật
select tests.as_service();
select public.ingest_facebook_message('PAGE1', 'P4', 'số 0966000444', now(), '0966000444');
select public.set_social_contact_name(tests.contact('P4'), 'Tên Thật');
select tests.logout();
select is((select c.full_name from public.customers c where c.phone_normalized = '0966000444'), 'Tên Thật',
  'khách tạo trước khi có tên: cập nhật tên thật');

-- SĐT trùng khách của sale khác: nối vào khách cũ, không đổi người phụ trách
select tests.as_service();
select public.ingest_facebook_message('PAGE1', 'P2', 'mình là khách cũ 0966000001', now(), '0966000001');
select tests.logout();
select is((select c.full_name from public.customers c join public.social_contacts s on s.customer_id = c.id where s.id = tests.contact('P2')),
  'Khách Cũ', 'SĐT trùng: nối vào khách đã có');
select is((select owner_id from public.customers where phone_normalized = '0966000001'),
  '44000000-0000-4000-8000-0000000000e2'::uuid, 'không đổi người phụ trách khách cũ');
select is((select count(*)::int from public.customers where phone_normalized = '0966000001'), 1, 'không tạo khách trùng');

select tests.as_service();
select ok((select customer_id is null from public.ingest_facebook_message('PAGE1', 'P5', 'số 12345', now(), '12345')),
  'SĐT sai định dạng: bỏ qua, không tạo khách');

-- ---------------------------------------------------------------------------
-- Lead Ads
-- ---------------------------------------------------------------------------
select is(public.ingest_facebook_lead('LG1', 'PAGE1', 'F1', 'Lead Ads Một', '+84 966 000 222', 'leadads1@example.com', 'Form Tết'),
  'inserted', 'Lead Ads: tạo khách');
select is(public.ingest_facebook_lead('LG1', 'PAGE1', 'F1', 'Lead Ads Một', '+84 966 000 222', 'leadads1@example.com', 'Form Tết'),
  'already_processed', 'Lead Ads gửi lại: không ghi trùng');
select is(public.ingest_facebook_lead('LG2', 'PAGE1', 'F1', 'Trùng', '0966000001', null, 'Form Tết'),
  'duplicate', 'Lead Ads trùng SĐT khách đã có');
select is(public.ingest_facebook_lead('LG3', 'PAGE1', 'F1', 'Không SĐT', null, null, 'Form Tết'),
  'invalid', 'Lead Ads thiếu SĐT/email: không tạo khách, vẫn ghi sự kiện');
select tests.logout();
select row_eq($$select c.owner_id, c.campaign, c.email_normalized from public.customers c where c.phone_normalized = '0966000222'$$,
  row(null::uuid, 'Form Tết'::text, 'leadads1@example.com'::text), 'khách từ Lead Ads vào kho, chiến dịch = tên form');

-- ---------------------------------------------------------------------------
-- Ai xem được
-- ---------------------------------------------------------------------------
select tests.as_service();
select public.ingest_facebook_message('PAGE1', 'P3', 'tư vấn giúp em', now());
select public.ingest_facebook_message('PAGE1', 'P6', 'spam', now());
select tests.login('44000000-0000-4000-8000-0000000000e1');
select is_empty($$select 1 from public.social_contacts$$, 'sale: không xem lead Facebook');
select tests.login('44000000-0000-4000-8000-0000000000f1');
select is_empty($$select 1 from public.social_contacts$$, 'marketing: không xem lead Facebook');
select tests.login('44000000-0000-4000-8000-0000000000d1');
select ok((select count(*) from public.social_contacts where page_id = 'PAGE1') >= 5, 'director: xem được');
select throws_ok($$select public.social_contact_ignore(tests.contact('P6'), 'spam')$$, '42501', null, 'director: không xử lý');
select tests.login('44000000-0000-4000-8000-0000000000e1');
select throws_ok($$select public.social_contact_convert(tests.contact('P3'), 'A', '0966000333', null)$$, '42501', null,
  'sale: không xử lý');

-- ---------------------------------------------------------------------------
-- Leader xử lý
-- ---------------------------------------------------------------------------
select tests.login('44000000-0000-4000-8000-0000000000c1');
select ok(public.social_contact_convert(tests.contact('P3'), 'Khách Hỏi Qua Chat', '0966 000 333', null,
  '44000000-0000-4000-8000-0000000000e1') is not null, 'leader: tạo khách từ lead và giao cho sale trong nhóm');
select tests.logout();
select is((select owner_id from public.customers where phone_normalized = '0966000333'),
  '44000000-0000-4000-8000-0000000000e1'::uuid, 'khách được giao đúng sale');
select ok(exists(select 1 from public.ownership_history h join public.customers c on c.id = h.customer_id
                  where c.phone_normalized = '0966000333'), 'ghi lịch sử chuyển owner');
select tests.login('44000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.social_contact_convert(tests.contact('P3'), 'A', '0966000334', null)$$, 'P0001',
  'Lead này đã được xử lý', 'không xử lý lại lead đã xong');
select lives_ok($$select public.social_contact_ignore(tests.contact('P6'), 'Tin rác')$$, 'leader: bỏ qua lead rác');
select tests.as_service();
select ok((select customer_id is null from public.ingest_facebook_message('PAGE1', 'P6', 'sđt 0966000666', now(), '0966000666')),
  'lead đã bỏ qua: tin nhắn sau có SĐT cũng không tự tạo khách');

select * from finish();
rollback;
