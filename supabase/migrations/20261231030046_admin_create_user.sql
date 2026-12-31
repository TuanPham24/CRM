-- T1: Admin tạo tài khoản ngay trong web.
-- Luồng: Edge Function admin-create-user (service role) tạo auth user với mật khẩu tạm,
-- rồi gọi admin_setup_new_user BẰNG JWT CỦA ADMIN để gán vai trò, xếp nhóm và ghi nhật ký
-- (nhật ký ghi đúng admin đã thao tác). Người mới phải đổi mật khẩu ở lần đăng nhập đầu.
-- Migration chỉ thêm (additive, idempotent).

alter table public.profiles
  add column if not exists must_change_password boolean not null default false;

-- Gán vai trò + xếp nhóm cho tài khoản vừa tạo (chưa có vai trò). Nguyên tử, chỉ admin.
-- Không tạo admin qua đường này: admin mới vẫn theo runbook-create-admin.md.
create or replace function public.admin_setup_new_user(
  p_user_id uuid,
  p_role public.app_role,
  p_team_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
  v_team uuid := p_team_id;
begin
  if p_role = 'admin' then
    raise exception 'Không tạo tài khoản admin từ trang quản trị';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Không tìm thấy người dùng';
  end if;
  if exists (select 1 from public.user_roles where user_id = p_user_id) then
    raise exception 'Tài khoản này đã có vai trò';
  end if;

  perform public.admin_set_user_role(p_user_id, p_role, 'Tạo tài khoản mới');

  update public.profiles
     set must_change_password = true,
         created_by = coalesce(created_by, v_caller)
   where id = p_user_id;

  if p_role in ('sale', 'sale_leader') then
    if v_team is null then
      select id into v_team from public.teams where name = 'Sale chung';
    end if;
    if v_team is not null then
      perform public.admin_add_team_member(v_team, p_user_id, p_role = 'sale_leader');
    end if;
  elsif p_team_id is not null then
    raise exception 'Chỉ sale hoặc sale_leader mới được xếp vào nhóm';
  end if;
end;
$$;

-- Người dùng tự gỡ cờ "phải đổi mật khẩu" sau khi đã đổi. Chỉ tác động lên chính mình.
create or replace function public.clear_must_change_password()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set must_change_password = false
   where id = (select auth.uid()) and must_change_password;
$$;

revoke execute on function public.admin_setup_new_user(uuid, public.app_role, uuid) from public, anon;
revoke execute on function public.clear_must_change_password() from public, anon;
grant execute on function public.admin_setup_new_user(uuid, public.app_role, uuid) to authenticated;
grant execute on function public.clear_must_change_password() to authenticated;
