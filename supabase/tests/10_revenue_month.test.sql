-- T11: Tháng ghi nhận doanh số (cách B, chốt 30/12/2026).
-- Deal ký vào tháng đã khóa sổ vẫn báo Thắng / duyệt được; ngày ký giữ nguyên,
-- doanh số ghi vào tháng đầu tiên còn mở. Tháng đã khóa không đổi số.
-- Dùng tháng 05–08/2025 để không lẫn với seed. Dữ liệu tự tạo trong transaction (rollback cuối file).
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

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
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

create function tests.deal(p_id uuid) returns public.deals language sql stable as $$
  select * from public.deals where id = p_id
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- Người dùng: admin a1, leader l1, sale s1 (nhóm của l1).
select tests.create_user('66000000-0000-4000-8000-0000000000a1', 'a1@test.local', 'admin');
select tests.create_user('66000000-0000-4000-8000-0000000000c1', 'l1@test.local', 'sale_leader');
select tests.create_user('66000000-0000-4000-8000-0000000000e1', 's1@test.local', 'sale');
insert into public.teams (id, name) values ('76000000-0000-4000-8000-00000000000a', 'Nhóm KY A');
insert into public.team_members (team_id, user_id, is_leader) values
  ('76000000-0000-4000-8000-00000000000a', '66000000-0000-4000-8000-0000000000c1', true),
  ('76000000-0000-4000-8000-00000000000a', '66000000-0000-4000-8000-0000000000e1', false);

insert into public.customers (id, full_name, phone, source_id, owner_id) values
  ('86000000-0000-4000-8000-000000000001', 'KY1', '0977 000 001',
   (select id from public.lead_sources where code = 'facebook'), '66000000-0000-4000-8000-0000000000e1');
insert into public.deals (id, customer_id, title, list_amount) values
  ('96000000-0000-4000-8000-000000000001', '86000000-0000-4000-8000-000000000001', 'Ký tháng đã khóa', 30000000),
  ('96000000-0000-4000-8000-000000000002', '86000000-0000-4000-8000-000000000001', 'Ký tháng còn mở', 12000000);

-- Admin khóa tháng 05 và 06/2025.
select tests.login('66000000-0000-4000-8000-0000000000a1');
select public.lock_period('2025-05-01', 'Chốt lương tháng 5');
select public.lock_period('2025-06-01', 'Chốt lương tháng 6');

-- ---------------------------------------------------------------------------
-- revenue_month_for
-- ---------------------------------------------------------------------------
select is(public.revenue_month_for('2025-04-30'), '2025-04-01'::date, 'tháng chưa khóa: ghi đúng tháng ký');
select is(public.revenue_month_for('2025-05-20'), '2025-07-01'::date,
  'tháng 5 và 6 đã khóa: ký 20/05 ghi sang tháng 07 (tháng đầu tiên còn mở)');
select is(public.revenue_month_for('2025-06-30'), '2025-07-01'::date, 'ký 30/06 (đã khóa) ghi sang tháng 07');
select is(public.revenue_month_for(null), null::date, 'ngày trống: không có tháng');
select tests.logout();
select throws_ok($$select public.revenue_month_for('2025-05-20')$$, '42501', null, 'anon: không gọi được');

-- ---------------------------------------------------------------------------
-- Báo Thắng + duyệt deal ký vào tháng đã khóa
-- ---------------------------------------------------------------------------
select tests.login('66000000-0000-4000-8000-0000000000e1');
select lives_ok($$select public.submit_deal_won('96000000-0000-4000-8000-000000000001', '2025-05-20')$$,
  'sale1: báo thắng deal ký 20/05/2025 dù tháng 5 đã khóa');
select is((select revenue_month from public.deals where id = '96000000-0000-4000-8000-000000000001'), null::date,
  'deal chờ duyệt: chưa có tháng ghi doanh số');
select throws_ok($$update public.deals set revenue_month = '2025-08-01' where id = '96000000-0000-4000-8000-000000000002'$$,
  '42501', null, 'sale1: không tự đặt tháng ghi doanh số');

select tests.login('66000000-0000-4000-8000-0000000000c1');
select lives_ok($$select public.approve_deal('96000000-0000-4000-8000-000000000001')$$, 'leader: duyệt deal');
reset role;
select is(row((tests.deal('96000000-0000-4000-8000-000000000001')).stage,
              (tests.deal('96000000-0000-4000-8000-000000000001')).contract_signed_date,
              (tests.deal('96000000-0000-4000-8000-000000000001')).revenue_month,
              (tests.deal('96000000-0000-4000-8000-000000000001')).credited_to)::text,
  row('thang'::public.deal_stage, '2025-05-20'::date, '2025-07-01'::date,
      '66000000-0000-4000-8000-0000000000e1'::uuid)::text,
  'sau duyệt: Thắng, ngày ký giữ 20/05, doanh số ghi tháng 07, cho sale1');
select is((select count(*)::int from public.audit_log
           where record_id = '96000000-0000-4000-8000-000000000001'
             and reason = 'Duyệt thắng; tháng ký đã khóa sổ, ghi doanh số tháng 07/2025'
             and changes ? 'revenue_month'), 1,
  'audit_log: ghi lý do chuyển tháng và giá trị revenue_month');
select throws_ok($$update public.deals set revenue_month = '2025-04-01' where id = '96000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'ràng buộc: tháng ghi số không được trước tháng ký');

-- Deal ký trong tháng còn mở: ghi đúng tháng ký.
select tests.login('66000000-0000-4000-8000-0000000000e1');
select public.submit_deal_won('96000000-0000-4000-8000-000000000002', '2025-08-10');
select tests.login('66000000-0000-4000-8000-0000000000c1');
select public.approve_deal('96000000-0000-4000-8000-000000000002');
reset role;
select is((tests.deal('96000000-0000-4000-8000-000000000002')).revenue_month, '2025-08-01'::date,
  'ký 10/08 (tháng mở): ghi doanh số tháng 08');

-- ---------------------------------------------------------------------------
-- Báo cáo & xếp hạng theo tháng ghi nhận
-- ---------------------------------------------------------------------------
select tests.login('66000000-0000-4000-8000-0000000000e1');
select results_eq($$select period_month, deals_won, revenue from public.revenue_summary('2025-05-01', '2025-08-31')$$,
  $$values ('2025-07-01'::date, 1, 30000000::bigint), ('2025-08-01'::date, 1, 12000000::bigint)$$,
  'sale1: doanh số 30.000.000 nằm ở tháng 07, không nằm ở tháng 05 đã khóa');
select is((select revenue from public.my_revenue_rank('2025-05-01')), 0::bigint,
  'xếp hạng tháng 05 (đã chốt lương): không đổi, sale1 = 0');
select is((select revenue from public.my_revenue_rank('2025-07-01')), 30000000::bigint,
  'xếp hạng tháng 07: tính 30.000.000 cho sale1');

select tests.login('66000000-0000-4000-8000-0000000000c1');
select results_eq($$select user_id, revenue from public.revenue_summary('2025-07-01', '2025-07-01')$$,
  $$values ('66000000-0000-4000-8000-0000000000e1'::uuid, 30000000::bigint)$$,
  'leader: thấy doanh số tháng 07 của sale1');

-- ---------------------------------------------------------------------------
-- Admin sửa / xóa: theo tháng ghi doanh số
-- ---------------------------------------------------------------------------
select tests.login('66000000-0000-4000-8000-0000000000a1');
select lives_ok($$select public.admin_adjust_won_deal('96000000-0000-4000-8000-000000000001', 35000000, 0, 10::smallint, '2025-05-20', 'Phụ lục')$$,
  'admin: sửa giá trị khi tháng ghi số (07) còn mở, dù tháng ký (05) đã khóa');
reset role;
select is(row((tests.deal('96000000-0000-4000-8000-000000000001')).amount,
              (tests.deal('96000000-0000-4000-8000-000000000001')).revenue_month)::text,
  row(35000000::bigint, '2025-07-01'::date)::text,
  'sau khi sửa: doanh số 35.000.000, vẫn ghi tháng 07');

select tests.login('66000000-0000-4000-8000-0000000000a1');
select lives_ok($$select public.admin_adjust_won_deal('96000000-0000-4000-8000-000000000002', 12000000, 0, 10::smallint, '2025-04-15', 'Sửa ngày ký')$$,
  'admin: sửa ngày ký deal tháng 08 về 15/04 (tháng mở)');
reset role;
select is((tests.deal('96000000-0000-4000-8000-000000000002')).revenue_month, '2025-04-01'::date,
  'đổi ngày ký: tính lại tháng ghi số = tháng 04');

select tests.login('66000000-0000-4000-8000-0000000000a1');
select public.lock_period('2025-07-01', 'Chốt lương tháng 7');
select throws_ok($$select public.admin_adjust_won_deal('96000000-0000-4000-8000-000000000001', 40000000, 0, 10::smallint, '2025-05-20', 'Sửa tiếp')$$,
  '42501', 'Tháng 07/2025 đã khóa sổ doanh số, liên hệ admin', 'tháng 07 đã khóa: không sửa được deal ghi số tháng 07');
select throws_ok($$select public.soft_delete_deal('96000000-0000-4000-8000-000000000001', 'Xóa thử')$$,
  '42501', 'Tháng 07/2025 đã khóa sổ doanh số, liên hệ admin', 'tháng 07 đã khóa: không xóa được deal ghi số tháng 07');
select is(public.revenue_month_for('2025-05-20'), '2025-08-01'::date,
  'khóa thêm tháng 07: deal ký tháng 05 duyệt sau đó sẽ ghi tháng 08');

select * from finish();
rollback;
