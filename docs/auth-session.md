# Phiên đăng nhập: access token + refresh token trong cookie HttpOnly (T10)

## Cách hoạt động

```
Trình duyệt (SPA)                    /api/auth (cùng tên miền)              Supabase Auth
─────────────────                    ─────────────────────────              ─────────────
POST /api/auth/login {email, mk} ──► gọi /auth/v1/token?grant_type=password ──►
                                 ◄── body: access_token (JWT 1 giờ), user
                                     Set-Cookie: crm_rt=<refresh token>; HttpOnly; Secure; SameSite=Strict; Path=/api/auth
access token giữ TRONG BỘ NHỚ
supabase-js gửi Authorization: Bearer <access token> ─────────────────────► PostgREST (RLS)

trước khi hết hạn 2 phút / mở lại trang:
POST /api/auth/refresh (cookie tự gửi) ► grant_type=refresh_token ─────────►
                                 ◄── access token mới + cookie mới (refresh token xoay vòng)

POST /api/auth/logout ─────────────► thu hồi phiên (/auth/v1/logout) + xóa cookie
```

| Thành phần | File |
|---|---|
| Handler dùng chung (login / refresh / logout) | `server/auth/handler.ts` |
| Production: Vercel Function | `api/auth/[action].ts` |
| Local: middleware của Vite dev server | `server/auth/vite-plugin.ts` (khai báo trong `vite.config.ts`) |
| Phía trình duyệt: giữ access token, tự làm mới, đồng bộ đăng xuất giữa các tab | `src/lib/auth-session.ts` |
| supabase-js dùng access token qua tùy chọn `accessToken` (không lưu phiên vào localStorage) | `src/lib/supabase.ts` |

## Biện pháp bảo mật

- **Refresh token không bao giờ tới JavaScript:** chỉ có trong cookie `HttpOnly`. Body trả về không có refresh token. XSS không lấy được phiên dài hạn.
- **Access token chỉ ở bộ nhớ**, sống 1 giờ (`jwt_expiry`), mất khi đóng tab. Mở lại trang thì lấy lại bằng cookie.
- **Xoay vòng refresh token** (`enable_refresh_token_rotation`): mỗi lần làm mới, token cũ hết hiệu lực (sau 10 giây cho phép trùng). Supabase phát hiện token bị dùng lại và thu hồi cả phiên.
- **Cookie:** `HttpOnly; Secure (khi HTTPS); SameSite=Strict; Path=/api/auth; Max-Age=7 ngày` (gia hạn mỗi lần làm mới). Cookie chỉ gửi tới `/api/auth`, không gửi kèm request khác.
- **Chống CSRF (3 lớp):**
  1. Chỉ nhận `POST` với `Content-Type: application/json`, nên form HTML từ trang khác không gửi được.
  2. Bắt buộc header `X-CRM-Request: 1`, mà trang khác không đặt được nếu không qua CORS (API không bật CORS).
  3. `Origin` phải trùng tên miền (hoặc nằm trong `AUTH_ALLOWED_ORIGINS`); `Sec-Fetch-Site` phải là `same-origin`.
- **Giới hạn đăng nhập sai:** 5 lần mỗi (IP, email) và 30 lần mỗi IP trong 15 phút, sau đó trả 429.
- **Đăng xuất thật sự:** gọi Supabase thu hồi phiên, không chỉ xóa cookie. Các tab khác đăng xuất theo (BroadcastChannel) và xóa dữ liệu đã cache.
- **Không dùng `service_role`:** API chỉ cần URL và anon key (công khai). `configFromEnv` từ chối `sb_secret_…` và JWT có `role = service_role`.
- **Không log** email, mật khẩu, token; lỗi trả cho client chỉ là mã ngắn (`invalid_credentials`, `rate_limited`…).
- **Header HTTP (vercel.json):** `Content-Security-Policy` (chỉ chạy script cùng tên miền, chỉ kết nối Supabase), `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, `X-Frame-Options: DENY`; `/api/*` có `Cache-Control: no-store`.

## Chạy ở local

`npm.cmd run dev` tự mở `/api/auth/*` trong dev server. API đọc `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (từ `.env.local` hoặc biến môi trường) giống frontend.

## Việc chủ dự án cần làm khi lên staging/production

1. **Biến môi trường Vercel:** không cần thêm biến mới. Function dùng lại `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY`. Có thể đặt riêng `SUPABASE_URL` và `SUPABASE_ANON_KEY` cho server, nhưng **tuyệt đối không** đặt `service_role` key.
2. **Kiểm tra trên Vercel Preview** trước khi merge:
   - Đăng nhập, tải lại trang vẫn giữ đăng nhập, đăng xuất.
   - DevTools → Application → Cookies: `crm_rt` có `HttpOnly`, `Secure`, `SameSite=Strict`.
   - Console không có lỗi CSP.
3. **Giới hạn đăng nhập của Supabase:** mọi lượt đăng nhập giờ đi qua máy chủ Vercel. Supabase có thể tính chung theo IP máy chủ (mặc định 30 lượt / 5 phút). Nếu đầu giờ nhiều người đăng nhập bị lỗi "thử quá nhiều lần", hãy tăng giới hạn *Sign-ins* trong Dashboard → Authentication → Rate Limits.
4. **Khuyến nghị:** Dashboard → Authentication → Sessions: đặt *Time-box* (ví dụ 24 giờ) và *Inactivity timeout* (ví dụ 8 giờ) để phiên tự hết hạn.

## Hạn chế / việc tiếp theo

- **Giới hạn đăng nhập sai nằm trong bộ nhớ của từng instance** Vercel Function, nên không chia sẻ giữa các instance. Muốn giới hạn tuyệt đối cần kho dùng chung (ví dụ Redis/Upstash, cần duyệt thêm dịch vụ).
- **MFA (TOTP)** cho admin/director chưa đi qua API này. Khi bật MFA cần thêm bước `challenge/verify` vào `/api/auth`.
- Đổi mật khẩu / quên mật khẩu: chưa có màn hình, hiện liên hệ admin.
