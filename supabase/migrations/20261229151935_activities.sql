-- T5: Ghi chú tư vấn & hoạt động chăm sóc khách (vùng 🔒 1, 🔒 5).
-- Migration chỉ THÊM (idempotent), không sửa/xóa dữ liệu cũ.
--
-- Quy tắc đã chốt (29/12/2026):
--   * Lịch sử chăm sóc bất biến: không sửa, không xóa (kể cả admin).
--     Ghi sai thì thêm ghi chú đính chính (corrects_activity_id trỏ về ghi chú cũ).
--   * Ai xem được khách thì xem được hoạt động của khách đó (theo RLS của customers),
--     nên khi khách chuyển sang sale mới, sale mới thấy toàn bộ lịch sử chăm sóc cũ.
--   * Thêm hoạt động: sale (khách của mình), leader (khách trong phạm vi), admin.
--     director chỉ xem; marketing không xem, không thêm.
--   * Mỗi hoạt động mới cập nhật customers.last_activity_at (dùng cho cảnh báo 7 ngày ở T6).

-- ---------------------------------------------------------------------------
-- 1. Kiểu & bảng
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.activity_type as enum
    ('ghi_chu', 'cuoc_goi', 'gap_mat', 'email', 'tin_nhan', 'khac');
exception when duplicate_object then null;
end $$;

comment on type public.activity_type is
  'Loại hoạt động: Ghi chú, Cuộc gọi, Gặp mặt, Email (ghi tay), Tin nhắn (Zalo/SMS), Khác';

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  activity_type public.activity_type not null default 'ghi_chu',
  -- Nội dung tư vấn (dữ liệu cá nhân, vùng 🔒 5): không log, không đưa vào audit_log.
  content text not null check (char_length(btrim(content)) between 1 and 5000),
  -- Thời điểm diễn ra (sale có thể ghi bù cuộc gọi đã xảy ra); không được ở tương lai.
  occurred_at timestamptz not null default now(),
  -- Ghi chú đính chính cho một ghi chú trước đó của cùng khách.
  corrects_activity_id uuid references public.activities (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict,
  constraint activities_not_self_correct check (corrects_activity_id is distinct from id)
);

comment on table public.activities is
  'Lịch sử chăm sóc khách. Bất biến: chỉ được thêm; sai thì thêm ghi chú đính chính.';

create index if not exists activities_customer_idx
  on public.activities (customer_id, occurred_at desc);
create index if not exists activities_created_by_idx
  on public.activities (created_by, created_at desc);
create index if not exists activities_corrects_idx
  on public.activities (corrects_activity_id) where corrects_activity_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Trigger
-- ---------------------------------------------------------------------------
drop trigger if exists activities_append_only on public.activities;
create trigger activities_append_only before update or delete on public.activities
  for each row execute function public.prevent_update_delete();

-- Trước khi thêm: ghi người viết, kiểm tra thời điểm và ghi chú được đính chính.
create or replace function public.activities_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is not null then
    new.created_by := v_uid;
  end if;
  new.created_at := now();
  new.updated_at := new.created_at;
  new.occurred_at := coalesce(new.occurred_at, new.created_at);

  if new.occurred_at > new.created_at + interval '5 minutes' then
    raise exception 'Thời điểm hoạt động không được ở tương lai' using errcode = '23514';
  end if;

  if new.corrects_activity_id is not null and not exists (
    select 1 from public.activities
    where id = new.corrects_activity_id and customer_id = new.customer_id
  ) then
    raise exception 'Ghi chú được đính chính phải thuộc cùng khách' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Sau khi thêm: cập nhật thời điểm chăm sóc gần nhất của khách.
-- Dùng created_at (lúc ghi lên CRM), không dùng occurred_at: mốc này là lần cuối sale cập nhật CRM.
create or replace function public.activities_touch_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.customers
  set last_activity_at = new.created_at
  where id = new.customer_id;
  return null;
end;
$$;

revoke execute on function public.activities_before_insert() from public, anon, authenticated;
revoke execute on function public.activities_touch_customer() from public, anon, authenticated;

drop trigger if exists activities_before_insert on public.activities;
create trigger activities_before_insert before insert on public.activities
  for each row execute function public.activities_before_insert();

drop trigger if exists activities_touch_customer on public.activities;
create trigger activities_touch_customer after insert on public.activities
  for each row execute function public.activities_touch_customer();

-- ---------------------------------------------------------------------------
-- 3. Quyền bảng + RLS
-- Không cấp UPDATE/DELETE. Không cho tự đặt id, created_by, created_at.
-- ---------------------------------------------------------------------------
alter table public.activities enable row level security;

revoke all on public.activities from anon, authenticated;
grant select on public.activities to authenticated;
grant insert (customer_id, activity_type, content, occurred_at, corrects_activity_id)
  on public.activities to authenticated;

-- Xem: hoạt động của những khách mình đang xem được (subquery chịu RLS của customers).
drop policy if exists activities_select on public.activities;
create policy activities_select on public.activities
  for select to authenticated
  using (exists (select 1 from public.customers c where c.id = customer_id));

-- Thêm: admin / leader / sale, với khách mình xem được và chưa bị xóa mềm.
drop policy if exists activities_insert on public.activities;
create policy activities_insert on public.activities
  for insert to authenticated
  with check (
    (select public.has_any_role(array['admin', 'sale_leader', 'sale']::public.app_role[]))
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.deleted_at is null
    )
  );
