# Chạy CRM NetViet trên máy local

Tài liệu cho người phát triển. Mọi thứ ở đây chỉ dùng **dữ liệu giả** trên Supabase local (Docker).

## Chuẩn bị

1. Cài Node.js (LTS) và Docker Desktop. Dữ liệu Docker nên để ở ổ D (Docker Desktop → Settings → Resources → Advanced → Disk image location).
2. Mở Docker Desktop trước mỗi lần làm việc.
3. Trong thư mục dự án:

```powershell
npm.cmd install
npx.cmd supabase start      # lần đầu tải image, mất vài phút
npx.cmd supabase db reset   # áp migration + seed.sql (dữ liệu giả)
```

## Tạo file `.env.local` (chỉ làm 1 lần)

1. Chạy `npx.cmd supabase status`, tìm 2 dòng **API URL** và **anon key** (hoặc **Publishable key**).
2. Sao chép `.env.example` thành `.env.local` và điền 2 giá trị đó.
3. **Không** dùng `service_role key` / `Secret key` trong file này. Ứng dụng sẽ báo lỗi và không chạy nếu gặp key bí mật.

`.env.local` đã nằm trong `.gitignore`, không bao giờ commit.

## Tài khoản test (chỉ có ở local)

Mật khẩu chung: **`CrmLocal2026`**. Không dùng các tài khoản / mật khẩu này trên staging hoặc production.

| Email | Vai trò | Ghi chú |
|---|---|---|
| `admin@crm.local` | admin | Quản lý tài khoản, phân quyền |
| `director@crm.local` | director | Xem tất cả, không sửa |
| `leader@crm.local` | sale_leader | Leader nhóm "Sale chung" |
| `sale1@crm.local` | sale | Thành viên nhóm "Sale chung" |
| `sale2@crm.local` | sale | Thành viên nhóm "Sale chung" |
| `marketing@crm.local` | marketing | Chỉ xem số liệu tổng hợp |
| `sale3@crm.local` | sale | **Bị khóa** (đã nghỉ việc): đăng nhập được nhưng không xem được dữ liệu nào |

Chạy lại `npx.cmd supabase db reset` để đưa dữ liệu về trạng thái ban đầu.

## Các địa chỉ local

| Dịch vụ | Địa chỉ |
|---|---|
| Frontend (`npm.cmd run dev`) | http://127.0.0.1:5173 |
| Supabase Studio (xem database) | http://127.0.0.1:54323 |
| Hộp thư test Mailpit | http://127.0.0.1:54334 |

## Cấu hình đăng nhập (local)

Trong `supabase/config.jsonc`: tắt tự đăng ký, mật khẩu tối thiểu 10 ký tự gồm chữ và số, bật MFA (TOTP).
Sau khi sửa file này phải chạy `npx.cmd supabase stop` rồi `npx.cmd supabase start` thì cấu hình mới có hiệu lực.

## Kiểm tra trước khi commit

```powershell
npx.cmd supabase db reset
npx.cmd supabase test db
npx.cmd supabase db lint --schema public
npm.cmd test
npm.cmd run lint
npm.cmd run build
```
