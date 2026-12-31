-- T4: Xuất danh sách khách (vùng 🔒 2).
-- - Chỉ admin và ban giám đốc đang hoạt động.
-- - Nhật ký export_logs (ai, lúc nào, bao nhiêu dòng, bộ lọc gì) ghi CÙNG transaction với việc đọc dữ liệu:
--   không thể lấy dữ liệu mà không để lại nhật ký. Nhật ký chỉ được thêm.
-- - Lọc bằng tham số cố định (không ghép chuỗi SQL). Tối đa 10.000 dòng/lần.
-- Trả về một giá trị jsonb (mảng các dòng) để không phụ thuộc max_rows của Data API, không cần nâng max_rows.
-- Migration chỉ thêm (additive, idempotent).

create table if not exists public.export_logs (
  id uuid primary key default gen_random_uuid(),
  row_count integer not null check (row_count >= 0),
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id) on delete restrict
);

create index if not exists export_logs_created_idx on public.export_logs (created_at desc);

drop trigger if exists export_logs_append_only on public.export_logs;
create trigger export_logs_append_only before update or delete on public.export_logs
  for each row execute function public.prevent_update_delete();

alter table public.export_logs enable row level security;
revoke all on public.export_logs from anon, authenticated;
grant select on public.export_logs to authenticated;

drop policy if exists export_logs_select on public.export_logs;
create policy export_logs_select on public.export_logs
  for select to authenticated
  using ((select public.has_any_role(array['admin', 'director']::public.app_role[])));

-- p_filters: {consult_status, source_id, owner ('unassigned' | uuid), created_from (yyyy-MM-dd), created_to}
-- Ngày lọc tính theo giờ Việt Nam.
create or replace function public.export_customers(p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_status public.consult_status;
  v_source uuid;
  v_owner text;
  v_owner_id uuid;
  v_from date;
  v_to date;
  v_count integer;
  v_filters jsonb;
  v_rows jsonb;
  c_limit constant integer := 10000;
begin
  if v_uid is null or not public.has_any_role(array['admin', 'director']::public.app_role[]) then
    raise exception 'Chỉ admin hoặc ban giám đốc mới được xuất dữ liệu khách' using errcode = '42501';
  end if;

  p_filters := coalesce(p_filters, '{}'::jsonb);
  begin
    v_status := nullif(p_filters ->> 'consult_status', '')::public.consult_status;
    v_source := nullif(p_filters ->> 'source_id', '')::uuid;
    v_owner := nullif(p_filters ->> 'owner', '');
    v_owner_id := case when v_owner is null or v_owner = 'unassigned' then null else v_owner::uuid end;
    v_from := nullif(p_filters ->> 'created_from', '')::date;
    v_to := nullif(p_filters ->> 'created_to', '')::date;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'Bộ lọc không hợp lệ';
  end;

  -- Chỉ lưu các khóa đã biết (không lưu nội dung lạ người gọi gửi lên).
  v_filters := jsonb_strip_nulls(jsonb_build_object(
    'consult_status', v_status, 'source_id', v_source, 'owner', v_owner,
    'created_from', v_from, 'created_to', v_to));

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb), count(*)
    into v_rows, v_count
    from (
      select c.full_name, c.phone, c.email, c.company_name, c.job_title, c.province, c.need_summary,
             s.name as source_name, c.campaign, c.consult_status, c.potential_level, p.full_name as owner_name,
             c.collected_at, c.marketing_consent, c.unsubscribed_at, c.created_at
        from public.customers c
        left join public.lead_sources s on s.id = c.source_id
        left join public.profiles p on p.id = c.owner_id
       where c.deleted_at is null
         and (v_status is null or c.consult_status = v_status)
         and (v_source is null or c.source_id = v_source)
         and (v_owner is null
              or (v_owner = 'unassigned' and c.owner_id is null)
              or (v_owner_id is not null and c.owner_id = v_owner_id))
         and (v_from is null or c.created_at >= (v_from::timestamp at time zone 'Asia/Ho_Chi_Minh'))
         and (v_to is null or c.created_at < ((v_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh'))
       order by c.created_at desc
       limit c_limit
    ) x;

  -- Ghi nhật ký trong cùng transaction: lỗi ghi nhật ký thì không trả dữ liệu.
  insert into public.export_logs (row_count, filters, created_by) values (v_count, v_filters, v_uid);
  return v_rows;
end;
$$;

revoke execute on function public.export_customers(jsonb) from public, anon;
grant execute on function public.export_customers(jsonb) to authenticated;
