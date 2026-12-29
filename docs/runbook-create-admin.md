# Runbook: Tạo tài khoản admin đầu tiên (staging / production)

**Người thực hiện: chủ dự án.** Claude không chạy các bước này và không đặt mật khẩu thay.
Làm trên **staging trước**, kiểm tra ổn rồi mới làm trên production.

## Điều kiện

- Migration `20261229085808_auth_roles_teams.sql` đã được áp lên project (`supabase db push` do chủ dự án chạy).
- Có email công ty thật cho admin (không dùng email cá nhân, không dùng `@crm.local`).

## Bước 1: Cấu hình đăng nhập trên Dashboard

Supabase Dashboard → project → **Authentication**:

1. **Sign In / Providers**: tắt **Allow new users to sign up**. Bật **Email**.
2. **Sign In / Providers → Email**: bật **Confirm email**.
3. **Attack Protection** (hoặc **Passwords**): **Minimum password length = 10**, **Password requirements = Letters and digits**. Nên bật **Leaked password protection** nếu gói cước có.
4. **Multi-Factor**: bật **TOTP (App Authenticator)**.
5. **URL Configuration**: **Site URL** = domain Vercel production; thêm domain preview vào **Redirect URLs** (khi đã nối Vercel).

## Bước 2: Tạo tài khoản

Dashboard → **Authentication → Users → Add user → Send invitation** (khuyến nghị: người dùng tự đặt mật khẩu qua email mời)
hoặc **Create new user** (tự đặt mật khẩu mạnh ≥ 10 ký tự, gửi riêng cho người dùng, yêu cầu đổi ngay).

Trigger trong database tự tạo hồ sơ (`profiles`) nhưng **chưa có vai trò**, nên tài khoản chưa xem được gì.

## Bước 3: Gán vai trò admin

Dashboard → **SQL Editor**, thay `admin@congty.vn` bằng email thật rồi chạy:

```sql
begin;

-- Phòng khi tài khoản được tạo trước lúc áp migration: tạo hồ sơ nếu thiếu.
insert into public.profiles (id, email)
select id, email from auth.users where email = 'admin@congty.vn'
on conflict (id) do nothing;

insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'admin@congty.vn'
on conflict (user_id) do update set role = 'admin';

-- Phải thấy đúng 1 dòng, role = admin, is_active = true. Nếu không đúng: chạy "rollback;" thay vì "commit;".
select p.email, ur.role, p.is_active
from public.profiles p join public.user_roles ur on ur.user_id = p.id
where p.email = 'admin@congty.vn';

commit;
```

## Bước 4: Kiểm tra

1. Đăng nhập CRM bằng tài khoản admin vừa tạo.
2. Bật MFA cho tài khoản admin (khi giao diện có chức năng này).
3. Từ đây, các tài khoản khác do admin tạo và phân quyền trong CRM. **Không** gán vai trò bằng SQL nữa, để mọi thay đổi đều có nhật ký.

## Lưu ý

- Hệ thống luôn giữ ít nhất 1 admin: admin không tự gỡ quyền hoặc tự khóa mình được.
- Không lưu vai trò trong `user_metadata` trên Dashboard; hệ thống không đọc chỗ đó.
- Nhân viên nghỉ việc: **khóa** tài khoản, không xóa (xóa bị database chặn để giữ lịch sử).
