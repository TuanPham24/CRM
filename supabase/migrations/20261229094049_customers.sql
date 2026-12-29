-- T3: Khách hàng / lead và phân quyền xem khách (vùng 🔒 1, 🔒 5).
-- Migration chỉ THÊM (idempotent), không sửa/xóa dữ liệu cũ.
--
-- Quy tắc đã chốt (29/12/2026):
--   * sale chỉ thấy khách của mình; leader thấy khách của nhóm + kho lead chưa giao;
--     marketing không thấy dòng nào; director xem tất cả; admin toàn quyền.
--   * Sale tự nhập khách: nguồn "Giới thiệu"/"Tự tìm" -> khách thuộc sale đó;
--     nguồn công ty (hoặc không ghi nguồn) -> tự vào kho leader (owner_id = NULL).
--   * Không ai đổi owner_id trực tiếp (T4 làm qua hàm có nhật ký). Không xóa cứng.
--   * Trùng SĐT/email (đã chuẩn hóa) bị chặn, không tiết lộ khách đang thuộc ai.

-- ---------------------------------------------------------------------------
-- 1. Extension & hàm chuẩn hóa
-- ---------------------------------------------------------------------------
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Bỏ dấu tiếng Việt + chữ thường, dùng cho tìm kiếm (đ -> d).
create or replace function public.vn_unaccent(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_text, '')));
$$;

-- Chuẩn hóa SĐT: bỏ khoảng trắng/dấu chấm/gạch, "+84"/"84" -> "0".
-- Số nước ngoài giữ dạng "+<mã nước><số>". Chuỗi rỗng -> NULL.
-- Phải khớp với src/lib/phone.ts.
create or replace function public.normalize_phone(p_phone text)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  v_plus boolean;
  v_digits text;
begin
  if p_phone is null then
    return null;
  end if;
  v_plus := btrim(p_phone) like '+%';
  v_digits := regexp_replace(p_phone, '[^0-9]', '', 'g');
  if v_digits = '' then
    return null;
  end if;

  if v_plus and v_digits like '84%' then
    v_digits := substr(v_digits, 3);
  elsif v_plus then
    return '+' || v_digits;
  elsif v_digits like '84%' and length(v_digits) = 11 then
    v_digits := substr(v_digits, 3);
  end if;

  if v_digits not like '0%' then
    v_digits := '0' || v_digits;
  end if;
  return v_digits;
end;
$$;

create or replace function public.normalize_email(p_email text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(lower(btrim(coalesce(p_email, ''))), '');
$$;

grant execute on function public.vn_unaccent(text) to authenticated;
grant execute on function public.normalize_phone(text) to authenticated;
grant execute on function public.normalize_email(text) to authenticated;
revoke execute on function public.vn_unaccent(text) from anon;
revoke execute on function public.normalize_phone(text) from anon;
revoke execute on function public.normalize_email(text) from anon;

-- ---------------------------------------------------------------------------
-- 2. Kiểu dữ liệu
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.consult_status as enum
    ('moi', 'da_goi', 'dang_tu_van', 'da_bao_gia', 'hen_lai', 'chot', 'khong_tiem_nang');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.potential_level as enum ('cao', 'trung_binh', 'thap');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.legal_basis as enum ('consent', 'contract');
exception when duplicate_object then null;
end $$;

comment on type public.consult_status is
  'Trạng thái tư vấn: Mới, Đã gọi, Đang tư vấn, Đã báo giá, Hẹn lại, Chốt, Không tiềm năng';

-- ---------------------------------------------------------------------------
-- 3. Nguồn lead (admin quản lý)
-- ---------------------------------------------------------------------------
create table if not exists public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]{1,40}$'),
  name text not null unique check (char_length(btrim(name)) between 1 and 100),
  -- true: khách sale tự tìm, sale nhập thì thuộc về sale. false: lead công ty, vào kho leader.
  is_self_sourced boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

insert into public.lead_sources (code, name, is_self_sourced, sort_order) values
  ('facebook', 'Facebook', false, 10),
  ('tiktok', 'TikTok', false, 20),
  ('website', 'Website / Landing page', false, 30),
  ('zalo', 'Zalo', false, 40),
  ('gioi_thieu', 'Giới thiệu', true, 50),
  ('tu_tim', 'Tự tìm', true, 55),
  ('su_kien', 'Sự kiện', false, 60),
  ('partner', 'Partner / CTV', false, 70),
  ('khac', 'Khác', false, 80)
on conflict (code) do nothing;

drop trigger if exists lead_sources_set_updated_at on public.lead_sources;
create trigger lead_sources_set_updated_at before update on public.lead_sources
  for each row execute function public.set_updated_at();

alter table public.lead_sources enable row level security;
revoke all on public.lead_sources from anon, authenticated;
grant select on public.lead_sources to authenticated;
grant insert (code, name, is_self_sourced, is_active, sort_order) on public.lead_sources to authenticated;
grant update (name, is_self_sourced, is_active, sort_order) on public.lead_sources to authenticated;

drop policy if exists lead_sources_select on public.lead_sources;
create policy lead_sources_select on public.lead_sources
  for select to authenticated
  using ((select public.current_app_role()) is not null);

drop policy if exists lead_sources_insert_admin on public.lead_sources;
create policy lead_sources_insert_admin on public.lead_sources
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists lead_sources_update_admin on public.lead_sources;
create policy lead_sources_update_admin on public.lead_sources
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create or replace function public.is_self_sourced(p_source_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select is_self_sourced from public.lead_sources where id = p_source_id), false);
$$;

revoke execute on function public.is_self_sourced(uuid) from public, anon;
grant execute on function public.is_self_sourced(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Bảng khách hàng
-- ---------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),

  -- Liên hệ (dữ liệu cá nhân, vùng 🔒 5)
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  phone text check (char_length(phone) <= 30),
  phone_normalized text generated always as (public.normalize_phone(phone)) stored,
  email text check (char_length(email) <= 254),
  email_normalized text generated always as (public.normalize_email(email)) stored,
  company_name text check (char_length(company_name) <= 200),
  job_title text check (char_length(job_title) <= 100),
  province text check (char_length(province) <= 100),
  need_summary text check (char_length(need_summary) <= 1000),

  -- Nguồn & căn cứ thu thập (Luật BVDLCN 91/2025)
  source_id uuid references public.lead_sources (id) on delete restrict,
  campaign text check (char_length(campaign) <= 200),
  collected_at timestamptz not null default now(),
  legal_basis public.legal_basis not null default 'consent',
  consent_text_version text check (char_length(consent_text_version) <= 100),
  marketing_consent boolean not null default false,
  consent_at timestamptz,
  unsubscribed_at timestamptz,

  -- Theo dõi tư vấn
  consult_status public.consult_status not null default 'moi',
  potential_level public.potential_level,
  expected_close_date date,

  -- Phụ trách
  owner_id uuid references public.profiles (id) on delete restrict,
  assigned_at timestamptz,
  last_activity_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict,
  updated_by uuid references auth.users (id) on delete restrict,
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete restrict,

  constraint customers_contact_required
    check (phone_normalized is not null or email_normalized is not null),
  constraint customers_phone_format
    check (phone_normalized is null or phone_normalized ~ '^(0[0-9]{9,10}|\+[0-9]{8,15})$'),
  constraint customers_email_format
    check (email_normalized is null or email_normalized ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint customers_consent_time
    check (not marketing_consent or consent_at is not null)
);

comment on table public.customers is
  'Khách hàng / lead. owner_id NULL = kho lead chưa giao (chỉ leader/admin thấy).';

create unique index if not exists customers_phone_unique
  on public.customers (phone_normalized) where deleted_at is null and phone_normalized is not null;
create unique index if not exists customers_email_unique
  on public.customers (email_normalized) where deleted_at is null and email_normalized is not null;
create index if not exists customers_owner_idx
  on public.customers (owner_id, consult_status) where deleted_at is null;
create index if not exists customers_unassigned_idx
  on public.customers (created_at desc) where deleted_at is null and owner_id is null;
create index if not exists customers_name_search_idx
  on public.customers using gin (public.vn_unaccent(full_name) extensions.gin_trgm_ops);
create index if not exists customers_source_idx on public.customers (source_id);

-- ---------------------------------------------------------------------------
-- 5. Nhật ký thay đổi (dùng chung cho các module). KHÔNG lưu tên/SĐT/email.
-- ---------------------------------------------------------------------------
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  table_name text not null,
  record_id uuid not null,
  action text not null check (action in ('insert', 'update', 'soft_delete', 'restore')),
  changes jsonb not null default '{}'::jsonb,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

create index if not exists audit_log_record_idx on public.audit_log (table_name, record_id, created_at desc);

drop trigger if exists audit_log_append_only on public.audit_log;
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function public.prevent_update_delete();

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log
  for select to authenticated
  using ((select public.has_any_role(array['admin', 'director']::public.app_role[])));

-- ---------------------------------------------------------------------------
-- 6. Trigger trên customers
-- ---------------------------------------------------------------------------

-- Trước khi thêm: ghi người tạo; sale nhập thì định tuyến chủ sở hữu theo nguồn.
create or replace function public.customers_before_insert()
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
    new.updated_by := v_uid;
    if public.current_app_role() = 'sale' then
      new.owner_id := case when public.is_self_sourced(new.source_id) then v_uid else null end;
    end if;
  end if;
  new.assigned_at := case when new.owner_id is not null then now() else null end;
  if new.marketing_consent and new.consent_at is null then
    new.consent_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.customers_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  if new.owner_id is distinct from old.owner_id then
    new.assigned_at := case when new.owner_id is not null then now() else null end;
  end if;
  -- Bật đồng ý nhận quảng cáo: ghi thời điểm đồng ý, xóa thời điểm hủy.
  if new.marketing_consent and not old.marketing_consent then
    new.consent_at := coalesce(new.consent_at, now());
    new.unsubscribed_at := null;
  end if;
  -- Tắt đồng ý: ghi thời điểm hủy.
  if not new.marketing_consent and old.marketing_consent then
    new.unsubscribed_at := coalesce(new.unsubscribed_at, now());
  end if;
  return new;
end;
$$;

-- Ghi nhật ký cho các trường không chứa dữ liệu cá nhân.
-- Lý do (nếu có) do hàm nghiệp vụ truyền qua biến phiên crm.audit_reason.
create or replace function public.customers_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes jsonb := '{}'::jsonb;
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_action := 'insert';
    v_changes := jsonb_build_object(
      'owner_id', new.owner_id, 'consult_status', new.consult_status, 'source_id', new.source_id);
  else
    if new.owner_id is distinct from old.owner_id then
      v_changes := v_changes || jsonb_build_object('owner_id', jsonb_build_array(old.owner_id, new.owner_id));
    end if;
    if new.consult_status is distinct from old.consult_status then
      v_changes := v_changes || jsonb_build_object('consult_status', jsonb_build_array(old.consult_status, new.consult_status));
    end if;
    if new.source_id is distinct from old.source_id then
      v_changes := v_changes || jsonb_build_object('source_id', jsonb_build_array(old.source_id, new.source_id));
    end if;
    if new.marketing_consent is distinct from old.marketing_consent then
      v_changes := v_changes || jsonb_build_object('marketing_consent', jsonb_build_array(old.marketing_consent, new.marketing_consent));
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
  end if;

  insert into public.audit_log (table_name, record_id, action, changes, reason, created_by)
  values (
    'customers', new.id, v_action, v_changes,
    nullif(current_setting('crm.audit_reason', true), ''),
    (select auth.uid())
  );
  return null;
end;
$$;

revoke execute on function public.customers_before_insert() from public, anon, authenticated;
revoke execute on function public.customers_before_update() from public, anon, authenticated;
revoke execute on function public.customers_audit() from public, anon, authenticated;

drop trigger if exists customers_before_insert on public.customers;
create trigger customers_before_insert before insert on public.customers
  for each row execute function public.customers_before_insert();

drop trigger if exists customers_before_update on public.customers;
create trigger customers_before_update before update on public.customers
  for each row execute function public.customers_before_update();

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

drop trigger if exists customers_audit on public.customers;
create trigger customers_audit after insert or update on public.customers
  for each row execute function public.customers_audit();

-- ---------------------------------------------------------------------------
-- 7. Quyền bảng + RLS
-- Không cấp DELETE (không xóa cứng). Không cấp sửa owner_id / deleted_at / người tạo.
-- ---------------------------------------------------------------------------
alter table public.customers enable row level security;

revoke all on public.customers from anon, authenticated;
grant select on public.customers to authenticated;
grant insert (
  full_name, phone, email, company_name, job_title, province, need_summary,
  source_id, campaign, collected_at, legal_basis, consent_text_version,
  marketing_consent, consent_at, consult_status, potential_level, expected_close_date,
  owner_id
) on public.customers to authenticated;
grant update (
  full_name, phone, email, company_name, job_title, province, need_summary,
  source_id, campaign, legal_basis, consent_text_version,
  marketing_consent, consult_status, potential_level, expected_close_date
) on public.customers to authenticated;

-- Xem: admin tất cả (kể cả đã xóa mềm); director tất cả chưa xóa;
-- leader: khách của mình, của thành viên nhóm, kho chưa giao; sale: khách của mình.
-- marketing, tài khoản khóa, chưa có vai trò: không có dòng nào.
drop policy if exists customers_select on public.customers;
create policy customers_select on public.customers
  for select to authenticated
  using (
    (select public.is_admin())
    or (
      deleted_at is null
      and (
        (select public.current_app_role()) = 'director'
        or (
          (select public.current_app_role()) = 'sale_leader'
          and (owner_id is null or owner_id = (select auth.uid()) or public.is_leader_of(owner_id))
        )
        or ((select public.current_app_role()) = 'sale' and owner_id = (select auth.uid()))
      )
    )
  );

-- Thêm: sale chỉ thêm khách của mình (nguồn tự tìm) hoặc vào kho (nguồn công ty) — trigger đã định tuyến;
-- leader thêm cho mình, thành viên nhóm hoặc vào kho; admin không giới hạn.
drop policy if exists customers_insert on public.customers;
create policy customers_insert on public.customers
  for insert to authenticated
  with check (
    (select public.is_admin())
    or (
      (select public.current_app_role()) = 'sale_leader'
      and (owner_id is null or owner_id = (select auth.uid()) or public.is_leader_of(owner_id))
    )
    or (
      (select public.current_app_role()) = 'sale'
      and (
        (owner_id = (select auth.uid()) and public.is_self_sourced(source_id))
        or (owner_id is null and not public.is_self_sourced(source_id))
      )
    )
  );

-- Sửa: như quyền xem nhưng director không sửa, và không sửa khách đã xóa mềm.
drop policy if exists customers_update on public.customers;
create policy customers_update on public.customers
  for update to authenticated
  using (
    deleted_at is null
    and (
      (select public.is_admin())
      or (
        (select public.current_app_role()) = 'sale_leader'
        and (owner_id is null or owner_id = (select auth.uid()) or public.is_leader_of(owner_id))
      )
      or ((select public.current_app_role()) = 'sale' and owner_id = (select auth.uid()))
    )
  )
  with check (
    deleted_at is null
    and (
      (select public.is_admin())
      or (
        (select public.current_app_role()) = 'sale_leader'
        and (owner_id is null or owner_id = (select auth.uid()) or public.is_leader_of(owner_id))
      )
      or ((select public.current_app_role()) = 'sale' and owner_id = (select auth.uid()))
    )
  );

-- ---------------------------------------------------------------------------
-- 8. Hàm nghiệp vụ
-- ---------------------------------------------------------------------------

-- Xóa mềm: admin, hoặc leader với khách trong phạm vi của mình.
create or replace function public.soft_delete_customer(p_customer_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := public.current_app_role();
  v_owner uuid;
begin
  if v_role is null or v_role not in ('admin', 'sale_leader') then
    raise exception 'Chỉ admin hoặc leader mới được xóa khách' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Cần ghi lý do xóa khách';
  end if;

  select owner_id into v_owner from public.customers
  where id = p_customer_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Không tìm thấy khách';
  end if;

  if v_role = 'sale_leader'
     and not (v_owner is null or v_owner = v_uid or public.is_leader_of(v_owner)) then
    -- Cùng thông báo với "không tìm thấy" để không lộ khách ngoài phạm vi.
    raise exception 'Không tìm thấy khách';
  end if;

  perform set_config('crm.audit_reason', btrim(p_reason), true);
  update public.customers
  set deleted_at = now(), deleted_by = v_uid
  where id = p_customer_id;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- Khôi phục khách đã xóa mềm: chỉ admin. Bị chặn nếu SĐT/email đã có khách khác dùng.
create or replace function public.restore_customer(p_customer_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Chỉ admin mới được khôi phục khách' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Cần ghi lý do khôi phục';
  end if;

  perform set_config('crm.audit_reason', btrim(p_reason), true);
  update public.customers
  set deleted_at = null, deleted_by = null
  where id = p_customer_id and deleted_at is not null;
  if not found then
    raise exception 'Không tìm thấy khách đã xóa';
  end if;
  perform set_config('crm.audit_reason', '', true);
end;
$$;

-- Tìm khách theo tên (không dấu), SĐT hoặc email. SECURITY INVOKER: RLS áp dụng bình thường.
-- Luôn phân trang, tối đa 100 dòng mỗi lần.
create or replace function public.search_customers(
  p_query text,
  p_limit integer default 50,
  p_offset integer default 0
)
returns setof public.customers
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select
      replace(replace(replace(public.vn_unaccent(btrim(coalesce(p_query, ''))), '\', '\\'), '%', '\%'), '_', '\_') as name_q,
      public.normalize_phone(p_query) as phone_q,
      public.normalize_email(p_query) as email_q
  )
  select c.*
  from public.customers c, q
  where c.deleted_at is null
    and q.name_q <> ''
    and (
      public.vn_unaccent(c.full_name) like '%' || q.name_q || '%'
      or (q.phone_q is not null and length(q.phone_q) >= 4 and c.phone_normalized like q.phone_q || '%')
      or (q.email_q is not null and c.email_normalized = q.email_q)
    )
  order by c.updated_at desc, c.id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.soft_delete_customer(uuid, text) from public, anon;
revoke execute on function public.restore_customer(uuid, text) from public, anon;
revoke execute on function public.search_customers(text, integer, integer) from public, anon;
grant execute on function public.soft_delete_customer(uuid, text) to authenticated;
grant execute on function public.restore_customer(uuid, text) to authenticated;
grant execute on function public.search_customers(text, integer, integer) to authenticated;
