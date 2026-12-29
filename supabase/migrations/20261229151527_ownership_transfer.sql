-- T4: Giao / chuyển / thu hồi / trả khách và bàn giao khi nghỉ việc (vùng 🔒 1, 🔒 2).
-- Migration chỉ THÊM (idempotent), không sửa/xóa dữ liệu cũ.
--
-- Quy tắc đã chốt (29/12/2026):
--   * Không ai sửa customers.owner_id trực tiếp; mọi thay đổi đi qua hàm dưới đây,
--     bắt buộc lý do, ghi vào ownership_history (chỉ được thêm) và audit_log.
--   * leader: giao khách từ kho, chuyển giữa thành viên nhóm, thu hồi về kho.
--   * sale: chỉ được TRẢ khách của mình về kho (kèm lý do), không chuyển thẳng cho người khác.
--   * Nghỉ việc: khóa tài khoản (admin_set_user_active) rồi bàn giao toàn bộ khách
--     cho leader/sale khác bằng handover_user_customers.
--   * Người nhận phải đang hoạt động và có vai trò sale hoặc sale_leader.

-- ---------------------------------------------------------------------------
-- 1. Lịch sử chủ sở hữu (chỉ được thêm)
-- ---------------------------------------------------------------------------
create table if not exists public.ownership_history (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  from_owner_id uuid references public.profiles (id) on delete restrict,
  to_owner_id uuid references public.profiles (id) on delete restrict,
  -- Mốc người phụ trách ban đầu nằm ở audit_log (action insert).
  -- assign: giao từ kho; transfer: chuyển giữa người;
  -- recall: leader/admin thu hồi về kho; return: sale tự trả về kho; handover: bàn giao khi nghỉ việc.
  action text not null check (action in ('assign', 'transfer', 'recall', 'return', 'handover')),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict,
  constraint ownership_history_changed check (from_owner_id is distinct from to_owner_id)
);

comment on table public.ownership_history is
  'Lịch sử người phụ trách khách. Bất biến, làm căn cứ khi tranh chấp hoa hồng.';

create index if not exists ownership_history_customer_idx
  on public.ownership_history (customer_id, created_at desc);
create index if not exists ownership_history_from_idx on public.ownership_history (from_owner_id);
create index if not exists ownership_history_to_idx on public.ownership_history (to_owner_id);

drop trigger if exists ownership_history_append_only on public.ownership_history;
create trigger ownership_history_append_only before update or delete on public.ownership_history
  for each row execute function public.prevent_update_delete();

alter table public.ownership_history enable row level security;
revoke all on public.ownership_history from anon, authenticated;
grant select on public.ownership_history to authenticated;

-- Xem lịch sử của những khách mà mình đang xem được (subquery chịu RLS của customers):
-- sale: khách của mình; leader: nhóm + kho; director/admin: tất cả; marketing: không có.
drop policy if exists ownership_history_select on public.ownership_history;
create policy ownership_history_select on public.ownership_history
  for select to authenticated
  using (exists (select 1 from public.customers c where c.id = customer_id));

-- ---------------------------------------------------------------------------
-- 2. Hàm nội bộ (không cấp cho người dùng)
-- ---------------------------------------------------------------------------

-- Người nhận hợp lệ: đang hoạt động và là sale / sale_leader.
create or replace function public.is_assignable_owner(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    where p.id = p_user_id and p.is_active and ur.role in ('sale', 'sale_leader')
  );
$$;

-- Đổi chủ 1 khách đã được khóa dòng; người gọi đã kiểm tra quyền.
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
  perform set_config('crm.audit_reason', '', true);

  insert into public.ownership_history (customer_id, from_owner_id, to_owner_id, action, reason, created_by)
  values (p_customer_id, p_from, p_to, p_action, p_reason, (select auth.uid()));
end;
$$;

revoke execute on function public.is_assignable_owner(uuid) from public, anon, authenticated;
revoke execute on function public.apply_owner_change(uuid, uuid, uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Giao / chuyển / thu hồi / trả 1 khách
--    p_new_owner_id = NULL nghĩa là đưa về kho lead chưa giao.
-- ---------------------------------------------------------------------------
create or replace function public.transfer_customer(
  p_customer_id uuid,
  p_new_owner_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := public.current_app_role();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_old uuid;
  v_action text;
begin
  if v_role is null or v_role not in ('admin', 'sale_leader', 'sale') then
    raise exception 'Bạn không có quyền đổi người phụ trách khách' using errcode = '42501';
  end if;
  if char_length(v_reason) = 0 then
    raise exception 'Cần ghi lý do';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'Lý do tối đa 500 ký tự';
  end if;

  select owner_id into v_old from public.customers
  where id = p_customer_id and deleted_at is null
  for update;
  if not found then
    raise exception 'Không tìm thấy khách';
  end if;

  -- Phạm vi khách: ngoài phạm vi báo như không tìm thấy để không lộ khách của người khác.
  if v_role = 'sale_leader'
     and not (v_old is null or v_old = v_uid or public.is_leader_of(v_old)) then
    raise exception 'Không tìm thấy khách';
  end if;
  if v_role = 'sale' and v_old is distinct from v_uid then
    raise exception 'Không tìm thấy khách';
  end if;

  if p_new_owner_id is not distinct from v_old then
    raise exception 'Khách đang thuộc người này';
  end if;

  -- Người nhận
  if v_role = 'sale' and p_new_owner_id is not null then
    raise exception 'Sale chỉ được trả khách về kho, không chuyển trực tiếp cho người khác'
      using errcode = '42501';
  end if;
  if p_new_owner_id is not null then
    if not public.is_assignable_owner(p_new_owner_id) then
      raise exception 'Người nhận phải là sale hoặc leader đang hoạt động';
    end if;
    if v_role = 'sale_leader'
       and not (p_new_owner_id = v_uid or public.is_leader_of(p_new_owner_id)) then
      raise exception 'Chỉ được giao cho thành viên trong nhóm của bạn' using errcode = '42501';
    end if;
  end if;

  v_action := case
    when v_old is null then 'assign'
    when p_new_owner_id is null and v_role = 'sale' then 'return'
    when p_new_owner_id is null then 'recall'
    else 'transfer'
  end;

  perform public.apply_owner_change(p_customer_id, v_old, p_new_owner_id, v_action, v_reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Bàn giao toàn bộ khách của 1 người (thường là sale nghỉ việc)
--    admin: bất kỳ ai; leader: thành viên nhóm mình, giao cho mình hoặc thành viên nhóm.
--    Trả về số khách đã bàn giao.
-- ---------------------------------------------------------------------------
create or replace function public.handover_user_customers(
  p_from_user_id uuid,
  p_to_user_id uuid,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := public.current_app_role();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_id uuid;
  v_count integer := 0;
begin
  if v_role is null or v_role not in ('admin', 'sale_leader') then
    raise exception 'Chỉ admin hoặc leader mới được bàn giao khách' using errcode = '42501';
  end if;
  if char_length(v_reason) = 0 then
    raise exception 'Cần ghi lý do';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'Lý do tối đa 500 ký tự';
  end if;
  if p_from_user_id is null or p_to_user_id is null then
    raise exception 'Cần chọn người bàn giao và người nhận';
  end if;
  if p_from_user_id = p_to_user_id then
    raise exception 'Người nhận phải khác người bàn giao';
  end if;
  if not public.is_assignable_owner(p_to_user_id) then
    raise exception 'Người nhận phải là sale hoặc leader đang hoạt động';
  end if;
  if v_role = 'sale_leader' and not (
    public.is_leader_of(p_from_user_id)
    and (p_to_user_id = v_uid or public.is_leader_of(p_to_user_id))
  ) then
    raise exception 'Chỉ được bàn giao trong nhóm của bạn' using errcode = '42501';
  end if;

  for v_id in
    select id from public.customers
    where owner_id = p_from_user_id and deleted_at is null
    order by id
    for update
  loop
    perform public.apply_owner_change(v_id, p_from_user_id, p_to_user_id, 'handover', v_reason);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke execute on function public.transfer_customer(uuid, uuid, text) from public, anon;
revoke execute on function public.handover_user_customers(uuid, uuid, text) from public, anon;
grant execute on function public.transfer_customer(uuid, uuid, text) to authenticated;
grant execute on function public.handover_user_customers(uuid, uuid, text) to authenticated;
