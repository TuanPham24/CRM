-- T2: Import khách hàng từ Excel/CSV (vùng 🔒 2).
-- - Chỉ admin và sale_leader. Trình duyệt đọc file, xem trước, rồi gửi theo lô (tối đa 500 dòng/lô).
-- - Không ghi đè: dòng trùng SĐT/email với khách đã có (hoặc trùng trong cùng file) bị bỏ qua, báo "trùng".
-- - Nhật ký: import_jobs (ai, lúc nào, file, bao nhiêu dòng, giao cho ai) + import_job_rows (kết quả từng dòng,
--   KHÔNG lưu tên/SĐT/email) + audit_log của từng khách (trigger sẵn có).
-- Migration chỉ thêm (additive, idempotent).

create table if not exists public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  file_name text not null check (char_length(file_name) between 1 and 255),
  total_rows integer not null check (total_rows between 1 and 5000),
  received_rows integer not null default 0,
  inserted_rows integer not null default 0,
  duplicate_rows integer not null default 0,
  error_rows integer not null default 0,
  default_source_id uuid not null references public.lead_sources (id) on delete restrict,
  -- NULL = đưa vào kho chưa giao.
  owner_id uuid references public.profiles (id) on delete restrict,
  status text not null default 'running' check (status in ('running', 'done')),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id) on delete restrict
);

create index if not exists import_jobs_created_idx on public.import_jobs (created_by, created_at desc);

create table if not exists public.import_job_rows (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.import_jobs (id) on delete restrict,
  row_number integer not null check (row_number >= 1),
  status text not null check (status in ('inserted', 'duplicate', 'error')),
  error_code text check (char_length(error_code) <= 50),
  customer_id uuid references public.customers (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id) on delete restrict,
  unique (job_id, row_number)
);

drop trigger if exists import_jobs_set_updated_at on public.import_jobs;
create trigger import_jobs_set_updated_at before update on public.import_jobs
  for each row execute function public.set_updated_at();

-- Kết quả từng dòng chỉ được thêm.
drop trigger if exists import_job_rows_append_only on public.import_job_rows;
create trigger import_job_rows_append_only before update or delete on public.import_job_rows
  for each row execute function public.prevent_update_delete();

alter table public.import_jobs enable row level security;
alter table public.import_job_rows enable row level security;
revoke all on public.import_jobs, public.import_job_rows from anon, authenticated;
-- Chỉ đọc qua API; ghi qua hàm import_* bên dưới.
grant select on public.import_jobs, public.import_job_rows to authenticated;

-- Xem: người tạo, admin, ban giám đốc.
drop policy if exists import_jobs_select on public.import_jobs;
create policy import_jobs_select on public.import_jobs
  for select to authenticated
  using (
    ((select public.current_app_role()) is not null and created_by = (select auth.uid()))
    or (select public.has_any_role(array['admin', 'director']::public.app_role[]))
  );

drop policy if exists import_job_rows_select on public.import_job_rows;
create policy import_job_rows_select on public.import_job_rows
  for select to authenticated
  using (exists (select 1 from public.import_jobs j where j.id = job_id));

-- ---------------------------------------------------------------------------
-- Kiểm tra quyền import + người được giao. Trả về auth.uid().
-- ---------------------------------------------------------------------------
create or replace function public.assert_import_caller(p_owner_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := public.current_app_role();
begin
  if v_uid is null or v_role is null or v_role not in ('admin', 'sale_leader') then
    raise exception 'Chỉ admin hoặc trưởng nhóm sale mới được import khách' using errcode = '42501';
  end if;
  if p_owner_id is not null then
    if not exists (
      select 1 from public.profiles p join public.user_roles ur on ur.user_id = p.id
      where p.id = p_owner_id and p.is_active and ur.role in ('sale', 'sale_leader')
    ) then
      raise exception 'Người được giao phải là sale hoặc trưởng nhóm đang hoạt động';
    end if;
    if v_role = 'sale_leader' and p_owner_id <> v_uid and not public.is_leader_of(p_owner_id) then
      raise exception 'Chỉ giao được cho bản thân hoặc sale trong nhóm của bạn' using errcode = '42501';
    end if;
  end if;
  return v_uid;
end;
$$;

revoke execute on function public.assert_import_caller(uuid) from public, anon, authenticated;

-- Xem trước: SĐT/email nào đã có khách (chưa xóa). Nhận giá trị thô, tự chuẩn hóa.
-- Chỉ trả về giá trị chuẩn hóa đã tồn tại, không trả thông tin khách.
create or replace function public.import_check_duplicates(p_phones text[], p_emails text[])
returns table (kind text, value text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_import_caller(null);
  if coalesce(cardinality(p_phones), 0) > 5000 or coalesce(cardinality(p_emails), 0) > 5000 then
    raise exception 'Tối đa 5000 dòng mỗi lần import';
  end if;

  return query
    select 'phone'::text, c.phone_normalized
      from public.customers c
     where c.deleted_at is null
       and c.phone_normalized in (select public.normalize_phone(x) from unnest(coalesce(p_phones, '{}')) x)
    union
    select 'email'::text, c.email_normalized
      from public.customers c
     where c.deleted_at is null
       and c.email_normalized in (select public.normalize_email(x) from unnest(coalesce(p_emails, '{}')) x);
end;
$$;

create or replace function public.import_start(
  p_file_name text,
  p_total_rows integer,
  p_default_source_id uuid,
  p_owner_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.assert_import_caller(p_owner_id);
  v_id uuid;
begin
  if not exists (select 1 from public.lead_sources where id = p_default_source_id and is_active) then
    raise exception 'Nguồn khách không hợp lệ';
  end if;
  if p_total_rows is null or p_total_rows < 1 or p_total_rows > 5000 then
    raise exception 'Mỗi lần import từ 1 đến 5000 dòng';
  end if;

  insert into public.import_jobs (file_name, total_rows, default_source_id, owner_id, created_by)
  values (left(btrim(coalesce(p_file_name, '')), 255), p_total_rows, p_default_source_id, p_owner_id, v_uid)
  returning id into v_id;

  insert into public.audit_log (table_name, record_id, action, changes, created_by)
  values ('import_jobs', v_id, 'insert',
          jsonb_build_object('total_rows', p_total_rows, 'owner_id', p_owner_id, 'source_id', p_default_source_id),
          v_uid);
  return v_id;
end;
$$;

-- Ghi một lô. Mỗi phần tử: {row_number, full_name, phone, email, company_name, job_title, province,
-- need_summary, source_id, campaign, collected_at, marketing_consent}.
-- Mỗi dòng chạy trong khối riêng: dòng lỗi/trùng không làm hỏng các dòng khác.
create or replace function public.import_customers_batch(p_job_id uuid, p_rows jsonb)
returns table (row_number integer, status text, error_code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.import_jobs;
  v_uid uuid;
  v_row jsonb;
  v_n integer;
  v_source uuid;
  v_customer uuid;
  v_status text;
  v_code text;
  v_collected timestamptz;
  v_constraint text;
  v_ins integer := 0;
  v_dup integer := 0;
  v_err integer := 0;
begin
  select * into v_job from public.import_jobs where id = p_job_id for update;
  if not found or v_job.created_by is distinct from (select auth.uid()) then
    raise exception 'Không tìm thấy lượt import' using errcode = '42501';
  end if;
  -- Kiểm tra lại quyền (tài khoản có thể vừa bị khóa / đổi vai trò giữa các lô).
  v_uid := public.assert_import_caller(v_job.owner_id);
  if v_job.status <> 'running' then
    raise exception 'Lượt import đã kết thúc';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Mỗi lô tối đa 500 dòng';
  end if;
  if v_job.received_rows + jsonb_array_length(p_rows) > v_job.total_rows then
    raise exception 'Số dòng gửi lên vượt quá số dòng đã khai báo';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_customer := null;
    v_code := null;
    v_n := (v_row ->> 'row_number')::integer;
    if v_n is null or v_n < 1 then
      raise exception 'Thiếu số thứ tự dòng';
    end if;

    begin
      v_source := coalesce(nullif(v_row ->> 'source_id', '')::uuid, v_job.default_source_id);
      if not exists (select 1 from public.lead_sources where id = v_source and is_active) then
        raise exception using errcode = '23514', message = 'invalid_source';
      end if;
      v_collected := least(coalesce(nullif(v_row ->> 'collected_at', '')::timestamptz, now()), now());

      insert into public.customers (
        full_name, phone, email, company_name, job_title, province, need_summary,
        source_id, campaign, collected_at, marketing_consent, owner_id
      ) values (
        btrim(v_row ->> 'full_name'),
        nullif(btrim(v_row ->> 'phone'), ''),
        nullif(btrim(v_row ->> 'email'), ''),
        nullif(btrim(v_row ->> 'company_name'), ''),
        nullif(btrim(v_row ->> 'job_title'), ''),
        nullif(btrim(v_row ->> 'province'), ''),
        nullif(btrim(v_row ->> 'need_summary'), ''),
        v_source,
        nullif(btrim(v_row ->> 'campaign'), ''),
        v_collected,
        coalesce((v_row ->> 'marketing_consent')::boolean, false),
        v_job.owner_id
      )
      returning id into v_customer;
      v_status := 'inserted';
      v_ins := v_ins + 1;
    exception
      when unique_violation then
        v_status := 'duplicate';
        v_dup := v_dup + 1;
      when check_violation or not_null_violation or invalid_text_representation
           or invalid_datetime_format or datetime_field_overflow or string_data_right_truncation then
        get stacked diagnostics v_constraint = constraint_name;
        v_status := 'error';
        v_err := v_err + 1;
        -- Mã lỗi ngắn để giao diện dịch sang tiếng Việt; không chứa dữ liệu khách.
        v_code := case
          when sqlerrm = 'invalid_source' then 'invalid_source'
          when v_constraint = 'customers_contact_required' then 'missing_contact'
          when v_constraint = 'customers_phone_format' then 'invalid_phone'
          when v_constraint = 'customers_email_format' then 'invalid_email'
          when v_constraint = 'customers_full_name_check' or sqlstate = '23502' then 'invalid_name'
          when v_constraint like 'customers_%_check' then 'too_long'
          when sqlstate in ('22007', '22008') then 'invalid_date'
          else 'invalid_' || sqlstate
        end;
    end;

    insert into public.import_job_rows (job_id, row_number, status, error_code, customer_id, created_by)
    values (p_job_id, v_n, v_status, v_code, v_customer, v_uid);

    row_number := v_n;
    status := v_status;
    error_code := v_code;
    return next;
  end loop;

  update public.import_jobs j
     set received_rows = j.received_rows + jsonb_array_length(p_rows),
         inserted_rows = j.inserted_rows + v_ins,
         duplicate_rows = j.duplicate_rows + v_dup,
         error_rows = j.error_rows + v_err
   where j.id = p_job_id;
end;
$$;

create or replace function public.import_finish(p_job_id uuid)
returns public.import_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.import_jobs;
begin
  update public.import_jobs
     set status = 'done', finished_at = now()
   where id = p_job_id and created_by = (select auth.uid()) and status = 'running'
  returning * into v_job;
  if not found then
    raise exception 'Không tìm thấy lượt import đang chạy' using errcode = '42501';
  end if;

  insert into public.audit_log (table_name, record_id, action, changes, created_by)
  values ('import_jobs', p_job_id, 'update',
          jsonb_build_object('received_rows', v_job.received_rows, 'inserted_rows', v_job.inserted_rows,
                             'duplicate_rows', v_job.duplicate_rows, 'error_rows', v_job.error_rows),
          v_job.created_by);
  return v_job;
end;
$$;

revoke execute on function public.import_check_duplicates(text[], text[]) from public, anon;
revoke execute on function public.import_start(text, integer, uuid, uuid) from public, anon;
revoke execute on function public.import_customers_batch(uuid, jsonb) from public, anon;
revoke execute on function public.import_finish(uuid) from public, anon;
grant execute on function public.import_check_duplicates(text[], text[]) to authenticated;
grant execute on function public.import_start(text, integer, uuid, uuid) to authenticated;
grant execute on function public.import_customers_batch(uuid, jsonb) to authenticated;
grant execute on function public.import_finish(uuid) to authenticated;
