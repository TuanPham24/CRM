-- T2: Giao / chuyển / thu hồi nhiều khách cùng lúc (vùng 🔒 1, 2). Chủ dự án duyệt 31/12/2026.
-- - Chỉ admin, sale_leader. Tối đa 200 khách mỗi lần.
-- - Mỗi khách đi qua transfer_customer có sẵn => cùng kiểm tra quyền/phạm vi, cùng ghi ownership_history.
-- - Khách đã thuộc đúng người nhận thì bỏ qua (không lỗi). Lỗi ở 1 khách => cả lô không đổi gì.
-- - Ghi 1 dòng audit_log cho cả lô (ai, bao nhiêu khách, cho ai, lý do). Không ghi tên/SĐT khách.

create or replace function public.transfer_customers_bulk(
  p_customer_ids uuid[],
  p_new_owner_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.app_role := public.current_app_role();
  v_ids uuid[];
  v_id uuid;
  v_pos integer := 0;
  v_owner uuid;
  v_done integer := 0;
  v_skipped integer := 0;
  v_batch uuid := gen_random_uuid();
begin
  if v_role is null or v_role not in ('admin', 'sale_leader') then
    raise exception 'Chỉ leader hoặc admin được giao khách hàng loạt' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_customer_ids) as x where x is not null;
  if cardinality(v_ids) = 0 then
    raise exception 'Chưa chọn khách nào';
  end if;
  if cardinality(v_ids) > 200 then
    raise exception 'Tối đa 200 khách mỗi lần';
  end if;

  foreach v_id in array v_ids loop
    v_pos := v_pos + 1;
    select owner_id into v_owner from public.customers where id = v_id and deleted_at is null;
    if found and v_owner is not distinct from p_new_owner_id then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    begin
      perform public.transfer_customer(v_id, p_new_owner_id, p_reason);
    exception when others then
      raise exception 'Khách thứ % trong danh sách: %', v_pos, sqlerrm using errcode = sqlstate;
    end;
    v_done := v_done + 1;
  end loop;

  insert into public.audit_log (table_name, record_id, action, changes, reason, created_by)
  values ('customers_bulk_transfer', v_batch, 'update',
          jsonb_build_object('new_owner_id', p_new_owner_id, 'transferred', v_done, 'skipped', v_skipped,
                             'customer_ids', to_jsonb(v_ids)),
          left(btrim(coalesce(p_reason, '')), 500), v_uid);

  return jsonb_build_object('transferred', v_done, 'skipped', v_skipped);
end;
$$;

revoke execute on function public.transfer_customers_bulk(uuid[], uuid, text) from public, anon;
grant execute on function public.transfer_customers_bulk(uuid[], uuid, text) to authenticated;
