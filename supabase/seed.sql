-- DỮ LIỆU GIẢ — CHỈ DÙNG Ở SUPABASE LOCAL. Không chạy trên staging/production.
-- Tài khoản test cho từng vai trò. Mật khẩu chung ghi trong docs/local-dev.md.

-- 1. Tài khoản đăng nhập (trigger on_auth_user_created tự tạo profiles)
with seed_users (id, email, full_name) as (
  values
    ('10000000-0000-4000-8000-000000000001'::uuid, 'admin@crm.local', 'Quản trị viên'),
    ('10000000-0000-4000-8000-000000000002'::uuid, 'director@crm.local', 'Ban giám đốc'),
    ('10000000-0000-4000-8000-000000000003'::uuid, 'leader@crm.local', 'Trưởng nhóm Sale'),
    ('10000000-0000-4000-8000-000000000004'::uuid, 'sale1@crm.local', 'Nhân viên Sale 1'),
    ('10000000-0000-4000-8000-000000000005'::uuid, 'sale2@crm.local', 'Nhân viên Sale 2'),
    ('10000000-0000-4000-8000-000000000006'::uuid, 'marketing@crm.local', 'Nhân viên Marketing'),
    ('10000000-0000-4000-8000-000000000007'::uuid, 'sale3@crm.local', 'Sale đã nghỉ (bị khóa)')
)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
  extensions.crypt('CrmLocal2026', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', full_name), now(), now(),
  '', '', '', ''
from seed_users;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select
  gen_random_uuid(), u.id, u.id::text,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u
where u.email like '%@crm.local';

-- 2. Vai trò
insert into public.user_roles (user_id, role) values
  ('10000000-0000-4000-8000-000000000001', 'admin'),
  ('10000000-0000-4000-8000-000000000002', 'director'),
  ('10000000-0000-4000-8000-000000000003', 'sale_leader'),
  ('10000000-0000-4000-8000-000000000004', 'sale'),
  ('10000000-0000-4000-8000-000000000005', 'sale'),
  ('10000000-0000-4000-8000-000000000006', 'marketing'),
  ('10000000-0000-4000-8000-000000000007', 'sale');

-- 3. Nhóm "Sale chung" (tạo trong migration): leader + toàn bộ sale
insert into public.team_members (team_id, user_id, is_leader)
select t.id, m.user_id, m.is_leader
from public.teams t
cross join (values
  ('10000000-0000-4000-8000-000000000003'::uuid, true),
  ('10000000-0000-4000-8000-000000000004'::uuid, false),
  ('10000000-0000-4000-8000-000000000005'::uuid, false),
  ('10000000-0000-4000-8000-000000000007'::uuid, false)
) as m (user_id, is_leader)
where t.name = 'Sale chung';

-- 4. sale3 đã nghỉ việc: tài khoản bị khóa
update public.profiles
set is_active = false, deactivated_at = now()
where id = '10000000-0000-4000-8000-000000000007';

-- 5. Khách hàng giả (T3). SĐT dải 0900 000 1xx và email @example.com đều là dữ liệu giả.
--    sale1: 10 khách, sale2: 10, sale3 (đã nghỉ): 4, kho chưa giao: 6.
insert into public.customers (
  full_name, phone, email, company_name, province, source_id, consult_status, potential_level, owner_id
)
select
  (array['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi'])[1 + (i % 8)] || ' '
    || (array['Văn', 'Thị', 'Minh', 'Thu', 'Đức', 'Ngọc'])[1 + (i % 6)] || ' '
    || (array['An', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Khánh', 'Linh', 'Nam', 'Phương'])[1 + (i % 10)],
  '0900 000 ' || (100 + i)::text,
  'khach' || i || '@example.com',
  'Công ty Demo ' || i,
  (array['Hà Nội', 'TP. Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ'])[1 + (i % 5)],
  (select id from public.lead_sources order by sort_order offset (i % 9) limit 1),
  (enum_range(null::public.consult_status))[1 + (i % 7)],
  (enum_range(null::public.potential_level))[1 + (i % 3)],
  case
    when i <= 10 then '10000000-0000-4000-8000-000000000004'::uuid
    when i <= 20 then '10000000-0000-4000-8000-000000000005'::uuid
    when i <= 24 then '10000000-0000-4000-8000-000000000007'::uuid
    else null
  end
from generate_series(1, 30) as i;

-- 6. Hoạt động chăm sóc giả (T5): 1 ghi chú cho mỗi khách đã có người phụ trách và đã được liên hệ.
insert into public.activities (customer_id, activity_type, content, created_by)
select
  c.id,
  (array['cuoc_goi', 'ghi_chu', 'tin_nhan', 'gap_mat']::public.activity_type[])[1 + (row_number() over (order by c.phone_normalized) % 4)::int],
  (array[
    'Đã gọi, khách hẹn gọi lại cuối tuần',
    'Khách quan tâm gói cơ bản, cần báo giá',
    'Đã gửi báo giá qua Zalo',
    'Gặp trực tiếp, khách cần thêm thời gian cân nhắc'
  ])[1 + (row_number() over (order by c.phone_normalized) % 4)::int],
  c.owner_id
from public.customers c
where c.owner_id is not null
  and c.consult_status <> 'moi'
  and c.email like '%@example.com';

-- 7. Ngày nghỉ lễ mẫu cho local (T6). Trên môi trường thật, admin nhập lịch nghỉ chính thức hằng năm.
insert into public.holidays (holiday_date, name) values
  ('2027-01-01', 'Tết Dương lịch')
on conflict (holiday_date) do nothing;

-- 8. Dựng mốc thời gian để thấy cảnh báo lead ở local (T6):
--    2 khách trạng thái "Mới" (sale1, sale2) nhận từ 10 ngày trước, chưa liên hệ;
--    2 khách của sale2 đã tư vấn nhưng mốc ghi chú gần nhất bị lùi về 15 ngày trước (mốc dựng giả).
update public.customers set assigned_at = now() - interval '10 days'
where phone_normalized in ('0900000107', '0900000114') and consult_status = 'moi';
update public.customers set assigned_at = now() - interval '30 days', consult_status = 'dang_tu_van',
  last_activity_at = now() - interval '15 days'
where phone_normalized in ('0900000111', '0900000112');

-- 9. Deal giả (T7): 1 deal cho mỗi khách đang có người phụ trách (trừ sale3 đã nghỉ).
--    Giá niêm yết 10–50 triệu, một số có chiết khấu.
insert into public.deals (customer_id, title, service_id, stage, list_amount, discount_amount, vat_rate_percent, created_by)
select
  c.id,
  'Báo giá ' || s.name,
  s.id,
  (array['moi', 'dang_tu_van', 'da_bao_gia', 'dam_phan']::public.deal_stage[])[1 + (n % 4)],
  (1 + n % 5) * 10000000,
  case when n % 3 = 0 then 2000000 else 0 end,
  case when n % 4 = 0 then 8 else 10 end,
  c.owner_id
from (
  select c.*, row_number() over (order by c.phone_normalized)::int as n
  from public.customers c
  where c.owner_id in ('10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000005')
    and c.email like '%@example.com'
) c
join public.deal_services s on s.code = (array['video_ai', 'tvc_ai', 'combo', 'clone_kol'])[1 + (c.n % 4)];

-- Đánh dấu 6 deal đã thắng (leader duyệt), ngày ký rải trong tháng 11–12/2026.
update public.deals d
set stage = 'thang',
    contract_signed_date = x.signed,
    submitted_at = x.signed::timestamptz, submitted_by = d.owner_id,
    approved_at = x.signed::timestamptz + interval '1 day',
    approved_by = '10000000-0000-4000-8000-000000000003',
    credited_to = d.owner_id, credited_at = x.signed::timestamptz + interval '1 day'
from (
  select id, date '2026-11-05' + (row_number() over (order by id))::int * 7 as signed
  from public.deals
  order by id
  limit 6
) x
where d.id = x.id;

update public.customers c set consult_status = 'chot'
where exists (select 1 from public.deals d where d.customer_id = c.id and d.stage = 'thang');

-- Lead Facebook giả (người nhắn tin vào fanpage, chưa để lại SĐT). Chỉ dùng ở local.
insert into public.social_contacts (page_id, external_id, display_name, first_message_excerpt, first_message_at, last_message_at, message_count)
values
  ('100000000000001', 'psid-gia-001', 'Trần Thị Messenger', 'Cho em hỏi giá gói TVC AI 30 giây ạ', now() - interval '3 hours', now() - interval '2 hours', 3),
  ('100000000000001', 'psid-gia-002', 'Lê Văn Inbox', 'Shop ơi tư vấn giúp mình', now() - interval '1 day', now() - interval '1 day', 1),
  ('100000000000001', 'psid-gia-003', null, 'Bên mình có làm video AI cho spa không?', now() - interval '20 minutes', now() - interval '20 minutes', 1)
on conflict (channel, page_id, external_id) do nothing;
