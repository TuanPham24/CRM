-- T7: Deals — tính tiền (chiết khấu, VAT, làm tròn), phân quyền, báo thắng/duyệt/từ chối/thua,
-- ghi doanh số, chuyển khách, khóa kỳ, sửa sau khi thắng, xóa mềm, nhật ký.
-- Dữ liệu test tự tạo trong transaction (rollback cuối file), không phụ thuộc seed.sql.
begin;
create extension if not exists pgtap with schema extensions;

select plan(79);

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

-- Đọc deal bằng quyền postgres (dùng sau reset role).
create function tests.deal(p_id uuid) returns public.deals language sql stable as $$
  select * from public.deals where id = p_id
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Dữ liệu test
--   Nhóm A: leader l1, sale s1, s2. Nhóm B: leader l2, sale s4.
--   Khách: k1 (s1), k2 (s2), k4 (s4), kl (l1), k0 (kho)
--   Deal: d1 (k1), d3 (k1), d2 (k2), d4 (k4), dl (kl), dz (k1, giá trị 0)
-- ---------------------------------------------------------------------------
select tests.create_user('64000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('64000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('64000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('64000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('64000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('64000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('64000000-0000-4000-8000-0000000000e4', 's4@test.local', 'sale');
select tests.create_user('64000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');

insert into public.teams (id, name) values
  ('74000000-0000-4000-8000-00000000000a', 'Nhóm DL A'),
  ('74000000-0000-4000-8000-00000000000b', 'Nhóm DL B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('74000000-0000-4000-8000-00000000000a', '64000000-0000-4000-8000-0000000000c1', true),
  ('74000000-0000-4000-8000-00000000000a', '64000000-0000-4000-8000-0000000000e1', false),
  ('74000000-0000-4000-8000-00000000000a', '64000000-0000-4000-8000-0000000000e2', false),
  ('74000000-0000-4000-8000-00000000000b', '64000000-0000-4000-8000-0000000000c2', true),
  ('74000000-0000-4000-8000-00000000000b', '64000000-0000-4000-8000-0000000000e4', false);

insert into public.customers (id, full_name, phone, source_id, owner_id) values
  ('84000000-0000-4000-8000-000000000001', 'K1', '0955 000 001', tests.src('facebook'), '64000000-0000-4000-8000-0000000000e1'),
  ('84000000-0000-4000-8000-000000000002', 'K2', '0955 000 002', tests.src('facebook'), '64000000-0000-4000-8000-0000000000e2'),
  ('84000000-0000-4000-8000-000000000004', 'K4', '0955 000 004', tests.src('facebook'), '64000000-0000-4000-8000-0000000000e4'),
  ('84000000-0000-4000-8000-0000000000c1', 'KL', '0955 000 011', tests.src('facebook'), '64000000-0000-4000-8000-0000000000c1'),
  ('84000000-0000-4000-8000-000000000000', 'K0', '0955 000 000', tests.src('website'), null);

insert into public.deals (id, customer_id, title, list_amount, discount_amount, vat_rate_percent) values
  ('94000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001', 'Gói TVC AI', 50000000, 5000000, 10),
  ('94000000-0000-4000-8000-000000000003', '84000000-0000-4000-8000-000000000001', 'Gói Video AI', 33333, 0, 8),
  ('94000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000002', 'Combo', 20000000, 0, 10),
  ('94000000-0000-4000-8000-000000000004', '84000000-0000-4000-8000-000000000004', 'Clone KOL', 15000000, 0, 10),
  ('94000000-0000-4000-8000-0000000000c1', '84000000-0000-4000-8000-0000000000c1', 'Deal của leader', 10000000, 0, 10),
  ('94000000-0000-4000-8000-0000000000aa', '84000000-0000-4000-8000-000000000001', 'Chưa có giá', 0, 0, 10);

create view tests.my_deals with (security_invoker = true) as
  select id from public.deals where id::text like '94000000-%';
grant select on tests.my_deals to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tính tiền
-- ---------------------------------------------------------------------------
select is(row((tests.deal('94000000-0000-4000-8000-000000000001')).amount,
              (tests.deal('94000000-0000-4000-8000-000000000001')).vat_amount,
              (tests.deal('94000000-0000-4000-8000-000000000001')).total_amount)::text,
  row(45000000::bigint, 4500000::bigint, 49500000::bigint)::text,
  '50.000.000 - CK 5.000.000 = doanh số 45.000.000; VAT 10% = 4.500.000; tổng 49.500.000');
select is(row((tests.deal('94000000-0000-4000-8000-000000000003')).vat_amount,
              (tests.deal('94000000-0000-4000-8000-000000000003')).total_amount)::text,
  row(2667::bigint, 36000::bigint)::text,
  'VAT 8% của 33.333 = 2.666,64 -> làm tròn 2.667; tổng 36.000');
select is((select ((10::bigint * 5 + 50) / 100)), 1::bigint, 'nửa đồng làm tròn lên (10 x 5% = 0,5 -> 1)');
update public.deals set list_amount = 10, vat_rate_percent = 5 where id = '94000000-0000-4000-8000-0000000000aa';
select is((tests.deal('94000000-0000-4000-8000-0000000000aa')).vat_amount, 1::bigint, 'cột vat_amount: 0,5 đồng -> 1');
update public.deals set list_amount = 0, vat_rate_percent = 10 where id = '94000000-0000-4000-8000-0000000000aa';
select throws_ok($$update public.deals set discount_amount = 60000000 where id = '94000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'chiết khấu lớn hơn giá niêm yết bị chặn');
select throws_ok($$update public.deals set vat_rate_percent = 7 where id = '94000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'thuế suất VAT ngoài 0/5/8/10 bị chặn');
select is((tests.deal('94000000-0000-4000-8000-000000000001')).owner_id, '64000000-0000-4000-8000-0000000000e1'::uuid,
  'deal tạo mới: người phụ trách lấy theo khách');

-- ---------------------------------------------------------------------------
-- admin khóa tháng 11/2026
-- ---------------------------------------------------------------------------
select tests.login('64000000-0000-4000-8000-0000000000a1');
select lives_ok($$select public.lock_period('2026-11-15', 'Đã chốt lương tháng 11')$$, 'admin: khóa tháng 11/2026');
select throws_ok($$select public.lock_period('2026-11-01', 'lại')$$, 'P0001', 'Tháng này đã khóa', 'admin: khóa lại tháng đã khóa bị chặn');
select throws_ok($$select public.lock_period((public.month_start(public.vn_today()) + interval '1 month')::date, 'x')$$,
  'P0001', 'Không khóa tháng chưa tới', 'admin: không khóa tháng chưa tới');

-- ---------------------------------------------------------------------------
-- Chưa đăng nhập / marketing / director
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok('select 1 from public.deals', '42501', null, 'anon: không đọc được deals');
select throws_ok($$select public.submit_deal_won('94000000-0000-4000-8000-000000000001', '2026-12-20')$$,
  '42501', null, 'anon: không gọi được báo thắng');

select tests.login('64000000-0000-4000-8000-0000000000f1');
select is_empty('select 1 from tests.my_deals', 'marketing: không thấy deal nào');
select throws_ok($$insert into public.deals (customer_id, title) values ('84000000-0000-4000-8000-000000000001', 'x')$$,
  '42501', null, 'marketing: không tạo được deal');

select tests.login('64000000-0000-4000-8000-0000000000d1');
select is((select count(*)::int from tests.my_deals), 6, 'director: thấy mọi deal');
select throws_ok($$insert into public.deals (customer_id, title) values ('84000000-0000-4000-8000-000000000001', 'x')$$,
  '42501', null, 'director: không tạo được deal');
update public.deals set title = 'Director sửa' where id = '94000000-0000-4000-8000-000000000001';
select throws_ok($$select public.lock_period('2026-10-01', 'x')$$, '42501', null, 'director: không khóa được tháng');

-- ---------------------------------------------------------------------------
-- sale1: tạo / sửa / báo thắng
-- ---------------------------------------------------------------------------
select tests.login('64000000-0000-4000-8000-0000000000e1');
select results_eq('select id from tests.my_deals order by id',
  $$values ('94000000-0000-4000-8000-000000000001'::uuid), ('94000000-0000-4000-8000-000000000003'::uuid),
           ('94000000-0000-4000-8000-0000000000aa'::uuid)$$,
  'sale1: chỉ thấy deal của khách mình');
select lives_ok($$insert into public.deals (customer_id, title, list_amount) values ('84000000-0000-4000-8000-000000000001', 'Deal sale1 tạo', 1000000)$$,
  'sale1: tạo deal cho khách của mình');
select throws_ok($$insert into public.deals (customer_id, title) values ('84000000-0000-4000-8000-000000000002', 'x')$$,
  '42501', null, 'sale1: không tạo deal cho khách của sale2');
select throws_ok($$insert into public.deals (customer_id, title) values ('84000000-0000-4000-8000-000000000000', 'x')$$,
  '42501', null, 'sale1: không tạo deal cho lead trong kho');
select throws_ok($$insert into public.deals (customer_id, title, stage) values ('84000000-0000-4000-8000-000000000001', 'x', 'thang')$$,
  '23514', null, 'sale1: không tạo deal ở giai đoạn Thắng');
select lives_ok($$update public.deals set stage = 'dam_phan' where id = '94000000-0000-4000-8000-000000000001'$$,
  'sale1: chuyển deal sang Đàm phán');
select throws_ok($$update public.deals set stage = 'thang' where id = '94000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'sale1: không tự chuyển thẳng sang Thắng');
select throws_ok($$update public.deals set credited_to = '64000000-0000-4000-8000-0000000000e1' where id = '94000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'sale1: không tự đặt người được ghi doanh số');
update public.deals set list_amount = 1 where id = '94000000-0000-4000-8000-000000000002';
select throws_ok($$select public.submit_deal_won('94000000-0000-4000-8000-000000000001', public.vn_today() + 1)$$,
  'P0001', 'Ngày ký hợp đồng không được ở tương lai', 'sale1: ngày ký ở tương lai bị chặn');
-- Ngày ký vào tháng đã khóa: từ 30/12/2026 không chặn nữa (cách B), xem 10_revenue_month.test.sql.
select is(public.revenue_month_for('2026-11-28'), '2026-12-01'::date,
  'tháng 11 đã khóa: deal ký 28/11 sẽ ghi doanh số tháng 12 (cách B)');
select throws_ok($$select public.submit_deal_won('94000000-0000-4000-8000-0000000000aa', '2026-12-20')$$,
  'P0001', 'Cần nhập giá trị deal trước khi báo thắng', 'sale1: deal giá trị 0 không báo thắng được');
select throws_ok($$select public.submit_deal_won('94000000-0000-4000-8000-000000000002', '2026-12-20')$$,
  'P0001', 'Không tìm thấy deal', 'sale1: không báo thắng deal của sale2');
select lives_ok($$select public.submit_deal_won('94000000-0000-4000-8000-000000000001', '2026-12-20')$$,
  'sale1: báo thắng d1, ngày ký 20/12/2026');
select throws_ok($$update public.deals set list_amount = 99000000 where id = '94000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'sale1: không sửa giá trị deal đang chờ duyệt');
select throws_ok($$select public.approve_deal('94000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'sale1: không tự duyệt');

-- ---------------------------------------------------------------------------
-- Duyệt
-- ---------------------------------------------------------------------------
select tests.login('64000000-0000-4000-8000-0000000000c2');
select throws_ok($$select public.approve_deal('94000000-0000-4000-8000-000000000001')$$,
  'P0001', 'Không tìm thấy deal', 'leader2: không duyệt deal của nhóm A');
select tests.login('64000000-0000-4000-8000-0000000000c1');
select lives_ok($$select public.approve_deal('94000000-0000-4000-8000-000000000001', '2026-12-18')$$,
  'leader1: duyệt d1, xác nhận lại ngày ký 18/12/2026');

reset role;
select is((tests.deal('94000000-0000-4000-8000-000000000001')).stage, 'thang'::public.deal_stage, 'd1: Thắng');
select is((tests.deal('94000000-0000-4000-8000-000000000001')).credited_to, '64000000-0000-4000-8000-0000000000e1'::uuid,
  'd1: doanh số ghi cho sale1');
select is((tests.deal('94000000-0000-4000-8000-000000000001')).contract_signed_date, '2026-12-18'::date,
  'd1: ngày ký theo leader xác nhận (kỳ ghi số tháng 12/2026)');
select is((tests.deal('94000000-0000-4000-8000-000000000001')).approved_by, '64000000-0000-4000-8000-0000000000c1'::uuid,
  'd1: ghi người duyệt');
select is((select title from public.deals where id = '94000000-0000-4000-8000-000000000001'), 'Gói TVC AI',
  'd1: director không sửa được tiêu đề');
select is((select consult_status from public.customers where id = '84000000-0000-4000-8000-000000000001'),
  'chot'::public.consult_status, 'duyệt thắng: khách tự chuyển "Chốt"');
select is((select list_amount from public.deals where id = '94000000-0000-4000-8000-000000000002'), 20000000::bigint,
  'd2: sale1 không sửa được deal của sale2');

-- Leader báo thắng deal của chính mình: phải admin duyệt.
select tests.login('64000000-0000-4000-8000-0000000000c1');
select lives_ok($$select public.submit_deal_won('94000000-0000-4000-8000-0000000000c1', '2026-12-21')$$,
  'leader1: báo thắng deal của mình');
select throws_ok($$select public.approve_deal('94000000-0000-4000-8000-0000000000c1')$$,
  '42501', null, 'leader1: không tự duyệt deal của mình');
select tests.login('64000000-0000-4000-8000-0000000000a1');
select lives_ok($$select public.approve_deal('94000000-0000-4000-8000-0000000000c1')$$, 'admin: duyệt deal của leader1');

-- Từ chối & thua
select tests.login('64000000-0000-4000-8000-0000000000e2');
select lives_ok($$select public.submit_deal_won('94000000-0000-4000-8000-000000000002', '2026-12-22')$$, 'sale2: báo thắng d2');
select tests.login('64000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.reject_deal('94000000-0000-4000-8000-000000000002', ' ')$$,
  'P0001', 'Cần ghi lý do', 'leader1: từ chối thiếu lý do bị chặn');
select lives_ok($$select public.reject_deal('94000000-0000-4000-8000-000000000002', 'Chưa có hợp đồng ký')$$,
  'leader1: từ chối d2 kèm lý do');
select is((select stage::text || '|' || coalesce(contract_signed_date::text, 'null') from public.deals
           where id = '94000000-0000-4000-8000-000000000002'), 'dam_phan|null', 'd2: về Đàm phán, xóa ngày ký');
select tests.login('64000000-0000-4000-8000-0000000000e2');
select throws_ok($$select public.mark_deal_lost('94000000-0000-4000-8000-000000000002', 'khac')$$,
  'P0001', 'Lý do "Khác" cần ghi chú', 'sale2: thua lý do Khác không ghi chú bị chặn');
select lives_ok($$select public.mark_deal_lost('94000000-0000-4000-8000-000000000002', 'gia_cao', 'Khách chê đắt')$$,
  'sale2: báo thua d2 (giá cao)');
select throws_ok($$update public.deals set stage = 'dam_phan' where id = '94000000-0000-4000-8000-000000000002'$$,
  '42501', null, 'sale2: không tự mở lại deal đã thua');

reset role;
select results_eq(
  $$select coalesce(from_stage::text, '-') || '>' || to_stage::text, coalesce(reason, '')
    from public.deal_stage_history where deal_id = '94000000-0000-4000-8000-000000000002' order by created_at, to_stage$$,
  $$values ('->moi', ''), ('moi>cho_duyet', 'Báo thắng'), ('cho_duyet>dam_phan', 'Chưa có hợp đồng ký'), ('dam_phan>thua', 'Báo thua: gia_cao')$$,
  'd2: lịch sử giai đoạn đủ bước kèm lý do');
select throws_ok($$update public.deal_stage_history set reason = 'x'$$, '42501', null, 'lịch sử giai đoạn: không sửa được');

-- ---------------------------------------------------------------------------
-- Chuyển khách: deal mở chuyển theo, deal đã thắng giữ người được ghi số
-- ---------------------------------------------------------------------------
select tests.login('64000000-0000-4000-8000-0000000000a1');
select public.transfer_customer('84000000-0000-4000-8000-000000000001', '64000000-0000-4000-8000-0000000000e2', 'Sale1 nghỉ phép dài');
reset role;
select is((tests.deal('94000000-0000-4000-8000-000000000003')).owner_id, '64000000-0000-4000-8000-0000000000e2'::uuid,
  'chuyển khách: deal đang mở chuyển sang sale2');
select is(row((tests.deal('94000000-0000-4000-8000-000000000001')).owner_id,
              (tests.deal('94000000-0000-4000-8000-000000000001')).credited_to)::text,
  row('64000000-0000-4000-8000-0000000000e1'::uuid, '64000000-0000-4000-8000-0000000000e1'::uuid)::text,
  'chuyển khách: deal đã thắng vẫn ghi cho sale1');
select tests.login('64000000-0000-4000-8000-0000000000e1');
select results_eq('select id from tests.my_deals order by id',
  $$values ('94000000-0000-4000-8000-000000000001'::uuid)$$,
  'sale1 sau khi chuyển khách: chỉ còn thấy deal mình được ghi doanh số');
select tests.login('64000000-0000-4000-8000-0000000000e2');
select ok((select count(*) from tests.my_deals where id in ('94000000-0000-4000-8000-000000000001', '94000000-0000-4000-8000-000000000003')) = 2,
  'sale2: thấy deal cũ (đã thắng) và deal đang mở của khách mới nhận');
select lives_ok($$update public.deals set list_amount = 1 where id = '94000000-0000-4000-8000-000000000001'$$,
  'sale2: lệnh sửa deal đã thắng của sale1 chạy nhưng không đổi dòng nào (RLS)');
reset role;
select is((tests.deal('94000000-0000-4000-8000-000000000001')).list_amount, 50000000::bigint,
  'd1: giá trị không bị sale2 sửa');

-- ---------------------------------------------------------------------------
-- Sửa sau khi thắng, khóa kỳ
-- ---------------------------------------------------------------------------
select tests.login('64000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.admin_adjust_won_deal('94000000-0000-4000-8000-000000000001', 60000000, 0, 8::smallint, '2026-12-18', 'x')$$,
  '42501', null, 'leader1: không sửa được deal đã thắng');
select tests.login('64000000-0000-4000-8000-0000000000a1');
select throws_ok($$select public.admin_adjust_won_deal('94000000-0000-4000-8000-000000000001', 60000000, 0, 8::smallint, '2026-12-18', '')$$,
  'P0001', 'Cần ghi lý do', 'admin: sửa deal thắng thiếu lý do bị chặn');
-- Cách B (30/12/2026): dời ngày ký vào tháng đã khóa thì doanh số vẫn ghi tháng còn mở đầu tiên.
select lives_ok($$select public.admin_adjust_won_deal('94000000-0000-4000-8000-000000000001', 50000000, 5000000, 10::smallint, '2026-11-30', 'Ghi lùi ngày ký')$$,
  'admin: dời ngày ký về 30/11 (tháng đã khóa)');
select is((select revenue_month from public.deals where id = '94000000-0000-4000-8000-000000000001'), '2026-12-01'::date,
  'ngày ký 30/11 thuộc tháng đã khóa: doanh số vẫn ghi tháng 12');
select lives_ok($$select public.admin_adjust_won_deal('94000000-0000-4000-8000-000000000001', 60000000, 0, 8::smallint, '2026-12-18', 'Phụ lục hợp đồng tăng giá trị')$$,
  'admin: sửa giá trị deal đã thắng kèm lý do');
reset role;
select is(row((tests.deal('94000000-0000-4000-8000-000000000001')).amount,
              (tests.deal('94000000-0000-4000-8000-000000000001')).vat_amount,
              (tests.deal('94000000-0000-4000-8000-000000000001')).credited_to)::text,
  row(60000000::bigint, 4800000::bigint, '64000000-0000-4000-8000-0000000000e1'::uuid)::text,
  'sau khi admin sửa: doanh số 60.000.000, VAT 8% = 4.800.000, vẫn ghi cho sale1');
select is((select count(*)::int from public.audit_log where record_id = '94000000-0000-4000-8000-000000000001'
           and reason = 'Phụ lục hợp đồng tăng giá trị' and changes ? 'list_amount'), 1,
  'audit_log: ghi lần sửa giá trị kèm lý do');

select tests.login('64000000-0000-4000-8000-0000000000a1');
select lives_ok($$select public.lock_period('2026-12-01', 'Chốt lương tháng 12')$$, 'admin: khóa tháng 12/2026');
select throws_ok($$select public.admin_adjust_won_deal('94000000-0000-4000-8000-000000000001', 70000000, 0, 8::smallint, '2026-12-18', 'Sửa tiếp')$$,
  '42501', null, 'tháng 12 đã khóa: admin cũng không sửa được deal thuộc tháng đó');
select throws_ok($$select public.soft_delete_deal('94000000-0000-4000-8000-000000000001', 'Xóa thử')$$,
  '42501', null, 'tháng 12 đã khóa: không xóa được deal thắng thuộc tháng đó');
select tests.login('64000000-0000-4000-8000-0000000000e1');
select throws_ok($$select public.unlock_period('2026-12-01', 'x')$$, '42501', null, 'sale: không mở khóa được tháng');
select tests.login('64000000-0000-4000-8000-0000000000a1');
select throws_ok($$select public.unlock_period('2026-12-01', '')$$, 'P0001', 'Cần ghi lý do (tối đa 500 ký tự)',
  'admin: mở khóa thiếu lý do bị chặn');
select lives_ok($$select public.unlock_period('2026-12-01', 'Điều chỉnh phụ lục được BGĐ duyệt')$$, 'admin: mở khóa tháng 12 kèm lý do');
reset role;
select is((select count(*)::int from public.audit_log where table_name = 'period_locks'), 3,
  'audit_log: ghi 3 lần khóa/mở khóa (khóa T11, khóa T12, mở T12)');

-- ---------------------------------------------------------------------------
-- Xóa mềm
-- ---------------------------------------------------------------------------
select tests.login('64000000-0000-4000-8000-0000000000e2');
select throws_ok($$select public.soft_delete_deal('94000000-0000-4000-8000-000000000003', 'x')$$,
  '42501', null, 'sale: không xóa được deal');
select tests.login('64000000-0000-4000-8000-0000000000c1');
select throws_ok($$select public.soft_delete_deal('94000000-0000-4000-8000-000000000001', 'x')$$,
  '42501', null, 'leader: không xóa được deal đã thắng');
select lives_ok($$select public.soft_delete_deal('94000000-0000-4000-8000-000000000003', 'Tạo trùng')$$,
  'leader1: xóa mềm deal đang mở trong nhóm');
select tests.login('64000000-0000-4000-8000-0000000000e2');
select is_empty($$select 1 from tests.my_deals where id = '94000000-0000-4000-8000-000000000003'$$,
  'deal đã xóa mềm: sale không còn thấy');
select throws_ok($$delete from public.deals where id = '94000000-0000-4000-8000-000000000003'$$,
  '42501', null, 'không ai xóa cứng được deal');

-- ---------------------------------------------------------------------------
-- Nhật ký không chứa thông tin khách
-- ---------------------------------------------------------------------------
reset role;
select is((select count(*)::int from public.audit_log where table_name = 'deals'
           and changes::text ~* '(K1|K2|0955|Gói|title|full_name|phone)'), 0,
  'audit_log của deals: không chứa tên khách, SĐT, tiêu đề deal');

select * from finish();
rollback;
