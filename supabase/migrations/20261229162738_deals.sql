-- T7: Cơ hội bán hàng (deals), duyệt thắng, ghi nhận doanh số, khóa kỳ (vùng 🔒 1, 🔒 3).
-- Migration chỉ THÊM (idempotent), không sửa/xóa dữ liệu cũ.
--
-- Quy tắc đã chốt (29/12/2026):
--   * Giai đoạn: Mới → Đang tư vấn → Đã gửi báo giá → Đàm phán → (Chờ duyệt) → Thắng / Thua.
--     Sale báo Thắng → "Chờ duyệt" → leader của người phụ trách (hoặc admin) duyệt mới thành Thắng.
--     Leader không tự duyệt deal của chính mình (admin duyệt). Từ chối → về "Đàm phán", bắt buộc lý do.
--     Thua bắt buộc chọn lý do.
--   * Doanh số của deal = giá trị TRƯỚC VAT, SAU chiết khấu: amount = list_amount - discount_amount.
--     VAT lưu riêng: vat_rate_percent (0/5/8/10), vat_amount làm tròn tới đồng (nửa đồng làm tròn lên),
--     total_amount = amount + vat_amount. Tiền VND là bigint.
--   * Ghi doanh số toàn bộ cho người phụ trách deal lúc duyệt Thắng (credited_to, credited_at), không chia.
--     Deal "Chờ duyệt" không chuyển theo khách, nên người báo Thắng là người được ghi số.
--   * Kỳ ghi doanh số (cách C): theo NGÀY KÝ HỢP ĐỒNG (contract_signed_date) do sale nhập khi báo Thắng,
--     leader xác nhận (có thể sửa) khi duyệt. Admin khóa tháng sau khi chốt lương (period_locks):
--     không deal nào được báo Thắng / duyệt / sửa vào tháng đã khóa.
--   * Sau khi Thắng: sale/leader không sửa được; chỉ admin sửa qua hàm có lý do + nhật ký,
--     người được ghi số không đổi. Duyệt Thắng thì khách tự chuyển trạng thái "Chốt".
--   * Chuyển khách: deal đang mở (Mới..Đàm phán) chuyển theo người phụ trách mới.
--   * Không xóa cứng; xóa mềm qua hàm có lý do.

-- ---------------------------------------------------------------------------
-- 1. Kiểu dữ liệu & hàm tiện ích
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.deal_stage as enum
    ('moi', 'dang_tu_van', 'da_bao_gia', 'dam_phan', 'cho_duyet', 'thang', 'thua');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.deal_lost_reason as enum
    ('gia_cao', 'chon_doi_thu', 'het_nhu_cau', 'khong_lien_lac', 'khac');
exception when duplicate_object then null;
end $$;

comment on type public.deal_stage is
  'Giai đoạn deal: Mới, Đang tư vấn, Đã gửi báo giá, Đàm phán, Chờ duyệt, Thắng, Thua';
comment on type public.deal_lost_reason is
  'Lý do thua: Giá cao, Chọn đối thủ, Hết nhu cầu, Không liên lạc được, Khác';

-- Ngày hôm nay theo giờ Việt Nam.
create or replace function public.vn_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

-- Ngày đầu tháng của một ngày.
create or replace function public.month_start(p_date date)
returns date
language sql
immutable
parallel safe
set search_path = ''
as $$
  select date_trunc('month', p_date)::date;
$$;

-- Giai đoạn còn mở (sale được tự chuyển qua lại).
create or replace function public.is_open_deal_stage(p_stage public.deal_stage)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_stage in ('moi', 'dang_tu_van', 'da_bao_gia', 'dam_phan');
$$;

-- Người gọi được làm việc với dữ liệu của người phụ trách p_owner:
-- admin: tất cả; leader: kho, mình, thành viên nhóm; sale: chính mình.
create or replace function public.can_work_on_owner(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case public.current_app_role()
    when 'admin' then true
    when 'sale_leader' then p_owner is null or p_owner = (select auth.uid()) or public.is_leader_of(p_owner)
    when 'sale' then p_owner = (select auth.uid())
    else false
  end;
$$;

-- Người gọi được duyệt deal của p_owner: admin, hoặc leader của p_owner (không phải chính mình).
create or replace function public.can_approve_deal_of(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
    or (p_owner is not null and p_owner <> (select auth.uid()) and public.is_leader_of(p_owner));
$$;

revoke execute on function public.vn_today() from public, anon;
revoke execute on function public.month_start(date) from public, anon;
revoke execute on function public.is_open_deal_stage(public.deal_stage) from public, anon;
revoke execute on function public.can_work_on_owner(uuid) from public, anon;
revoke execute on function public.can_approve_deal_of(uuid) from public, anon;
grant execute on function public.vn_today() to authenticated;
grant execute on function public.month_start(date) to authenticated;
grant execute on function public.is_open_deal_stage(public.deal_stage) to authenticated;
grant execute on function public.can_work_on_owner(uuid) to authenticated;
grant execute on function public.can_approve_deal_of(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Danh mục dịch vụ (admin quản lý)
-- ---------------------------------------------------------------------------
create table if not exists public.deal_services (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]{1,40}$'),
  name text not null unique check (char_length(btrim(name)) between 1 and 100),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

insert into public.deal_services (code, name, sort_order) values
  ('video_ai', 'Video AI', 10),
  ('tvc_ai', 'TVC AI', 20),
  ('combo', 'Combo', 30),
  ('clone_kol', 'Clone KOL', 40),
  ('khac', 'Khác', 90)
on conflict (code) do nothing;

drop trigger if exists deal_services_set_updated_at on public.deal_services;
create trigger deal_services_set_updated_at before update on public.deal_services
  for each row execute function public.set_updated_at();

alter table public.deal_services enable row level security;
revoke all on public.deal_services from anon, authenticated;
grant select on public.deal_services to authenticated;
grant insert (code, name, is_active, sort_order) on public.deal_services to authenticated;
grant update (name, is_active, sort_order) on public.deal_services to authenticated;

drop policy if exists deal_services_select on public.deal_services;
create policy deal_services_select on public.deal_services
  for select to authenticated
  using ((select public.current_app_role()) is not null);

drop policy if exists deal_services_insert_admin on public.deal_services;
create policy deal_services_insert_admin on public.deal_services
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists deal_services_update_admin on public.deal_services;
create policy deal_services_update_admin on public.deal_services
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- 3. Khóa kỳ doanh số (admin khóa tháng sau khi chốt lương)
-- ---------------------------------------------------------------------------
create table if not exists public.period_locks (
  id uuid primary key default gen_random_uuid(),
  period_month date not null unique check (period_month = date_trunc('month', period_month)::date),
  is_locked boolean not null default true,
  locked_at timestamptz,
  locked_by uuid references auth.users (id) on delete restrict,
  unlocked_at timestamptz,
  unlocked_by uuid references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

comment on table public.period_locks is
  'Tháng đã khóa sổ doanh số. Chỉ thay đổi qua lock_period / unlock_period (có lý do, ghi audit_log).';

drop trigger if exists period_locks_set_updated_at on public.period_locks;
create trigger period_locks_set_updated_at before update on public.period_locks
  for each row execute function public.set_updated_at();

alter table public.period_locks enable row level security;
revoke all on public.period_locks from anon, authenticated;
grant select on public.period_locks to authenticated;

drop policy if exists period_locks_select on public.period_locks;
create policy period_locks_select on public.period_locks
  for select to authenticated
  using ((select public.current_app_role()) is not null);

create or replace function public.is_period_locked(p_date date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.period_locks
    where period_month = public.month_start(p_date) and is_locked
  );
$$;

create or replace function public.assert_period_open(p_date date)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.is_period_locked(p_date) then
    raise exception 'Tháng %/% đã khóa sổ doanh số, liên hệ admin',
      lpad(extract(month from p_date)::text, 2, '0'), extract(year from p_date)
      using errcode = '42501';
  end if;
end;
$$;

create or replace function public.lock_period(p_month date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.assert_admin_caller();
  v_month date := public.month_start(p_month);
  v_reason text := btrim(coalesce(p_reason, ''));
  v_id uuid;
begin
  if p_month is null then
    raise exception 'Cần chọn tháng';
  end if;
  if char_length(v_reason) = 0 or char_length(v_reason) > 500 then
    raise exception 'Cần ghi lý do (tối đa 500 ký tự)';
  end if;
  if v_month > public.month_start(public.vn_today()) then
    raise exception 'Không khóa tháng chưa tới';
  end if;
  if public.is_period_locked(v_month) then
    raise exception 'Tháng này đã khóa';
  end if;

  insert into public.period_locks (period_month, is_locked, locked_at, locked_by, created_by)
  values (v_month, true, now(), v_uid, v_uid)
  on conflict (period_month) do update
    set is_locked = true, locked_at = now(), locked_by = v_uid
  returning id into v_id;

  insert into public.audit_log (table_name, record_id, action, changes, reason, created_by)
  values ('period_locks', v_id, 'update',
          jsonb_build_object('period_month', v_month, 'is_locked', jsonb_build_array(false, true)),
          v_reason, v_uid);
end;
$$;

create or replace function public.unlock_period(p_month date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.assert_admin_caller();
  v_month date := public.month_start(p_month);
  v_reason text := btrim(coalesce(p_reason, ''));
  v_id uuid;
begin
  if char_length(v_reason) = 0 or char_length(v_reason) > 500 then
    raise exception 'Cần ghi lý do (tối đa 500 ký tự)';
  end if;

  update public.period_locks
  set is_locked = false, unlocked_at = now(), unlocked_by = v_uid
  where period_month = v_month and is_locked
  returning id into v_id;
  if v_id is null then
    raise exception 'Tháng này chưa khóa';
  end if;

  insert into public.audit_log (table_name, record_id, action, changes, reason, created_by)
  values ('period_locks', v_id, 'update',
          jsonb_build_object('period_month', v_month, 'is_locked', jsonb_build_array(true, false)),
          v_reason, v_uid);
end;
$$;

revoke execute on function public.is_period_locked(date) from public, anon;
revoke execute on function public.assert_period_open(date) from public, anon, authenticated;
revoke execute on function public.lock_period(date, text) from public, anon;
revoke execute on function public.unlock_period(date, text) from public, anon;
grant execute on function public.is_period_locked(date) to authenticated;
grant execute on function public.lock_period(date, text) to authenticated;
grant execute on function public.unlock_period(date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Bảng deals
-- ---------------------------------------------------------------------------
create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  service_id uuid references public.deal_services (id) on delete restrict,

  -- Người phụ trách (đồng bộ theo khách khi deal còn mở). NULL khi khách nằm trong kho.
  owner_id uuid references public.profiles (id) on delete restrict,
  stage public.deal_stage not null default 'moi',
  expected_close_date date,

  -- Giá trị (VND, số nguyên). amount = doanh số (trước VAT, sau chiết khấu).
  list_amount bigint not null default 0 check (list_amount between 0 and 100000000000000),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  vat_rate_percent smallint not null default 10 check (vat_rate_percent in (0, 5, 8, 10)),
  amount bigint generated always as (list_amount - discount_amount) stored,
  vat_amount bigint generated always as
    (((list_amount - discount_amount) * vat_rate_percent + 50) / 100) stored,
  total_amount bigint generated always as
    ((list_amount - discount_amount) + ((list_amount - discount_amount) * vat_rate_percent + 50) / 100) stored,

  -- Báo Thắng / duyệt
  contract_signed_date date,
  submitted_at timestamptz,
  submitted_by uuid references auth.users (id) on delete restrict,
  approved_at timestamptz,
  approved_by uuid references auth.users (id) on delete restrict,
  credited_to uuid references public.profiles (id) on delete restrict,
  credited_at timestamptz,

  -- Thua
  lost_reason public.deal_lost_reason,
  lost_note text check (char_length(lost_note) <= 1000),
  lost_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict,
  updated_by uuid references auth.users (id) on delete restrict,
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete restrict,

  constraint deals_discount_le_list check (discount_amount <= list_amount),
  constraint deals_pending_complete check (
    stage <> 'cho_duyet' or (contract_signed_date is not null and submitted_at is not null and owner_id is not null)
  ),
  constraint deals_won_complete check (
    stage <> 'thang' or (
      contract_signed_date is not null and credited_to is not null and credited_at is not null
      and approved_at is not null and approved_by is not null
    )
  ),
  constraint deals_lost_complete check (stage <> 'thua' or (lost_reason is not null and lost_at is not null))
);

comment on table public.deals is
  'Cơ hội bán hàng. Doanh số = amount (trước VAT, sau chiết khấu), ghi cho credited_to, kỳ = tháng của contract_signed_date.';
comment on column public.deals.amount is 'Doanh số: giá niêm yết - chiết khấu, chưa gồm VAT';
comment on column public.deals.vat_amount is 'Tiền VAT = amount * thuế suất / 100, làm tròn tới đồng (nửa đồng lên)';
comment on column public.deals.contract_signed_date is 'Ngày ký hợp đồng (giờ VN); quyết định tháng ghi doanh số';

create index if not exists deals_customer_idx on public.deals (customer_id) where deleted_at is null;
create index if not exists deals_owner_stage_idx on public.deals (owner_id, stage) where deleted_at is null;
create index if not exists deals_won_idx
  on public.deals (contract_signed_date, credited_to) where stage = 'thang' and deleted_at is null;
create index if not exists deals_credited_idx on public.deals (credited_to) where credited_to is not null;
create index if not exists deals_service_idx on public.deals (service_id);

-- Lịch sử chuyển giai đoạn (chỉ được thêm).
create table if not exists public.deal_stage_history (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete restrict,
  from_stage public.deal_stage,
  to_stage public.deal_stage not null,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

create index if not exists deal_stage_history_deal_idx on public.deal_stage_history (deal_id, created_at);

drop trigger if exists deal_stage_history_append_only on public.deal_stage_history;
create trigger deal_stage_history_append_only before update or delete on public.deal_stage_history
  for each row execute function public.prevent_update_delete();

-- ---------------------------------------------------------------------------
-- 5. Trigger trên deals
-- ---------------------------------------------------------------------------

-- Trước khi thêm: người phụ trách lấy theo khách; chỉ tạo deal ở giai đoạn mở.
create or replace function public.deals_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not public.is_open_deal_stage(new.stage) then
    raise exception 'Deal mới chỉ được ở giai đoạn Mới, Đang tư vấn, Đã gửi báo giá hoặc Đàm phán'
      using errcode = '23514';
  end if;
  select owner_id into new.owner_id from public.customers where id = new.customer_id;
  if v_uid is not null then
    new.created_by := v_uid;
    new.updated_by := v_uid;
  end if;
  return new;
end;
$$;

-- Chặn sửa trực tiếp qua API (role authenticated) với deal đã báo Thắng/chốt/thua,
-- và chặn tự chuyển sang Chờ duyệt/Thắng/Thua (phải dùng hàm). SECURITY INVOKER để
-- current_user phản ánh người gọi: hàm nghiệp vụ (SECURITY DEFINER) chạy dưới quyền chủ hàm.
create or replace function public.deals_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  if current_user in ('authenticated', 'anon') then
    if not public.is_open_deal_stage(old.stage) then
      raise exception 'Deal đang chờ duyệt / đã thắng / đã thua: không sửa trực tiếp được'
        using errcode = '42501';
    end if;
    if not public.is_open_deal_stage(new.stage) then
      raise exception 'Dùng chức năng Báo thắng / Báo thua để chuyển giai đoạn này'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Ghi lịch sử giai đoạn + audit_log (không ghi tên deal hay thông tin khách).
-- clock_timestamp() để thứ tự các bước trong cùng giao dịch vẫn đúng.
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

revoke execute on function public.deals_before_insert() from public, anon, authenticated;
revoke execute on function public.deals_guard_update() from public, anon, authenticated;
revoke execute on function public.deals_after_write() from public, anon, authenticated;

drop trigger if exists deals_before_insert on public.deals;
create trigger deals_before_insert before insert on public.deals
  for each row execute function public.deals_before_insert();

drop trigger if exists deals_guard_update on public.deals;
create trigger deals_guard_update before update on public.deals
  for each row execute function public.deals_guard_update();

drop trigger if exists deals_set_updated_at on public.deals;
create trigger deals_set_updated_at before update on public.deals
  for each row execute function public.set_updated_at();

drop trigger if exists deals_after_write on public.deals;
create trigger deals_after_write after insert or update on public.deals
  for each row execute function public.deals_after_write();

-- ---------------------------------------------------------------------------
-- 6. Quyền bảng + RLS
-- ---------------------------------------------------------------------------
alter table public.deals enable row level security;
alter table public.deal_stage_history enable row level security;

revoke all on public.deals, public.deal_stage_history from anon, authenticated;
grant select on public.deals, public.deal_stage_history to authenticated;
grant insert (customer_id, title, service_id, stage, expected_close_date,
              list_amount, discount_amount, vat_rate_percent) on public.deals to authenticated;
grant update (title, service_id, stage, expected_close_date,
              list_amount, discount_amount, vat_rate_percent) on public.deals to authenticated;

-- Xem: admin tất cả (kể cả xóa mềm); director tất cả chưa xóa; deal của khách mình xem được;
-- deal mình được ghi doanh số (kể cả khi khách đã chuyển đi); leader: deal nhóm mình được ghi số.
drop policy if exists deals_select on public.deals;
create policy deals_select on public.deals
  for select to authenticated
  using (
    (select public.is_admin())
    or (
      deleted_at is null
      and (
        (select public.current_app_role()) = 'director'
        or exists (select 1 from public.customers c where c.id = customer_id)
        or (credited_to = (select auth.uid())
            and (select public.current_app_role()) in ('sale', 'sale_leader'))
        or (credited_to is not null and public.is_leader_of(credited_to))
      )
    )
  );

-- Thêm: sale/leader/admin, cho khách mình xem được, chưa xóa, đã có người phụ trách.
drop policy if exists deals_insert on public.deals;
create policy deals_insert on public.deals
  for insert to authenticated
  with check (
    (select public.has_any_role(array['admin', 'sale_leader', 'sale']::public.app_role[]))
    and exists (
      select 1 from public.customers c
      where c.id = customer_id and c.deleted_at is null and c.owner_id is not null
    )
  );

-- Sửa (chỉ khi deal còn mở — trigger chặn phần còn lại): theo người phụ trách deal.
drop policy if exists deals_update on public.deals;
create policy deals_update on public.deals
  for update to authenticated
  using (deleted_at is null and public.can_work_on_owner(owner_id))
  with check (deleted_at is null and public.can_work_on_owner(owner_id));

drop policy if exists deal_stage_history_select on public.deal_stage_history;
create policy deal_stage_history_select on public.deal_stage_history
  for select to authenticated
  using (exists (select 1 from public.deals d where d.id = deal_id));

-- ---------------------------------------------------------------------------
-- 7. Hàm nghiệp vụ
-- ---------------------------------------------------------------------------

-- Khóa dòng deal chưa xóa; báo "không tìm thấy" nếu không có.
create or replace function public.lock_deal_row(p_deal_id uuid)
returns public.deals
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal_id and deleted_at is null for update;
  if not found then
    raise exception 'Không tìm thấy deal';
  end if;
  return v_deal;
end;
$$;

create or replace function public.require_reason(p_reason text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(coalesce(p_reason, ''));
begin
  if char_length(v) = 0 then
    raise exception 'Cần ghi lý do';
  end if;
  if char_length(v) > 500 then
    raise exception 'Lý do tối đa 500 ký tự';
  end if;
  return v;
end;
$$;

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
  perform public.assert_period_open(p_date);
end;
$$;

revoke execute on function public.lock_deal_row(uuid) from public, anon, authenticated;
revoke execute on function public.require_reason(text) from public, anon, authenticated;
revoke execute on function public.assert_signed_date(date) from public, anon, authenticated;

-- Sale (hoặc leader/admin) báo Thắng: chuyển sang Chờ duyệt kèm ngày ký hợp đồng.
create or replace function public.submit_deal_won(p_deal_id uuid, p_contract_signed_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  if not public.has_any_role(array['admin', 'sale_leader', 'sale']::public.app_role[]) then
    raise exception 'Bạn không có quyền báo thắng deal' using errcode = '42501';
  end if;
  v_deal := public.lock_deal_row(p_deal_id);
  if not public.can_work_on_owner(v_deal.owner_id) then
    raise exception 'Không tìm thấy deal';
  end if;
  if not public.is_open_deal_stage(v_deal.stage) then
    raise exception 'Chỉ báo thắng được deal đang mở';
  end if;
  if v_deal.owner_id is null then
    raise exception 'Deal chưa có người phụ trách';
  end if;
  if v_deal.amount <= 0 then
    raise exception 'Cần nhập giá trị deal trước khi báo thắng';
  end if;
  perform public.assert_signed_date(p_contract_signed_date);

  perform set_config('crm.audit_reason', 'Báo thắng', true);
  update public.deals
  set stage = 'cho_duyet', contract_signed_date = p_contract_signed_date,
      submitted_at = now(), submitted_by = (select auth.uid())
  where id = p_deal_id;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- Leader (của người phụ trách) hoặc admin duyệt: xác nhận / sửa ngày ký, ghi doanh số.
create or replace function public.approve_deal(p_deal_id uuid, p_contract_signed_date date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_date date;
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

  perform set_config('crm.audit_reason', 'Duyệt thắng', true);
  update public.deals
  set stage = 'thang', contract_signed_date = v_date,
      approved_at = now(), approved_by = (select auth.uid()),
      credited_to = v_deal.owner_id, credited_at = now()
  where id = p_deal_id;

  update public.customers
  set consult_status = 'chot'
  where id = v_deal.customer_id and consult_status <> 'chot';
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- Từ chối duyệt: về Đàm phán, bắt buộc lý do.
create or replace function public.reject_deal(p_deal_id uuid, p_reason text)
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
    raise exception 'Chỉ leader hoặc admin mới được từ chối duyệt' using errcode = '42501';
  end if;
  v_reason := public.require_reason(p_reason);
  v_deal := public.lock_deal_row(p_deal_id);
  if not public.can_work_on_owner(v_deal.owner_id) then
    raise exception 'Không tìm thấy deal';
  end if;
  if not public.can_approve_deal_of(v_deal.owner_id) then
    raise exception 'Leader không tự xử lý duyệt deal của chính mình' using errcode = '42501';
  end if;
  if v_deal.stage <> 'cho_duyet' then
    raise exception 'Chỉ từ chối được deal đang chờ duyệt';
  end if;

  perform set_config('crm.audit_reason', v_reason, true);
  update public.deals
  set stage = 'dam_phan', contract_signed_date = null, submitted_at = null, submitted_by = null
  where id = p_deal_id;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- Báo Thua: chọn lý do; "Khác" bắt buộc ghi chú.
create or replace function public.mark_deal_lost(
  p_deal_id uuid,
  p_lost_reason public.deal_lost_reason,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.has_any_role(array['admin', 'sale_leader', 'sale']::public.app_role[]) then
    raise exception 'Bạn không có quyền báo thua deal' using errcode = '42501';
  end if;
  if p_lost_reason is null then
    raise exception 'Cần chọn lý do thua';
  end if;
  if p_lost_reason = 'khac' and v_note is null then
    raise exception 'Lý do "Khác" cần ghi chú';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'Ghi chú tối đa 1000 ký tự';
  end if;
  v_deal := public.lock_deal_row(p_deal_id);
  if not public.can_work_on_owner(v_deal.owner_id) then
    raise exception 'Không tìm thấy deal';
  end if;
  if not public.is_open_deal_stage(v_deal.stage) then
    raise exception 'Chỉ báo thua được deal đang mở';
  end if;

  perform set_config('crm.audit_reason', 'Báo thua: ' || p_lost_reason::text, true);
  update public.deals
  set stage = 'thua', lost_reason = p_lost_reason, lost_note = v_note, lost_at = now()
  where id = p_deal_id;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- Admin sửa deal đã Thắng (giá trị, VAT, ngày ký). Người được ghi số không đổi.
-- Tháng cũ và tháng mới của doanh số đều phải chưa khóa.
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
  perform public.assert_period_open(v_deal.contract_signed_date);
  perform public.assert_signed_date(p_contract_signed_date);
  if coalesce(p_list_amount, 0) - coalesce(p_discount_amount, 0) <= 0 then
    raise exception 'Giá trị deal sau chiết khấu phải lớn hơn 0';
  end if;

  perform set_config('crm.audit_reason', v_reason, true);
  update public.deals
  set list_amount = p_list_amount, discount_amount = p_discount_amount,
      vat_rate_percent = p_vat_rate_percent, contract_signed_date = p_contract_signed_date,
      updated_by = v_uid
  where id = p_deal_id;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- Xóa mềm: leader (deal trong phạm vi, chưa thắng) hoặc admin (deal thắng: tháng chưa khóa).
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
    perform public.assert_period_open(v_deal.contract_signed_date);
  end if;

  perform set_config('crm.audit_reason', v_reason, true);
  update public.deals
  set deleted_at = now(), deleted_by = (select auth.uid())
  where id = p_deal_id;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

revoke execute on function public.submit_deal_won(uuid, date) from public, anon;
revoke execute on function public.approve_deal(uuid, date) from public, anon;
revoke execute on function public.reject_deal(uuid, text) from public, anon;
revoke execute on function public.mark_deal_lost(uuid, public.deal_lost_reason, text) from public, anon;
revoke execute on function public.admin_adjust_won_deal(uuid, bigint, bigint, smallint, date, text) from public, anon;
revoke execute on function public.soft_delete_deal(uuid, text) from public, anon;
grant execute on function public.submit_deal_won(uuid, date) to authenticated;
grant execute on function public.approve_deal(uuid, date) to authenticated;
grant execute on function public.reject_deal(uuid, text) to authenticated;
grant execute on function public.mark_deal_lost(uuid, public.deal_lost_reason, text) to authenticated;
grant execute on function public.admin_adjust_won_deal(uuid, bigint, bigint, smallint, date, text) to authenticated;
grant execute on function public.soft_delete_deal(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Chuyển khách: deal đang mở chuyển theo người phụ trách mới (thay hàm nội bộ của T4).
--    Deal Chờ duyệt / Thắng / Thua giữ nguyên người phụ trách.
-- ---------------------------------------------------------------------------
create or replace function public.apply_owner_change(
  p_customer_id uuid,
  p_from uuid,
  p_to uuid,
  p_action text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('crm.audit_reason', p_reason, true);
  update public.customers set owner_id = p_to where id = p_customer_id;
  update public.deals set owner_id = p_to
  where customer_id = p_customer_id
    and deleted_at is null
    and public.is_open_deal_stage(stage)
    and owner_id is distinct from p_to;
  perform set_config('crm.audit_reason', '', true);

  insert into public.ownership_history (customer_id, from_owner_id, to_owner_id, action, reason, created_by)
  values (p_customer_id, p_from, p_to, p_action, p_reason, (select auth.uid()));
end;
$$;

revoke execute on function public.apply_owner_change(uuid, uuid, uuid, text, text) from public, anon, authenticated;
