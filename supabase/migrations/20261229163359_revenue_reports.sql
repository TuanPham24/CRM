-- T8: Báo cáo doanh số, xếp hạng, báo cáo tổng hợp cho marketing (vùng 🔒 1, 🔒 3).
-- Migration chỉ THÊM (idempotent), không sửa/xóa dữ liệu cũ. Không đổi công thức doanh số của T7:
-- doanh số = deals.amount (trước VAT, sau chiết khấu) của deal Thắng, chưa xóa,
-- ghi cho deals.credited_to, kỳ = tháng của deals.contract_signed_date (giờ VN).
--
-- Phạm vi (đã chốt 29/12/2026):
--   * sale: chỉ số liệu của mình; xếp hạng chỉ thấy "Bạn đứng thứ X/Y".
--   * sale_leader: của mình + thành viên nhóm. director, admin: tất cả.
--   * marketing: chỉ số liệu tổng hợp theo nguồn/chiến dịch trong schema reporting,
--     nhóm dưới 5 khách gộp vào "Khác"; không có id/tên khách.

-- ---------------------------------------------------------------------------
-- 1. Doanh số theo tháng và theo người được ghi số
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
    public.month_start(d.contract_signed_date) as period_month,
    d.credited_to as user_id,
    count(*)::integer as deals_won,
    sum(d.amount)::bigint as revenue
  from public.deals d
  where d.stage = 'thang'
    and d.deleted_at is null
    and d.contract_signed_date >= v_from
    and d.contract_signed_date < (v_to + interval '1 month')::date
    and (
      v_role in ('admin', 'director')
      or d.credited_to = v_uid
      or (v_role = 'sale_leader' and public.is_leader_of(d.credited_to))
    )
  group by 1, 2
  order by 1, 4 desc, 2;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Xếp hạng của chính mình trong tháng ("Bạn đứng thứ X/Y")
--    Nhóm xếp hạng: sale và leader đang hoạt động, cộng người đã nghỉ nhưng có doanh số tháng đó.
--    Cùng doanh số thì cùng hạng. Không trả thông tin của người khác.
-- ---------------------------------------------------------------------------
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
      and d.contract_signed_date >= v_month
      and d.contract_signed_date < (v_month + interval '1 month')::date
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

revoke execute on function public.revenue_summary(date, date) from public, anon;
revoke execute on function public.my_revenue_rank(date) from public, anon;
grant execute on function public.revenue_summary(date, date) to authenticated;
grant execute on function public.my_revenue_rank(date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Schema reporting: số liệu tổng hợp, ẩn danh (marketing đọc ở đây, không đọc bảng khách)
-- ---------------------------------------------------------------------------
create schema if not exists reporting;
revoke all on schema reporting from public, anon;
grant usage on schema reporting to authenticated;

-- Hiệu quả theo nguồn hoặc chiến dịch, theo tháng khách được tạo (giờ VN):
--   leads          = số khách tạo trong tháng (chưa xóa mềm)
--   won_customers  = trong số đó, bao nhiêu khách có ít nhất 1 deal Thắng (bất kỳ lúc nào)
--   revenue        = tổng doanh số các deal Thắng của nhóm khách đó (theo nhóm, không theo tháng ký)
-- Nhóm có dưới 5 khách gộp vào "Khác" để không suy ra từng người.
create or replace function reporting.source_performance(
  p_from date,
  p_to date,
  p_dimension text default 'source'
)
returns table (
  period_month date,
  label text,
  leads integer,
  won_customers integer,
  revenue bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := public.month_start(p_from);
  v_to date := public.month_start(p_to);
begin
  if not public.has_any_role(array['admin', 'director', 'sale_leader', 'marketing']::public.app_role[]) then
    raise exception 'Bạn không có quyền xem báo cáo này' using errcode = '42501';
  end if;
  if p_dimension is null or p_dimension not in ('source', 'campaign') then
    raise exception 'Chỉ hỗ trợ nhóm theo nguồn (source) hoặc chiến dịch (campaign)';
  end if;
  if v_from is null or v_to is null or v_from > v_to then
    raise exception 'Khoảng tháng không hợp lệ';
  end if;
  if v_to > (v_from + interval '23 months')::date then
    raise exception 'Tối đa 24 tháng mỗi lần xem';
  end if;

  return query
  with lead_rows as (
    select
      c.id,
      public.month_start((c.created_at at time zone 'Asia/Ho_Chi_Minh')::date) as m,
      case p_dimension
        when 'source' then coalesce(ls.name, 'Không ghi nguồn')
        else coalesce(nullif(btrim(c.campaign), ''), 'Không ghi chiến dịch')
      end as grp
    from public.customers c
    left join public.lead_sources ls on ls.id = c.source_id
    where c.deleted_at is null
      and (c.created_at at time zone 'Asia/Ho_Chi_Minh')::date >= v_from
      and (c.created_at at time zone 'Asia/Ho_Chi_Minh')::date < (v_to + interval '1 month')::date
  ),
  won as (
    select d.customer_id, sum(d.amount)::bigint as rev
    from public.deals d
    where d.stage = 'thang' and d.deleted_at is null
    group by d.customer_id
  ),
  grouped as (
    select
      l.m,
      l.grp,
      count(*)::integer as n_leads,
      count(w.customer_id)::integer as n_won,
      coalesce(sum(w.rev), 0)::bigint as rev
    from lead_rows l
    left join won w on w.customer_id = l.id
    group by l.m, l.grp
  )
  select
    g.m,
    case when g.n_leads < 5 then 'Khác' else g.grp end,
    sum(g.n_leads)::integer,
    sum(g.n_won)::integer,
    sum(g.rev)::bigint
  from grouped g
  group by 1, 2
  order by 1, 3 desc, 2;
end;
$$;

revoke execute on function reporting.source_performance(date, date, text) from public, anon;
grant execute on function reporting.source_performance(date, date, text) to authenticated;
