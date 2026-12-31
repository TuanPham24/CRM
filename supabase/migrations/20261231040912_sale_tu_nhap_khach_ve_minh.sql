-- Quyết định của chủ dự án (31/12/2026): khách SALE TỰ NHẬP là khách của chính sale đó, mọi nguồn.
-- Lead marketing đổ vào (form/link, fanpage, Lead Ads, import) vẫn vào KHO để leader phân bổ:
-- các luồng đó không đi qua vai trò sale (leader/admin import, webhook ghi bằng service_role).
-- Thay đổi: trigger customers_before_insert + policy customers_insert cho vai trò sale.
-- Rollback: tạo migration mới khôi phục định tuyến theo lead_sources.is_self_sourced.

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
    -- Sale chỉ nhập được khách cho chính mình (không gán hộ người khác, không đẩy vào kho).
    if public.current_app_role() = 'sale' then
      new.owner_id := v_uid;
    end if;
  end if;
  new.assigned_at := case when new.owner_id is not null then now() else null end;
  if new.marketing_consent and new.consent_at is null then
    new.consent_at := now();
  end if;
  return new;
end;
$$;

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
      and owner_id = (select auth.uid())
    )
  );
