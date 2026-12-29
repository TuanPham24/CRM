-- T6: Ngày làm việc (bỏ T7, CN, ngày lễ/Tết) và cảnh báo lead cho leader (vùng 🔒 1).
-- Migration chỉ THÊM (idempotent), không sửa/xóa dữ liệu cũ.
--
-- Quy tắc đã chốt (29/12/2026):
--   * Đếm theo ngày làm việc giờ Việt Nam: bỏ thứ 7, chủ nhật và ngày trong bảng holidays (admin nhập hằng năm).
--   * Hai mốc cảnh báo, hệ thống chỉ CẢNH BÁO cho leader/admin, KHÔNG tự thu hồi:
--       1. chua_lien_he: nhận lead đủ 3 ngày làm việc mà chưa liên hệ
--          (trạng thái vẫn "Mới" và chưa có hoạt động nào kể từ lúc nhận).
--       2. cham_soc_cham: đã liên hệ nhưng đủ 7 ngày làm việc không có ghi chú/hoạt động mới.
--   * Cảnh báo khi số ngày làm việc đã trôi qua kể từ mốc >= N (chủ dự án chốt: sớm hơn 1 ngày
--     so với "> N"). Ví dụ nhận lead thứ 2: đến thứ 5 là đủ 3 ngày (T3, T4, T5) -> cảnh báo từ thứ 5.

-- ---------------------------------------------------------------------------
-- 1. Ngày nghỉ lễ / Tết
-- ---------------------------------------------------------------------------
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null unique,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

comment on table public.holidays is
  'Ngày nghỉ lễ/Tết (không tính là ngày làm việc). Admin nhập hằng năm. Không chứa dữ liệu khách.';

drop trigger if exists holidays_set_updated_at on public.holidays;
create trigger holidays_set_updated_at before update on public.holidays
  for each row execute function public.set_updated_at();

create or replace function public.holidays_set_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := coalesce((select auth.uid()), new.created_by);
  return new;
end;
$$;

revoke execute on function public.holidays_set_created_by() from public, anon, authenticated;

drop trigger if exists holidays_set_created_by on public.holidays;
create trigger holidays_set_created_by before insert on public.holidays
  for each row execute function public.holidays_set_created_by();

alter table public.holidays enable row level security;
revoke all on public.holidays from anon, authenticated;
grant select on public.holidays to authenticated;
grant insert (holiday_date, name) on public.holidays to authenticated;
grant update (holiday_date, name) on public.holidays to authenticated;
grant delete on public.holidays to authenticated;

-- Xem: mọi người dùng có vai trò (để giao diện hiển thị lịch nghỉ). Ghi: chỉ admin.
drop policy if exists holidays_select on public.holidays;
create policy holidays_select on public.holidays
  for select to authenticated
  using ((select public.current_app_role()) is not null);

drop policy if exists holidays_insert_admin on public.holidays;
create policy holidays_insert_admin on public.holidays
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists holidays_update_admin on public.holidays;
create policy holidays_update_admin on public.holidays
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists holidays_delete_admin on public.holidays;
create policy holidays_delete_admin on public.holidays
  for delete to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- 2. Đếm ngày làm việc
--    Số ngày làm việc (theo lịch VN) nằm trong khoảng (ngày của p_from, ngày của p_to]:
--    không tính ngày bắt đầu, có tính ngày kết thúc. p_to <= p_from -> 0.
--    SECURITY DEFINER để đọc được holidays trong mọi ngữ cảnh; hàm không trả dữ liệu khách.
-- ---------------------------------------------------------------------------
create or replace function public.working_days_between(p_from timestamptz, p_to timestamptz)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from generate_series(
    (p_from at time zone 'Asia/Ho_Chi_Minh')::date + 1,
    (p_to at time zone 'Asia/Ho_Chi_Minh')::date,
    interval '1 day'
  ) as d
  where p_from is not null
    and p_to is not null
    and extract(isodow from d) < 6
    and not exists (select 1 from public.holidays h where h.holiday_date = d::date);
$$;

revoke execute on function public.working_days_between(timestamptz, timestamptz) from public, anon;
grant execute on function public.working_days_between(timestamptz, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Cảnh báo lead cho leader / admin
--    SECURITY INVOKER: RLS của customers áp dụng, leader chỉ thấy khách trong nhóm.
--    Chỉ trả id, không trả tên/SĐT; frontend tự lấy thông tin khách (lại qua RLS).
--    p_as_of: mốc tính (mặc định bây giờ), dùng cho test và xem lại.
-- ---------------------------------------------------------------------------
create or replace function public.lead_alerts(
  p_as_of timestamptz default now(),
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  customer_id uuid,
  owner_id uuid,
  alert_type text,
  since timestamptz,
  working_days integer
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not public.has_any_role(array['admin', 'sale_leader']::public.app_role[]) then
    raise exception 'Chỉ leader hoặc admin mới xem được cảnh báo lead' using errcode = '42501';
  end if;

  return query
  with base as (
    select
      c.id,
      c.owner_id,
      c.consult_status,
      coalesce(c.assigned_at, c.created_at) as assigned,
      c.last_activity_at
    from public.customers c
    where c.deleted_at is null
      and c.owner_id is not null
      and c.consult_status not in ('chot', 'khong_tiem_nang')
  ),
  classified as (
    select
      b.id,
      b.owner_id,
      case
        when b.consult_status = 'moi'
             and (b.last_activity_at is null or b.last_activity_at < b.assigned)
          then 'chua_lien_he'
        else 'cham_soc_cham'
      end as kind,
      case
        when b.last_activity_at is not null and b.last_activity_at > b.assigned then b.last_activity_at
        else b.assigned
      end as since_at
    from base b
  ),
  measured as (
    select x.*, public.working_days_between(x.since_at, p_as_of) as wd
    from classified x
  )
  select m.id, m.owner_id, m.kind, m.since_at, m.wd
  from measured m
  where (m.kind = 'chua_lien_he' and m.wd >= 3)
     or (m.kind = 'cham_soc_cham' and m.wd >= 7)
  order by m.wd desc, m.id
  limit least(greatest(coalesce(p_limit, 100), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke execute on function public.lead_alerts(timestamptz, integer, integer) from public, anon;
grant execute on function public.lead_alerts(timestamptz, integer, integer) to authenticated;
