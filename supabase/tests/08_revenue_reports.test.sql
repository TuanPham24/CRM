-- T8: Báo cáo doanh số theo phạm vi, xếp hạng "thứ X/Y", báo cáo tổng hợp cho marketing.
-- Dữ liệu test tự tạo trong transaction (rollback cuối file). Dùng tháng 03/2025 và 02/2025
-- để không lẫn với deal trong seed; tài khoản seed tạm khóa trong transaction để nhóm xếp hạng cố định.
begin;
create extension if not exists pgtap with schema extensions;

select plan(28);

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

-- Tạo khách (tạo lúc p_created) + 1 deal; p_amount > 0 thì deal Thắng ghi cho người phụ trách, ký ngày p_signed.
create function tests.add(p_n int, p_owner uuid, p_source text, p_campaign text, p_created date,
                          p_amount bigint, p_signed date, p_stage public.deal_stage default 'thang')
returns uuid language plpgsql as $$
declare
  v_c uuid := ('85000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid;
  v_d uuid := ('95000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid;
begin
  insert into public.customers (id, full_name, phone, source_id, campaign, owner_id)
  values (v_c, 'R' || p_n, '0966 ' || lpad(p_n::text, 6, '0'), tests.src(p_source), p_campaign, p_owner);
  update public.customers set created_at = (p_created::timestamp + interval '9 hours') at time zone 'Asia/Ho_Chi_Minh'
  where id = v_c;
  if p_amount > 0 then
    insert into public.deals (id, customer_id, title, list_amount) values (v_d, v_c, 'D' || p_n, p_amount);
    if p_stage = 'thang' then
      update public.deals set stage = 'thang', contract_signed_date = p_signed,
        submitted_at = now(), approved_at = now(), approved_by = p_owner, credited_to = p_owner, credited_at = now()
      where id = v_d;
    elsif p_stage = 'cho_duyet' then
      update public.deals set stage = 'cho_duyet', contract_signed_date = p_signed, submitted_at = now() where id = v_d;
    elsif p_stage = 'thua' then
      update public.deals set stage = 'thua', lost_reason = 'gia_cao', lost_at = now() where id = v_d;
    end if;
  end if;
  return v_c;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- Tạm khóa tài khoản seed để nhóm xếp hạng chỉ gồm người dùng test.
update public.profiles set is_active = false, deactivated_at = now()
where id not in (select id from auth.users where email like '%@test.local') and is_active;

-- ---------------------------------------------------------------------------
-- Người dùng: nhóm A (l1, s1, s2), nhóm B (l2, s4), s3 đã nghỉ (khóa)
-- ---------------------------------------------------------------------------
select tests.create_user('65000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('65000000-0000-4000-8000-0000000000d1', 'd1@test.local', 'director');
select tests.create_user('65000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('65000000-0000-4000-8000-0000000000c2', 'l2@test.local', 'sale_leader');
select tests.create_user('65000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
select tests.create_user('65000000-0000-4000-8000-0000000000e2', 's2@test.local', 'sale');
select tests.create_user('65000000-0000-4000-8000-0000000000e3', 's3@test.local', 'sale');
select tests.create_user('65000000-0000-4000-8000-0000000000e4', 's4@test.local', 'sale');
select tests.create_user('65000000-0000-4000-8000-0000000000f1', 'm1@test.local', 'marketing');

insert into public.teams (id, name) values
  ('75000000-0000-4000-8000-00000000000a', 'Nhóm BC A'),
  ('75000000-0000-4000-8000-00000000000b', 'Nhóm BC B');
insert into public.team_members (team_id, user_id, is_leader) values
  ('75000000-0000-4000-8000-00000000000a', '65000000-0000-4000-8000-0000000000c1', true),
  ('75000000-0000-4000-8000-00000000000a', '65000000-0000-4000-8000-0000000000e1', false),
  ('75000000-0000-4000-8000-00000000000a', '65000000-0000-4000-8000-0000000000e2', false),
  ('75000000-0000-4000-8000-00000000000a', '65000000-0000-4000-8000-0000000000e3', false),
  ('75000000-0000-4000-8000-00000000000b', '65000000-0000-4000-8000-0000000000c2', true),
  ('75000000-0000-4000-8000-00000000000b', '65000000-0000-4000-8000-0000000000e4', false);

-- ---------------------------------------------------------------------------
-- Số liệu tháng 03/2025 (doanh số = trước VAT, sau chiết khấu; ở đây chiết khấu = 0)
--   s1: 45.000.000 + 10.000.000 = 55.000.000 (2 deal)   s2: 30.000.000   s4: 20.000.000
--   l1: 1.000.000   s3 (nghỉ sau khi chốt): 30.000.000   l2: 0
--   Không tính: deal chờ duyệt, deal thua, deal thắng đã xóa mềm.
--   Tháng 02/2025: s1 5.000.000.
-- Khách theo nguồn (tạo tháng 03/2025): Facebook 9, Zalo 3, TikTok 2 -> Zalo + TikTok gộp "Khác" (5).
-- ---------------------------------------------------------------------------
select tests.add(1,  '65000000-0000-4000-8000-0000000000e1', 'facebook', 'tet2025', '2025-03-02', 45000000, '2025-03-10');
select tests.add(2,  '65000000-0000-4000-8000-0000000000e1', 'facebook', 'tet2025', '2025-03-03', 10000000, '2025-03-31');
select tests.add(3,  '65000000-0000-4000-8000-0000000000e2', 'facebook', 'tet2025', '2025-03-04', 30000000, '2025-03-15');
select tests.add(4,  '65000000-0000-4000-8000-0000000000e4', 'facebook', 'tet2025', '2025-03-05', 20000000, '2025-03-01');
select tests.add(5,  '65000000-0000-4000-8000-0000000000c1', 'facebook', 'tet2025', '2025-03-06',  1000000, '2025-03-20');
select tests.add(6,  '65000000-0000-4000-8000-0000000000e3', 'facebook', null,      '2025-03-07', 30000000, '2025-03-21');
select tests.add(7,  '65000000-0000-4000-8000-0000000000e1', 'facebook', null,      '2025-03-08', 99000000, '2025-03-22', 'cho_duyet');
select tests.add(8,  '65000000-0000-4000-8000-0000000000e1', 'facebook', null,      '2025-03-09', 88000000, null, 'thua');
select tests.add(9,  '65000000-0000-4000-8000-0000000000e1', 'facebook', null,      '2025-03-10', 77000000, '2025-03-23');
select tests.add(10, '65000000-0000-4000-8000-0000000000e2', 'zalo',     null,      '2025-03-11', 0, null);
select tests.add(11, '65000000-0000-4000-8000-0000000000e2', 'zalo',     null,      '2025-03-12', 0, null);
select tests.add(12, '65000000-0000-4000-8000-0000000000e2', 'zalo',     null,      '2025-03-13', 0, null);
select tests.add(13, '65000000-0000-4000-8000-0000000000e4', 'tiktok',   null,      '2025-03-14', 0, null);
select tests.add(14, '65000000-0000-4000-8000-0000000000e4', 'tiktok',   null,      '2025-03-15', 0, null);
select tests.add(15, '65000000-0000-4000-8000-0000000000e1', 'website',  null,      '2025-02-10', 5000000, '2025-02-28');

-- Deal 9 thắng nhưng bị xóa mềm; s3 nghỉ việc sau khi chốt; khách 1 chuyển sang s2 sau khi chốt.
update public.deals set deleted_at = now() where id = '95000000-0000-4000-8000-000000000009';
update public.profiles set is_active = false, deactivated_at = now() where id = '65000000-0000-4000-8000-0000000000e3';
update public.customers set owner_id = '65000000-0000-4000-8000-0000000000e2' where id = '85000000-0000-4000-8000-000000000001';

create view tests.rev_mar with (security_invoker = true) as
  select user_id, deals_won, revenue from public.revenue_summary('2025-03-01', '2025-03-31');
grant select on tests.rev_mar to authenticated;

-- ---------------------------------------------------------------------------
-- Quyền gọi
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok($$select * from public.revenue_summary('2025-03-01', '2025-03-01')$$, '42501', null, 'anon: không xem doanh số');
select throws_ok($$select * from reporting.source_performance('2025-03-01', '2025-03-01')$$, '42501', null, 'anon: không xem báo cáo tổng hợp');

select tests.login('65000000-0000-4000-8000-0000000000f1');
select throws_ok($$select * from public.revenue_summary('2025-03-01', '2025-03-01')$$, '42501', null, 'marketing: không xem doanh số theo người');
select throws_ok($$select * from public.my_revenue_rank('2025-03-01')$$, '42501', null, 'marketing: không có xếp hạng');

-- ---------------------------------------------------------------------------
-- Doanh số theo phạm vi
-- ---------------------------------------------------------------------------
select tests.login('65000000-0000-4000-8000-0000000000e1');
select results_eq('select user_id, deals_won, revenue from tests.rev_mar',
  $$values ('65000000-0000-4000-8000-0000000000e1'::uuid, 2, 55000000::bigint)$$,
  'sale1: chỉ thấy số của mình — 2 deal, 55.000.000 (không tính chờ duyệt, thua, đã xóa)');
select results_eq($$select period_month, revenue from public.revenue_summary('2025-02-01', '2025-03-31')$$,
  $$values ('2025-02-01'::date, 5000000::bigint), ('2025-03-01'::date, 55000000::bigint)$$,
  'sale1: chia đúng theo tháng ký hợp đồng (ký 28/02 -> tháng 2; ký 31/03 -> tháng 3)');
select is((select revenue from tests.rev_mar), 55000000::bigint,
  'sale1: khách 1 đã chuyển sang sale2 nhưng deal chốt trước đó vẫn tính cho sale1');
select throws_ok($$select * from public.revenue_summary('2023-01-01', '2025-03-01')$$,
  'P0001', 'Tối đa 24 tháng mỗi lần xem', 'giới hạn tối đa 24 tháng');
select throws_ok($$select * from public.revenue_summary('2025-04-01', '2025-03-01')$$,
  'P0001', 'Khoảng tháng không hợp lệ', 'tháng bắt đầu sau tháng kết thúc bị chặn');

select tests.login('65000000-0000-4000-8000-0000000000c1');
select results_eq('select user_id, revenue from tests.rev_mar order by revenue desc, user_id',
  $$values ('65000000-0000-4000-8000-0000000000e1'::uuid, 55000000::bigint),
           ('65000000-0000-4000-8000-0000000000e2'::uuid, 30000000::bigint),
           ('65000000-0000-4000-8000-0000000000e3'::uuid, 30000000::bigint),
           ('65000000-0000-4000-8000-0000000000c1'::uuid, 1000000::bigint)$$,
  'leader1: thấy mình + thành viên nhóm A (kể cả sale3 đã nghỉ), không thấy nhóm B');

select tests.login('65000000-0000-4000-8000-0000000000c2');
select results_eq('select user_id, revenue from tests.rev_mar',
  $$values ('65000000-0000-4000-8000-0000000000e4'::uuid, 20000000::bigint)$$,
  'leader2: chỉ thấy nhóm B');

select tests.login('65000000-0000-4000-8000-0000000000d1');
select is((select sum(revenue)::bigint from tests.rev_mar), 136000000::bigint,
  'director: tổng tháng 3 = 55 + 30 + 30 + 20 + 1 = 136.000.000');
select tests.login('65000000-0000-4000-8000-0000000000a1');
select is((select count(*)::int from tests.rev_mar), 5, 'admin: thấy cả 5 người có doanh số');

-- ---------------------------------------------------------------------------
-- Xếp hạng tháng 03/2025
--   Nhóm xếp hạng: l1, l2, s1, s2, s4 (đang hoạt động) + s3 (đã nghỉ nhưng có doanh số) = 6
--   s1 55tr hạng 1; s2 và s3 cùng 30tr hạng 2; s4 20tr hạng 4; l1 1tr hạng 5; l2 0 hạng 6
-- ---------------------------------------------------------------------------
select tests.login('65000000-0000-4000-8000-0000000000e1');
select results_eq($$select rank_position, total_people, revenue, deals_won from public.my_revenue_rank('2025-03-15')$$,
  $$values (1, 6, 55000000::bigint, 2)$$, 'sale1: hạng 1/6');
select tests.login('65000000-0000-4000-8000-0000000000e2');
select results_eq($$select rank_position, total_people from public.my_revenue_rank('2025-03-01')$$,
  $$values (2, 6)$$, 'sale2: hạng 2/6 (bằng doanh số với sale3)');
select is((select count(*)::int from public.my_revenue_rank('2025-03-01')), 1, 'sale2: chỉ nhận đúng 1 dòng của mình');
select tests.login('65000000-0000-4000-8000-0000000000e4');
select results_eq($$select rank_position, total_people from public.my_revenue_rank('2025-03-01')$$,
  $$values (4, 6)$$, 'sale4: hạng 4/6 (sau 2 người đồng hạng 2)');
select tests.login('65000000-0000-4000-8000-0000000000c2');
select results_eq($$select rank_position, total_people, revenue from public.my_revenue_rank('2025-03-01')$$,
  $$values (6, 6, 0::bigint)$$, 'leader2: chưa có doanh số, hạng 6/6');
select tests.login('65000000-0000-4000-8000-0000000000d1');
select throws_ok($$select * from public.my_revenue_rank('2025-03-01')$$, '42501', null,
  'director: không dùng xếp hạng cá nhân (xem báo cáo tổng)');
select tests.login('65000000-0000-4000-8000-0000000000e1');
select results_eq($$select rank_position, total_people, revenue from public.my_revenue_rank('2025-02-01')$$,
  $$values (1, 5, 5000000::bigint)$$, 'tháng 2: sale3 chưa có doanh số và đã nghỉ -> không vào nhóm (5 người)');

-- ---------------------------------------------------------------------------
-- Báo cáo tổng hợp cho marketing (schema reporting)
-- ---------------------------------------------------------------------------
select tests.login('65000000-0000-4000-8000-0000000000f1');
select results_eq(
  $$select label, leads, won_customers, revenue from reporting.source_performance('2025-03-01', '2025-03-31')$$,
  $$values ('Facebook', 9, 6, 136000000::bigint), ('Khác', 5, 0, 0::bigint)$$,
  'marketing: Facebook 9 lead, 6 khách chốt, 136tr; Zalo (3) + TikTok (2) gộp thành "Khác" (5)');
select is_empty(
  $$select 1 from reporting.source_performance('2025-03-01', '2025-03-31') where label in ('Zalo', 'TikTok')$$,
  'marketing: không lộ nhóm dưới 5 khách');
select results_eq(
  $$select label, leads from reporting.source_performance('2025-03-01', '2025-03-31', 'campaign')$$,
  $$values ('Không ghi chiến dịch', 9), ('tet2025', 5)$$,
  'marketing: nhóm theo chiến dịch');
select throws_ok($$select * from reporting.source_performance('2025-03-01', '2025-03-31', 'owner_id')$$,
  'P0001', 'Chỉ hỗ trợ nhóm theo nguồn (source) hoặc chiến dịch (campaign)', 'chỉ cho nhóm theo whitelist');
select is_empty($$select 1 from public.customers where id::text like '85000000-%'$$,
  'marketing: vẫn không đọc được bảng khách');
select is_empty($$select 1 from public.deals where id::text like '95000000-%'$$,
  'marketing: vẫn không đọc được bảng deal');
select tests.login('65000000-0000-4000-8000-0000000000e1');
select throws_ok($$select * from reporting.source_performance('2025-03-01', '2025-03-31')$$, '42501', null,
  'sale: không xem báo cáo nguồn toàn công ty');
select tests.login('65000000-0000-4000-8000-0000000000d1');
select isnt_empty($$select 1 from reporting.source_performance('2025-03-01', '2025-03-31')$$, 'director: xem được báo cáo nguồn');

select * from finish();
rollback;
