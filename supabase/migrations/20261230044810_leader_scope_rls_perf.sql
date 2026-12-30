-- T9: Tăng tốc RLS theo phạm vi leader (vùng 🔒 1, chủ dự án đã duyệt 30/12/2026).
--
-- Vấn đề: các policy gọi public.is_leader_of(owner_id) cho TỪNG DÒNG. Với 5.000 khách,
-- leader tải danh sách mất ~1,25 s (director/sale ~15 ms).
--
-- Cách sửa: hàm public.led_member_ids() trả MẢNG id thành viên các nhóm người gọi làm leader.
-- Policy dùng `owner_id = any ((select public.led_member_ids())::uuid[])`: dạng `(select …)` không phụ
-- thuộc dòng nên Postgres tính MỘT LẦN cho cả truy vấn (InitPlan).
--
-- Không đổi quyền: x thuộc led_member_ids()  <=>  is_leader_of(x)
-- (cùng điều kiện: người gọi có vai trò sale_leader đang hoạt động, là leader của một nhóm có x).
-- Chỉ thay policy SELECT/UPDATE của customers và SELECT của deals (chạy trên nhiều dòng).
-- Các hàm kiểm tra 1 dòng (transfer_customer, can_work_on_owner…) giữ nguyên is_leader_of.
--
-- Rollback: tạo migration mới khôi phục 3 policy theo định nghĩa trong
-- 20261229094049_customers.sql và 20261229162738_deals.sql (không cần đụng dữ liệu).

create or replace function public.led_member_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.current_app_role() = 'sale_leader' then
      coalesce(
        (
          select array_agg(distinct m.user_id)
          from public.team_members l
          join public.team_members m on m.team_id = l.team_id
          where l.user_id = (select auth.uid())
            and l.is_leader
        ),
        '{}'::uuid[]
      )
    else '{}'::uuid[]
  end;
$$;

revoke execute on function public.led_member_ids() from public, anon;
grant execute on function public.led_member_ids() to authenticated;

-- customers: SELECT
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
          and (
            owner_id is null
            or owner_id = (select auth.uid())
            or owner_id = any ((select public.led_member_ids())::uuid[])
          )
        )
        or ((select public.current_app_role()) = 'sale' and owner_id = (select auth.uid()))
      )
    )
  );

-- customers: UPDATE (director không sửa, không sửa khách đã xóa mềm)
drop policy if exists customers_update on public.customers;
create policy customers_update on public.customers
  for update to authenticated
  using (
    deleted_at is null
    and (
      (select public.is_admin())
      or (
        (select public.current_app_role()) = 'sale_leader'
        and (
          owner_id is null
          or owner_id = (select auth.uid())
          or owner_id = any ((select public.led_member_ids())::uuid[])
        )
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
        and (
          owner_id is null
          or owner_id = (select auth.uid())
          or owner_id = any ((select public.led_member_ids())::uuid[])
        )
      )
      or ((select public.current_app_role()) = 'sale' and owner_id = (select auth.uid()))
    )
  );

-- deals: SELECT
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
        or (credited_to is not null and credited_to = any ((select public.led_member_ids())::uuid[]))
      )
    )
  );
