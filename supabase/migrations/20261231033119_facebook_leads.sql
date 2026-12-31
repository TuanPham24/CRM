-- T5: Lead từ fanpage công ty (Messenger + Facebook Lead Ads). Vùng 🔒 1, 4, 5.
-- Quyết định của chủ dự án (31/12/2026): fanpage chung của công ty; khách nhắn tin -> vào KHO để leader phân bổ;
-- chỉ lưu đoạn đầu của tin nhắn đầu tiên, không lưu cả hội thoại.
--
-- - social_contacts: người đã nhắn tin vào page (tên Facebook, PSID, đoạn đầu tin nhắn đầu tiên).
--   Khi tin nhắn có SĐT: tự tạo khách trong kho (nguồn Facebook) hoặc nối vào khách đã có (không đổi người phụ trách).
-- - facebook_lead_events: chống ghi trùng lead từ Lead Ads (Facebook có thể gửi lại webhook).
-- - Ghi dữ liệu chỉ qua hàm ingest_* (chỉ service_role, dùng trong Edge Function facebook-webhook) và hàm
--   social_contact_* (leader/admin xử lý). Token page KHÔNG lưu trong DB (là secret của Edge Function).
-- Migration chỉ thêm (additive, idempotent).

create table if not exists public.social_contacts (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'facebook' check (channel in ('facebook')),
  page_id text not null check (char_length(page_id) between 1 and 64),
  -- PSID: mã người dùng riêng theo từng page (không phải id Facebook công khai).
  external_id text not null check (char_length(external_id) between 1 and 64),
  display_name text check (char_length(display_name) <= 120),
  first_message_excerpt text check (char_length(first_message_excerpt) <= 200),
  first_message_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  message_count integer not null default 1 check (message_count >= 0),
  status text not null default 'new' check (status in ('new', 'converted', 'ignored')),
  customer_id uuid references public.customers (id) on delete restrict,
  handled_by uuid references auth.users (id) on delete restrict,
  handled_at timestamptz,
  handled_note text check (char_length(handled_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- NULL: do webhook tạo (không có người đăng nhập).
  created_by uuid references auth.users (id) on delete restrict,
  unique (channel, page_id, external_id),
  constraint social_contacts_converted_has_customer check (status <> 'converted' or customer_id is not null)
);

create index if not exists social_contacts_open_idx
  on public.social_contacts (last_message_at desc) where status = 'new';
create index if not exists social_contacts_customer_idx on public.social_contacts (customer_id);

create table if not exists public.facebook_lead_events (
  id uuid primary key default gen_random_uuid(),
  leadgen_id text not null unique check (char_length(leadgen_id) between 1 and 64),
  page_id text not null check (char_length(page_id) between 1 and 64),
  form_id text check (char_length(form_id) <= 64),
  status text not null check (status in ('inserted', 'duplicate', 'invalid')),
  customer_id uuid references public.customers (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

drop trigger if exists social_contacts_set_updated_at on public.social_contacts;
create trigger social_contacts_set_updated_at before update on public.social_contacts
  for each row execute function public.set_updated_at();

drop trigger if exists facebook_lead_events_append_only on public.facebook_lead_events;
create trigger facebook_lead_events_append_only before update or delete on public.facebook_lead_events
  for each row execute function public.prevent_update_delete();

alter table public.social_contacts enable row level security;
alter table public.facebook_lead_events enable row level security;
revoke all on public.social_contacts, public.facebook_lead_events from anon, authenticated;
grant select on public.social_contacts, public.facebook_lead_events to authenticated;

-- Lead Facebook là "kho": admin, leader xử lý; ban giám đốc chỉ xem. Sale và marketing không xem.
drop policy if exists social_contacts_select on public.social_contacts;
create policy social_contacts_select on public.social_contacts
  for select to authenticated
  using ((select public.has_any_role(array['admin', 'sale_leader', 'director']::public.app_role[])));

drop policy if exists facebook_lead_events_select on public.facebook_lead_events;
create policy facebook_lead_events_select on public.facebook_lead_events
  for select to authenticated
  using ((select public.has_any_role(array['admin', 'director']::public.app_role[])));

-- ---------------------------------------------------------------------------
-- Hàm nội bộ: tạo khách trong kho từ Facebook, hoặc trả về khách đã có cùng SĐT/email.
-- Không đổi người phụ trách của khách đã có.
-- ---------------------------------------------------------------------------
create or replace function public.facebook_upsert_customer(
  p_full_name text,
  p_phone text,
  p_email text,
  p_campaign text,
  p_need text default null
)
returns table (customer_id uuid, created boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source uuid := (select id from public.lead_sources where code = 'facebook');
  v_phone text := public.normalize_phone(p_phone);
  v_email text := public.normalize_email(p_email);
  v_id uuid;
begin
  select c.id into v_id from public.customers c
   where c.deleted_at is null
     and ((v_phone is not null and c.phone_normalized = v_phone)
       or (v_email is not null and c.email_normalized = v_email))
   order by c.created_at
   limit 1;
  if v_id is not null then
    customer_id := v_id;
    created := false;
    return next;
    return;
  end if;

  insert into public.customers (full_name, phone, email, source_id, campaign, need_summary, owner_id, legal_basis)
  values (
    coalesce(nullif(left(btrim(p_full_name), 120), ''), 'Khách Facebook'),
    nullif(btrim(p_phone), ''),
    nullif(btrim(p_email), ''),
    v_source,
    nullif(left(btrim(p_campaign), 200), ''),
    nullif(left(btrim(p_need), 1000), ''),
    null,
    'consent'
  )
  returning id into v_id;
  customer_id := v_id;
  created := true;
  return next;
end;
$$;

revoke execute on function public.facebook_upsert_customer(text, text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Webhook Messenger (chỉ service_role). p_phone: SĐT Edge Function tìm thấy trong tin nhắn (có thể NULL).
-- Trả về needs_name = true khi chưa có tên để Edge Function lấy tên từ Graph API rồi gọi lại set_social_contact_name.
-- ---------------------------------------------------------------------------
create or replace function public.ingest_facebook_message(
  p_page_id text,
  p_psid text,
  p_text text,
  p_sent_at timestamptz,
  p_phone text default null
)
returns table (contact_id uuid, needs_name boolean, customer_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact public.social_contacts;
  v_phone text := public.normalize_phone(p_phone);
  v_sent timestamptz := least(coalesce(p_sent_at, now()), now());
  v_customer uuid;
begin
  if coalesce(p_page_id, '') = '' or coalesce(p_psid, '') = '' then
    raise exception 'Thiếu page_id hoặc PSID';
  end if;
  if v_phone is not null and v_phone !~ '^(0[0-9]{9,10}|\+[0-9]{8,15})$' then
    v_phone := null;
  end if;

  insert into public.social_contacts (page_id, external_id, first_message_excerpt, first_message_at, last_message_at)
  values (p_page_id, p_psid, nullif(left(btrim(coalesce(p_text, '')), 200), ''), v_sent, v_sent)
  on conflict (channel, page_id, external_id) do update
     set last_message_at = greatest(public.social_contacts.last_message_at, excluded.last_message_at),
         message_count = public.social_contacts.message_count + 1,
         first_message_excerpt = coalesce(public.social_contacts.first_message_excerpt, excluded.first_message_excerpt)
  returning * into v_contact;

  -- Có SĐT và chưa nối khách: tạo khách trong kho hoặc nối vào khách đã có.
  if v_phone is not null and v_contact.customer_id is null and v_contact.status <> 'ignored' then
    select u.customer_id into v_customer
      from public.facebook_upsert_customer(v_contact.display_name, v_phone, null, 'Messenger',
                                           v_contact.first_message_excerpt) u;
    update public.social_contacts
       set customer_id = v_customer, status = 'converted', handled_at = now()
     where id = v_contact.id
    returning * into v_contact;
  end if;

  contact_id := v_contact.id;
  needs_name := v_contact.display_name is null;
  customer_id := v_contact.customer_id;
  return next;
end;
$$;

create or replace function public.set_social_contact_name(p_contact_id uuid, p_name text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.social_contacts
     set display_name = nullif(left(btrim(p_name), 120), '')
   where id = p_contact_id and display_name is null;
  -- Khách vừa tạo từ tin nhắn đang mang tên tạm: cập nhật tên thật.
  update public.customers c
     set full_name = left(btrim(p_name), 120)
    from public.social_contacts s
   where s.id = p_contact_id and c.id = s.customer_id and c.full_name = 'Khách Facebook'
     and nullif(btrim(p_name), '') is not null;
$$;

-- Webhook Lead Ads (chỉ service_role). Chống trùng theo leadgen_id.
create or replace function public.ingest_facebook_lead(
  p_leadgen_id text,
  p_page_id text,
  p_form_id text,
  p_full_name text,
  p_phone text,
  p_email text,
  p_campaign text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_customer uuid;
  v_created boolean;
begin
  if exists (select 1 from public.facebook_lead_events where leadgen_id = p_leadgen_id) then
    return 'already_processed';
  end if;

  begin
    select u.customer_id, u.created into v_customer, v_created
      from public.facebook_upsert_customer(p_full_name, p_phone, p_email, p_campaign) u;
    v_status := case when v_created then 'inserted' else 'duplicate' end;
  exception when check_violation or not_null_violation then
    v_status := 'invalid';
    v_customer := null;
  end;

  insert into public.facebook_lead_events (leadgen_id, page_id, form_id, status, customer_id)
  values (p_leadgen_id, p_page_id, nullif(p_form_id, ''), v_status, v_customer);
  return v_status;
end;
$$;

revoke execute on function public.ingest_facebook_message(text, text, text, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.set_social_contact_name(uuid, text) from public, anon, authenticated;
revoke execute on function public.ingest_facebook_lead(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ingest_facebook_message(text, text, text, timestamptz, text) to service_role;
grant execute on function public.set_social_contact_name(uuid, text) to service_role;
grant execute on function public.ingest_facebook_lead(text, text, text, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Leader / admin xử lý lead Facebook chưa có SĐT
-- ---------------------------------------------------------------------------
create or replace function public.assert_social_handler()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     or not public.has_any_role(array['admin', 'sale_leader']::public.app_role[]) then
    raise exception 'Chỉ admin hoặc trưởng nhóm sale mới xử lý lead Facebook' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;

revoke execute on function public.assert_social_handler() from public, anon, authenticated;

-- Tạo khách (vào kho, hoặc giao luôn) từ lead Facebook khi đã có SĐT/email (ví dụ hỏi được qua Messenger).
-- Trùng SĐT/email với khách đã có: nối vào khách đó, không tạo mới, không đổi người phụ trách.
create or replace function public.social_contact_convert(
  p_contact_id uuid,
  p_full_name text,
  p_phone text,
  p_email text,
  p_owner_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.assert_social_handler();
  v_contact public.social_contacts;
  v_customer uuid;
  v_created boolean;
begin
  select * into v_contact from public.social_contacts where id = p_contact_id for update;
  if not found then
    raise exception 'Không tìm thấy lead Facebook';
  end if;
  if v_contact.status <> 'new' then
    raise exception 'Lead này đã được xử lý';
  end if;
  if p_owner_id is not null then
    -- Dùng lại kiểm tra giao khách của import (sale/leader đang hoạt động, leader chỉ giao trong nhóm).
    perform public.assert_import_caller(p_owner_id);
  end if;

  select u.customer_id, u.created into v_customer, v_created
    from public.facebook_upsert_customer(coalesce(nullif(btrim(p_full_name), ''), v_contact.display_name),
                                         p_phone, p_email, 'Messenger', v_contact.first_message_excerpt) u;

  if v_created and p_owner_id is not null then
    perform public.transfer_customer(v_customer, p_owner_id, 'Giao từ lead Facebook');
  end if;

  update public.social_contacts
     set status = 'converted', customer_id = v_customer, handled_by = v_uid, handled_at = now()
   where id = p_contact_id;
  return v_customer;
end;
$$;

create or replace function public.social_contact_ignore(p_contact_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.assert_social_handler();
begin
  update public.social_contacts
     set status = 'ignored', handled_by = v_uid, handled_at = now(),
         handled_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
   where id = p_contact_id and status = 'new';
  if not found then
    raise exception 'Không tìm thấy lead chưa xử lý';
  end if;
end;
$$;

revoke execute on function public.social_contact_convert(uuid, text, text, text, uuid) from public, anon;
revoke execute on function public.social_contact_ignore(uuid, text) from public, anon;
grant execute on function public.social_contact_convert(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.social_contact_ignore(uuid, text) to authenticated;
