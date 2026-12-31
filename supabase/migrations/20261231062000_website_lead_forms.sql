-- T1: Nhận lead từ Google Form / Google Sheet (vùng 🔒 4, 1, 5). Chủ dự án duyệt 31/12/2026.
-- - Mỗi form có 1 mã khóa bí mật (admin tạo, hiện 1 lần). DB chỉ lưu SHA-256 của mã khóa.
-- - Apps Script trong Google Sheet gửi mỗi câu trả lời mới tới Edge Function website-lead kèm mã khóa;
--   Edge Function băm mã khóa rồi gọi ingest_website_lead bằng service_role.
-- - Khách mới vào KHO (owner_id NULL) để leader phân bổ. Trùng SĐT/email: không sửa khách cũ, chỉ ghi sự kiện.
-- - website_lead_events: nhật ký nhận lead (chỉ thêm), KHÔNG chứa tên/SĐT/email.
-- Migration chỉ thêm (additive, idempotent).

create table if not exists public.lead_forms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  source_id uuid not null references public.lead_sources (id) on delete restrict,
  campaign text check (char_length(campaign) <= 200),
  -- Form phải có ô "đồng ý" (Luật BVDLCN): bật thì câu trả lời không tick đồng ý bị từ chối.
  require_consent boolean not null default true,
  consent_text_version text check (char_length(consent_text_version) <= 100),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  -- 4 ký tự cuối của mã khóa để admin nhận ra (không đủ để đoán mã).
  key_hint text not null check (char_length(key_hint) = 4),
  is_active boolean not null default true,
  received_count integer not null default 0 check (received_count >= 0),
  last_received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

create table if not exists public.website_lead_events (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.lead_forms (id) on delete restrict,
  status text not null check (status in ('inserted', 'duplicate', 'invalid')),
  error_code text check (char_length(error_code) <= 40),
  customer_id uuid references public.customers (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

create index if not exists website_lead_events_form_idx on public.website_lead_events (form_id, created_at desc);
create index if not exists website_lead_events_customer_idx on public.website_lead_events (customer_id);

drop trigger if exists lead_forms_set_updated_at on public.lead_forms;
create trigger lead_forms_set_updated_at before update on public.lead_forms
  for each row execute function public.set_updated_at();

drop trigger if exists website_lead_events_append_only on public.website_lead_events;
create trigger website_lead_events_append_only before update or delete on public.website_lead_events
  for each row execute function public.prevent_update_delete();

alter table public.lead_forms enable row level security;
alter table public.website_lead_events enable row level security;
revoke all on public.lead_forms, public.website_lead_events from anon, authenticated;
grant select on public.lead_forms, public.website_lead_events to authenticated;

-- Cấu hình form: chỉ admin. Nhật ký nhận lead: admin, ban giám đốc.
drop policy if exists lead_forms_select on public.lead_forms;
create policy lead_forms_select on public.lead_forms
  for select to authenticated using ((select public.is_admin()));

drop policy if exists website_lead_events_select on public.website_lead_events;
create policy website_lead_events_select on public.website_lead_events
  for select to authenticated
  using ((select public.has_any_role(array['admin', 'director']::public.app_role[])));

-- ---------------------------------------------------------------------------
-- Mã khóa: 'lf_' + 64 ký tự hex ngẫu nhiên (2 x gen_random_uuid, ~244 bit). Lưu SHA-256 (hex).
-- ---------------------------------------------------------------------------
create or replace function public.lead_form_new_key()
returns text
language sql
volatile
set search_path = ''
as $$
  select 'lf_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;

create or replace function public.lead_form_key_hash(p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
$$;

revoke execute on function public.lead_form_new_key() from public, anon, authenticated;
revoke execute on function public.lead_form_key_hash(text) from public, anon, authenticated;

create or replace function public.lead_form_check_input(
  p_name text, p_source_id uuid, p_campaign text, p_consent_version text
)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Tên form từ 1 đến 120 ký tự';
  end if;
  if not exists (select 1 from public.lead_sources where id = p_source_id) then
    raise exception 'Nguồn không hợp lệ';
  end if;
  if char_length(coalesce(p_campaign, '')) > 200 then
    raise exception 'Chiến dịch tối đa 200 ký tự';
  end if;
  if char_length(coalesce(p_consent_version, '')) > 100 then
    raise exception 'Phiên bản điều khoản tối đa 100 ký tự';
  end if;
end;
$$;

revoke execute on function public.lead_form_check_input(text, uuid, text, text) from public, anon, authenticated;

-- Admin tạo form. Trả về mã khóa (chỉ lần này).
create or replace function public.admin_create_lead_form(
  p_name text,
  p_source_id uuid,
  p_campaign text default null,
  p_require_consent boolean default true,
  p_consent_text_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
  v_key text := public.lead_form_new_key();
  v_id uuid;
begin
  perform public.lead_form_check_input(p_name, p_source_id, p_campaign, p_consent_text_version);
  insert into public.lead_forms (name, source_id, campaign, require_consent, consent_text_version, key_hash, key_hint, created_by)
  values (btrim(p_name), p_source_id, nullif(btrim(p_campaign), ''), coalesce(p_require_consent, true),
          nullif(btrim(p_consent_text_version), ''), public.lead_form_key_hash(v_key), right(v_key, 4), v_caller)
  returning id into v_id;

  insert into public.audit_log (table_name, record_id, action, changes, created_by)
  values ('lead_forms', v_id, 'insert', jsonb_build_object('name', btrim(p_name), 'source_id', p_source_id), v_caller);
  return jsonb_build_object('id', v_id, 'key', v_key);
end;
$$;

create or replace function public.admin_update_lead_form(
  p_id uuid,
  p_name text,
  p_source_id uuid,
  p_campaign text,
  p_require_consent boolean,
  p_consent_text_version text,
  p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
begin
  perform public.lead_form_check_input(p_name, p_source_id, p_campaign, p_consent_text_version);
  update public.lead_forms
     set name = btrim(p_name), source_id = p_source_id, campaign = nullif(btrim(p_campaign), ''),
         require_consent = coalesce(p_require_consent, true),
         consent_text_version = nullif(btrim(p_consent_text_version), ''),
         is_active = coalesce(p_is_active, is_active)
   where id = p_id;
  if not found then
    raise exception 'Không tìm thấy form';
  end if;
  insert into public.audit_log (table_name, record_id, action, changes, created_by)
  values ('lead_forms', p_id, 'update', jsonb_build_object('is_active', p_is_active, 'source_id', p_source_id), v_caller);
end;
$$;

-- Đổi mã khóa (khi nghi bị lộ). Mã cũ hết hiệu lực ngay. Trả về mã mới (chỉ lần này).
create or replace function public.admin_rotate_lead_form_key(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
  v_key text := public.lead_form_new_key();
begin
  update public.lead_forms set key_hash = public.lead_form_key_hash(v_key), key_hint = right(v_key, 4) where id = p_id;
  if not found then
    raise exception 'Không tìm thấy form';
  end if;
  insert into public.audit_log (table_name, record_id, action, changes, created_by)
  values ('lead_forms', p_id, 'update', jsonb_build_object('rotated_key', true), v_caller);
  return v_key;
end;
$$;

revoke execute on function public.admin_create_lead_form(text, uuid, text, boolean, text) from public, anon;
revoke execute on function public.admin_update_lead_form(uuid, text, uuid, text, boolean, text, boolean) from public, anon;
revoke execute on function public.admin_rotate_lead_form_key(uuid) from public, anon;
grant execute on function public.admin_create_lead_form(text, uuid, text, boolean, text) to authenticated;
grant execute on function public.admin_update_lead_form(uuid, text, uuid, text, boolean, text, boolean) to authenticated;
grant execute on function public.admin_rotate_lead_form_key(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Nhận 1 câu trả lời form (chỉ service_role, gọi từ Edge Function website-lead).
-- Trả về {status: inserted|duplicate|invalid|unknown_form, error?}. Không trả dữ liệu khách.
-- ---------------------------------------------------------------------------
create or replace function public.ingest_website_lead(
  p_key_hash text,
  p_full_name text,
  p_phone text,
  p_email text,
  p_need text default null,
  p_campaign text default null,
  p_consent boolean default false,
  p_marketing_consent boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form public.lead_forms%rowtype;
  v_name text := left(btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')), 120);
  v_phone_raw text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email_raw text := nullif(btrim(coalesce(p_email, '')), '');
  v_phone text := public.normalize_phone(v_phone_raw);
  v_email text := public.normalize_email(v_email_raw);
  v_error text;
  v_id uuid;
  v_status text;
begin
  select * into v_form from public.lead_forms where key_hash = p_key_hash and is_active;
  if not found then
    return jsonb_build_object('status', 'unknown_form');
  end if;

  if v_phone is not null and v_phone !~ '^(0[0-9]{9,10}|\+[0-9]{8,15})$' then
    v_error := 'invalid_phone';
  elsif v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    v_error := 'invalid_email';
  elsif v_phone is null and v_email is null then
    v_error := 'missing_contact';
  elsif v_form.require_consent and not coalesce(p_consent, false) then
    v_error := 'consent_required';
  end if;

  if v_error is not null then
    insert into public.website_lead_events (form_id, status, error_code) values (v_form.id, 'invalid', v_error);
    update public.lead_forms set received_count = received_count + 1, last_received_at = now() where id = v_form.id;
    return jsonb_build_object('status', 'invalid', 'error', v_error);
  end if;

  select c.id into v_id from public.customers c
   where c.deleted_at is null
     and ((v_phone is not null and c.phone_normalized = v_phone) or (v_email is not null and c.email_normalized = v_email))
   order by c.created_at
   limit 1;

  if v_id is not null then
    v_status := 'duplicate';
  else
    begin
      insert into public.customers (full_name, phone, email, source_id, campaign, need_summary, owner_id,
                                    legal_basis, consent_text_version, marketing_consent, consent_at)
      values (
        coalesce(nullif(v_name, ''), 'Khách từ ' || left(v_form.name, 100)),
        v_phone_raw, v_email_raw, v_form.source_id,
        coalesce(nullif(left(btrim(p_campaign), 200), ''), v_form.campaign),
        nullif(left(btrim(p_need), 1000), ''),
        null, 'consent', v_form.consent_text_version,
        coalesce(p_marketing_consent, false),
        case when coalesce(p_marketing_consent, false) then now() end
      )
      returning id into v_id;
      v_status := 'inserted';
    exception when unique_violation then
      -- Hai câu trả lời trùng đến cùng lúc.
      select c.id into v_id from public.customers c
       where c.deleted_at is null
         and ((v_phone is not null and c.phone_normalized = v_phone) or (v_email is not null and c.email_normalized = v_email))
       limit 1;
      v_status := 'duplicate';
    end;
  end if;

  insert into public.website_lead_events (form_id, status, customer_id) values (v_form.id, v_status, v_id);
  update public.lead_forms set received_count = received_count + 1, last_received_at = now() where id = v_form.id;
  return jsonb_build_object('status', v_status);
end;
$$;

revoke execute on function public.ingest_website_lead(text, text, text, text, text, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.ingest_website_lead(text, text, text, text, text, text, boolean, boolean) to service_role;
