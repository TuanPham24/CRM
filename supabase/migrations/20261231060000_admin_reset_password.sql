-- T3: Admin đặt lại mật khẩu cho nhân viên (vùng 🔒 1). Chủ dự án duyệt 31/12/2026.
-- - Chỉ admin đang hoạt động; KHÔNG đặt lại cho tài khoản admin (admin quên mật khẩu: làm theo runbook).
-- - Hàm này chạy TRƯỚC khi Edge Function đổi mật khẩu: kiểm tra quyền, bật cờ phải đổi mật khẩu,
--   thu hồi phiên đăng nhập cũ, ghi nhật ký. Mật khẩu do Edge Function (service_role) đặt, không đi qua DB.
-- Migration chỉ thêm; nới check constraint của role_change_history để có thêm action 'reset_password'.

alter table public.role_change_history drop constraint if exists role_change_history_action_check;
alter table public.role_change_history add constraint role_change_history_action_check check (
  action in ('set_role', 'deactivate', 'reactivate', 'add_to_team', 'remove_from_team', 'create_team', 'reset_password')
);

create or replace function public.admin_prepare_password_reset(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
begin
  if p_user_id = v_caller then
    raise exception 'Tự đổi mật khẩu của mình ở trang đổi mật khẩu, không dùng chức năng này';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Không tìm thấy người dùng';
  end if;
  if exists (select 1 from public.user_roles where user_id = p_user_id and role = 'admin') then
    raise exception 'Không đặt lại mật khẩu cho tài khoản admin từ trang quản trị (làm theo runbook)'
      using errcode = '42501';
  end if;

  update public.profiles set must_change_password = true where id = p_user_id;

  -- Đăng xuất mọi phiên cũ (refresh token hết hiệu lực; access token còn lại tự hết hạn sau tối đa 1 giờ).
  delete from auth.sessions where user_id = p_user_id;

  insert into public.role_change_history (user_id, action, created_by)
  values (p_user_id, 'reset_password', v_caller);
end;
$$;

revoke execute on function public.admin_prepare_password_reset(uuid) from public, anon;
grant execute on function public.admin_prepare_password_reset(uuid) to authenticated;
