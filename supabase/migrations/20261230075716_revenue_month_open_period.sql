-- T11: Tháng ghi nhận doanh số tách khỏi ngày ký hợp đồng (vùng 🔒 3).
-- Chủ dự án chốt 30/12/2026 (cách B): deal ký vào tháng ĐÃ KHÓA sổ vẫn được báo Thắng / duyệt;
-- ngày ký giữ nguyên, nhưng doanh số ghi vào THÁNG ĐẦU TIÊN CÒN MỞ kể từ tháng ký.
-- Bảng lương của tháng đã khóa không bao giờ bị thay đổi.
--
-- Không đổi công thức doanh số (amount = niêm yết − chiết khấu, trước VAT) và người được ghi số
-- (credited_to). Chỉ đổi KỲ ghi nhận: từ tháng của contract_signed_date sang deals.revenue_month.
-- Migration chỉ THÊM (idempotent): cột mới, hàm mới; các hàm cũ được thay bằng create or replace.

-- ---------------------------------------------------------------------------
-- 1. Cột tháng ghi nhận doanh số
-- ---------------------------------------------------------------------------
alter table public.deals add column if not exists revenue_month date;

comment on column public.deals.revenue_month is
  'Tháng ghi nhận doanh số (ngày đầu tháng). = tháng ký hợp đồng nếu tháng đó chưa khóa sổ, '
  'ngược lại = tháng đầu tiên còn mở sau đó. Đặt lúc duyệt Thắng, không sửa trực tiếp qua API.';
comment on column public.deals.contract_signed_date is
  'Ngày ký hợp đồng thật (giờ VN). Tháng ghi doanh số xem revenue_month.';
comment on table public.deals is
  'Cơ hội bán hàng. Doanh số = amount (trước VAT, sau chiết khấu), ghi cho credited_to, kỳ = revenue_month.';

-- Tháng đầu tiên còn mở kể từ tháng của p_date (tối đa 20 năm sau, để vòng lặp luôn dừng).
create or replace function public.revenue_month_for(p_date date)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := public.month_start(p_date);
  i integer := 0;
begin
  if p_date is null then
    return null;
  end if;
  while public.is_period_locked(v_month) loop
    i := i + 1;
    if i > 240 then
      raise exception 'Không tìm được tháng còn mở để ghi doanh số';
    end if;
    v_month := (v_month + interval '1 month')::date;
  end loop;
  return v_month;
end;
$$;

revoke execute on function public.revenue_month_for(date) from public, anon;
grant execute on function public.revenue_month_for(date) to authenticated;

-- Dữ liệu cũ (chỉ có ở local/seed; production chưa có deal): kỳ = tháng ký như trước.
update public.deals
set revenue_month = public.month_start(contract_signed_date)
where stage = 'thang' and revenue_month is null and contract_signed_date is not null;

do $$
begin
  alter table public.deals add constraint deals_revenue_month_valid check (
    (revenue_month is null or revenue_month = date_trunc('month', revenue_month)::date)
    and (stage <> 'thang' or revenue_month is not null)
    and (revenue_month is null or contract_signed_date is null
         or revenue_month >= date_trunc('month', contract_signed_date)::date)
  );
exception when duplicate_object then null;
end $$;

create index if not exists deals_revenue_month_idx
  on public.deals (revenue_month, credited_to) where stage = 'thang' and deleted_at is null;

-- Lưới an toàn: deal chuyển sang Thắng mà chưa có kỳ thì tự tính (hàm duyệt luôn đặt sẵn).
create or replace function public.deals_set_revenue_month()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage = 'thang' and new.revenue_month is null then
    new.revenue_month := public.revenue_month_for(new.contract_signed_date);
  elsif new.stage <> 'thang' then
    new.revenue_month := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.deals_set_revenue_month() from public, anon, authenticated;

drop trigger if exists deals_set_revenue_month on public.deals;
create trigger deals_set_revenue_month before insert or update on public.deals
  for each row execute function public.deals_set_revenue_month();

-- ---------------------------------------------------------------------------
-- 2. Ngày ký: chỉ chặn để trống / ở tương lai (không còn chặn tháng đã khóa)
-- ---------------------------------------------------------------------------
create or replace function public.assert_signed_date(p_date date)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_date is null then
    raise exception 'Cần nhập ngày ký hợp đồng';
  end if;
  if p_date > public.vn_today() then
    raise exception 'Ngày ký hợp đồng không được ở tương lai';
  end if;
end;
$$;

revoke execute on function public.assert_signed_date(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Duyệt Thắng: ghi doanh số vào tháng còn mở
-- ---------------------------------------------------------------------------
create or replace function public.approve_deal(p_deal_id uuid, p_contract_signed_date date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_date date;
  v_month date;
begin
  if not public.has_any_role(array['admin', 'sale_leader']::public.app_role[]) then
    raise exception 'Chỉ leader hoặc admin mới được duyệt deal' using errcode = '42501';
  end if;
  v_deal := public.lock_deal_row(p_deal_id);
  if not public.can_work_on_owner(v_deal.owner_id) then
    raise exception 'Không tìm thấy deal';
  end if;
  if not public.can_approve_deal_of(v_deal.owner_id) then
    raise exception 'Leader không tự duyệt deal của chính mình, cần admin duyệt' using errcode = '42501';
  end if;
  if v_deal.stage <> 'cho_duyet' then
    raise exception 'Chỉ duyệt được deal đang chờ duyệt';
  end if;
  v_date := coalesce(p_contract_signed_date, v_deal.contract_signed_date);
  perform public.assert_signed_date(v_date);
  v_month := public.revenue_month_for(v_date);

  perform set_config('crm.audit_reason',
    case when v_month = public.month_start(v_date) then 'Duyệt thắng'
         else 'Duyệt thắng; tháng ký đã khóa sổ, ghi doanh số tháng ' || to_char(v_month, 'MM/YYYY') end,
    true);
  update public.deals
  set stage = 'thang', contract_signed_date = v_date, revenue_month = v_month,
      approved_at = now(), approved_by = (select auth.uid()),
      credited_to = v_deal.owner_id, credited_at = now()
  where id = p_deal_id;

  update public.customers
  set consult_status = 'chot'
  where id = v_deal.customer_id and consult_status <> 'chot';
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Admin sửa deal đã Thắng: tháng đang ghi số phải còn mở; kỳ mới tính lại theo ngày ký mới.
-- ---------------------------------------------------------------------------
create or replace function public.admin_adjust_won_deal(
  p_deal_id uuid,
  p_list_amount bigint,
  p_discount_amount bigint,
  p_vat_rate_percent smallint,
  p_contract_signed_date date,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.assert_admin_caller();
  v_deal public.deals;
  v_reason text := public.require_reason(p_reason);
begin
  v_deal := public.lock_deal_row(p_deal_id);
  if v_deal.stage <> 'thang' then
    raise exception 'Chỉ dùng cho deal đã thắng';
  end if;
  perform public.assert_period_open(v_deal.revenue_month);
  perform public.assert_signed_date(p_contract_signed_date);
  if coalesce(p_list_amount, 0) - coalesce(p_discount_amount, 0) <= 0 then
    raise exception 'Giá trị deal sau chiết khấu phải lớn hơn 0';
  end if;

  perform set_config('crm.audit_reason', v_reason, true);
  update public.deals
  set list_amount = p_list_amount, discount_amount = p_discount_amount,
      vat_rate_percent = p_vat_rate_percent, contract_signed_date = p_contract_signed_date,
      revenue_month = case
        when p_contract_signed_date = v_deal.contract_signed_date then v_deal.revenue_month
        else public.revenue_month_for(p_contract_signed_date)
      end,
      updated_by = v_uid
  where id = p_deal_id;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Xóa mềm deal thắng: theo tháng ghi doanh số
-- ---------------------------------------------------------------------------
create or replace function public.soft_delete_deal(p_deal_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_reason text;
begin
  if not public.has_any_role(array['admin', 'sale_leader']::public.app_role[]) then
    raise exception 'Chỉ leader hoặc admin mới được xóa deal' using errcode = '42501';
  end if;
  v_reason := public.require_reason(p_reason);
  v_deal := public.lock_deal_row(p_deal_id);
  if not public.can_work_on_owner(v_deal.owner_id) then
    raise exception 'Không tìm thấy deal';
  end if;
  if v_deal.stage = 'thang' then
    if not public.is_admin() then
      raise exception 'Deal đã thắng chỉ admin mới được xóa' using errcode = '42501';
    end if;
    perform public.assert_period_open(v_deal.revenue_month);
  end if;

  perform set_config('crm.audit_reason', v_reason, true);
  update public.deals
  set deleted_at = now(), deleted_by = (select auth.uid())
  where id = p_deal_id;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Audit log: thêm thay đổi revenue_month
-- ---------------------------------------------------------------------------
create or replace function public.deals_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes jsonb := '{}'::jsonb;
  v_action text;
  v_reason text := nullif(current_setting('crm.audit_reason', true), '');
begin
  if tg_op = 'INSERT' then
    insert into public.deal_stage_history (deal_id, from_stage, to_stage, reason, created_at, updated_at, created_by)
    values (new.id, null, new.stage, null, clock_timestamp(), clock_timestamp(), (select auth.uid()));
    insert into public.audit_log (table_name, record_id, action, changes, reason, created_by)
    values ('deals', new.id, 'insert',
            jsonb_build_object('customer_id', new.customer_id, 'owner_id', new.owner_id,
                               'stage', new.stage, 'amount', new.amount),
            null, (select auth.uid()));
    return null;
  end if;

  if new.stage is distinct from old.stage then
    insert into public.deal_stage_history (deal_id, from_stage, to_stage, reason, created_at, updated_at, created_by)
    values (new.id, old.stage, new.stage, v_reason, clock_timestamp(), clock_timestamp(), (select auth.uid()));
    v_changes := v_changes || jsonb_build_object('stage', jsonb_build_array(old.stage, new.stage));
  end if;
  if new.owner_id is distinct from old.owner_id then
    v_changes := v_changes || jsonb_build_object('owner_id', jsonb_build_array(old.owner_id, new.owner_id));
  end if;
  if new.list_amount is distinct from old.list_amount then
    v_changes := v_changes || jsonb_build_object('list_amount', jsonb_build_array(old.list_amount, new.list_amount));
  end if;
  if new.discount_amount is distinct from old.discount_amount then
    v_changes := v_changes || jsonb_build_object('discount_amount', jsonb_build_array(old.discount_amount, new.discount_amount));
  end if;
  if new.vat_rate_percent is distinct from old.vat_rate_percent then
    v_changes := v_changes || jsonb_build_object('vat_rate_percent', jsonb_build_array(old.vat_rate_percent, new.vat_rate_percent));
  end if;
  if new.contract_signed_date is distinct from old.contract_signed_date then
    v_changes := v_changes || jsonb_build_object('contract_signed_date', jsonb_build_array(old.contract_signed_date, new.contract_signed_date));
  end if;
  if new.revenue_month is distinct from old.revenue_month then
    v_changes := v_changes || jsonb_build_object('revenue_month', jsonb_build_array(old.revenue_month, new.revenue_month));
  end if;
  if new.credited_to is distinct from old.credited_to then
    v_changes := v_changes || jsonb_build_object('credited_to', jsonb_build_array(old.credited_to, new.credited_to));
  end if;
  if new.deleted_at is distinct from old.deleted_at then
    v_changes := v_changes || jsonb_build_object('deleted_at', jsonb_build_array(old.deleted_at, new.deleted_at));
  end if;

  if v_changes = '{}'::jsonb then
    return null;
  end if;

  v_action := case
    when old.deleted_at is null and new.deleted_at is not null then 'soft_delete'
    when old.deleted_at is not null and new.deleted_at is null then 'restore'
    else 'update'
  end;
  insert into public.audit_log (table_name, record_id, action, changes, reason, created_by)
  values ('deals', new.id, v_action, v_changes, v_reason, (select auth.uid()));
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Báo cáo doanh số & xếp hạng: kỳ = revenue_month (phạm vi quyền giữ nguyên như T8)
-- ---------------------------------------------------------------------------
create or replace function public.revenue_summary(p_from date, p_to date)
returns table (
  period_month date,
  user_id uuid,
  deals_won integer,
  revenue bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := public.current_app_role();
  v_from date := public.month_start(p_from);
  v_to date := public.month_start(p_to);
begin
  if v_role is null or v_role not in ('admin', 'director', 'sale_leader', 'sale') then
    raise exception 'Bạn không có quyền xem báo cáo doanh số' using errcode = '42501';
  end if;
  if v_from is null or v_to is null or v_from > v_to then
    raise exception 'Khoảng tháng không hợp lệ';
  end if;
  if v_to > (v_from + interval '23 months')::date then
    raise exception 'Tối đa 24 tháng mỗi lần xem';
  end if;

  return query
  select
    d.revenue_month as period_month,
    d.credited_to as user_id,
    count(*)::integer as deals_won,
    sum(d.amount)::bigint as revenue
  from public.deals d
  where d.stage = 'thang'
    and d.deleted_at is null
    and d.revenue_month between v_from and v_to
    and (
      v_role in ('admin', 'director')
      or d.credited_to = v_uid
      or (v_role = 'sale_leader' and public.is_leader_of(d.credited_to))
    )
  group by 1, 2
  order by 1, 4 desc, 2;
end;
$$;

create or replace function public.my_revenue_rank(p_month date)
returns table (
  rank_position integer,
  total_people integer,
  revenue bigint,
  deals_won integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_month date := public.month_start(p_month);
begin
  if not public.has_any_role(array['sale', 'sale_leader']::public.app_role[]) then
    raise exception 'Chỉ sale và leader có xếp hạng doanh số' using errcode = '42501';
  end if;
  if v_month is null then
    raise exception 'Cần chọn tháng';
  end if;

  return query
  with won as (
    select d.credited_to as person, sum(d.amount)::bigint as rev, count(*)::integer as n
    from public.deals d
    where d.stage = 'thang'
      and d.deleted_at is null
      and d.revenue_month = v_month
    group by d.credited_to
  ),
  people as (
    select p.id as person
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    where ur.role in ('sale', 'sale_leader')
      and (p.is_active or exists (select 1 from won w where w.person = p.id))
  ),
  ranked as (
    select
      pe.person,
      coalesce(w.rev, 0)::bigint as rev,
      coalesce(w.n, 0)::integer as n,
      (rank() over (order by coalesce(w.rev, 0) desc))::integer as pos,
      (count(*) over ())::integer as total
    from people pe
    left join won w on w.person = pe.person
  )
  select r.pos, r.total, r.rev, r.n
  from ranked r
  where r.person = v_uid;
end;
$$;
