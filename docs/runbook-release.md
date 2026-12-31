# Runbook: Đưa CRM lên Supabase + Vercel (staging rồi production)

**Người thực hiện: chủ dự án.** Claude không chạy các bước này (không merge `main`, không `supabase link` / `db push`,
không `vercel`, không đặt biến môi trường, không đặt mật khẩu). Claude chỉ viết runbook và kiểm tra code ở local.

**Khuyến nghị:** làm trọn các bước với project **staging** (dữ liệu giả) và **Vercel Preview** trước, test xong mới làm
production. Production = dữ liệu khách thật.

Thời gian: khoảng 30–45 phút cho mỗi môi trường.

---

## 0. Chuẩn bị

- Tài khoản Supabase, Vercel, GitHub (quyền admin repo).
- Cài Supabase CLI qua `npx` (có sẵn trong repo) và đăng nhập: `npx.cmd supabase login`.
- Máy đang ở nhánh đã kiểm tra: `git checkout feat/giao-dien-deal && git pull`.

## 1. Tạo project Supabase

Dashboard → **New project**:

| Mục | Giá trị |
|---|---|
| Name | `crm-staging` (rồi `crm-production`) |
| Region | **Southeast Asia (Singapore)** |
| Database password | mật khẩu mạnh, lưu vào trình quản lý mật khẩu, **không** gửi qua chat/email |

Ghi lại **Project ref** (chuỗi trong URL `https://supabase.com/dashboard/project/<ref>`).

## 2. Áp migration (schema + RLS)

```powershell
npx.cmd supabase link --project-ref <ref>
npx.cmd supabase db push --remote --dry-run   # xem trước (thiếu --remote là chạy vào DB local)
npx.cmd supabase db push --remote
```

- `db push` chỉ áp file trong `supabase/migrations/` (từ `20261229085808_auth_roles_teams.sql` tới file mới nhất). **Không** dùng `--include-seed`: `seed.sql` là dữ liệu giả cho local.
- Danh mục nguồn khách (`lead_sources`) và dịch vụ (`deal_services`) được tạo sẵn trong migration.

Kiểm tra: Dashboard → **Advisors → Security Advisor** phải có 0 Errors. Các Warning "Signed-In Users Can Execute
SECURITY DEFINER Function" cho hàm của CRM là đúng thiết kế (hàm tự kiểm tra quyền, có test pgTAP); "Leaked Password
Protection" chỉ bật được ở gói Pro.

## 3. Mở schema `reporting` cho API (bắt buộc, làm SAU bước 2)

Dashboard → **Project Settings → Data API → Exposed schemas**: thêm `reporting` (giữ `public`, `graphql_public`).
Nếu thêm trước khi có migration, API sẽ lỗi khởi động.

## 4. Cấu hình Auth

Làm theo **Bước 1** trong `docs/runbook-create-admin.md` (tắt tự đăng ký, mật khẩu tối thiểu 10 ký tự, bật TOTP…), thêm:

- **Authentication → Sessions**: bật *Refresh token rotation* (mặc định bật), *Reuse interval* = 10 giây;
  nên đặt *Time-box* 24 giờ, *Inactivity timeout* 8 giờ.
- **Authentication → Rate Limits**: tăng *Sign-ins / sign-ups* (ví dụ 150 / 5 phút). Lý do: mọi lượt đăng nhập
  đi qua máy chủ Vercel nên Supabase có thể tính chung một IP (xem `docs/auth-session.md`).
- **URL Configuration**: điền sau bước 6 khi đã có domain Vercel.

## 4b. Deploy Edge Functions (làm SAU bước 2)

Các function nằm trong `supabase/functions/`. Supabase tự cấp `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY` cho function, **không** cần `secrets set` cho các biến này.

```powershell
npx.cmd supabase functions deploy admin-create-user --no-verify-jwt
npx.cmd supabase functions deploy export-customers --no-verify-jwt
npx.cmd supabase functions deploy facebook-webhook --no-verify-jwt   # cần secrets, xem docs/runbook-facebook.md
npx.cmd supabase functions deploy website-lead --no-verify-jwt       # Google Form, xem docs/runbook-google-form.md
```

Chạy trong phiên Claude Code thì CLI không hỏi xác nhận được: thêm `--yes` (sau khi đã xem `--dry-run` với `db push`).
**Luôn `db push` trước rồi mới merge PR**: frontend mới đọc bảng/cột mới, merge trước sẽ làm lỗi trang.

`--no-verify-jwt` là đúng thiết kế: function tự kiểm tra người gọi (gọi RPC bằng JWT của người gọi: `is_admin`,
`export_customers`) và cần cho request CORS preflight đi qua. `export-customers` không dùng service role.

## 5. Tạo admin đầu tiên

Theo `docs/runbook-create-admin.md` (Bước 2, 3). Sau đó đăng nhập CRM bằng admin và tạo phần còn lại trên giao diện:

1. CRM → **Quản trị → Người dùng → Tạo tài khoản**: nhập họ tên, email, vai trò (sale, leader, marketing, ban giám
   đốc), nhóm. Hệ thống hiện **mật khẩu tạm một lần**; gửi cho người dùng qua kênh riêng. Lần đăng nhập đầu họ bắt
   buộc đặt mật khẩu mới. Admin mới vẫn tạo theo `runbook-create-admin.md`.
2. Người đã tạo trên Dashboard (nếu có): **Quản trị → Người dùng** → gán vai trò.
3. **Quản trị → Nhóm sale**: nhóm "Sale chung" có sẵn; sale/leader tạo ở bước 1 tự vào nhóm đã chọn.
4. **Quản trị → Ngày nghỉ lễ**: nhập lịch nghỉ lễ, Tết năm nay (seed local không lên production).

## 6. Nối Vercel

### 6.1. Tạo project (một lần)

Vercel → **Add New → Project** → chọn repo GitHub → Framework **Vite** (Build `npm run build`, Output `dist`).

### 6.2. Biến môi trường

Vercel → Project → **Settings → Environment Variables**:

| Tên | Preview | Production |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://<ref-staging>.supabase.co` | `https://<ref-production>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | publishable/anon key của staging | publishable/anon key của production |

- Lấy ở Supabase → **Project Settings → API Keys**: chỉ dùng **publishable** (`sb_publishable_…`) hoặc **anon**.
- **Tuyệt đối không** đặt `service_role` / `sb_secret_…` vào Vercel. API `/api/auth` sẽ từ chối khởi động nếu gặp key bí mật.

### 6.3. Thử trên Preview trước

Mỗi lần push nhánh, Vercel tạo một link Preview (trỏ staging). Mở link của PR #8 và kiểm tra:

1. Đăng nhập, tải lại trang vẫn đăng nhập, đăng xuất.
2. DevTools → **Application → Cookies**: `crm_rt` có `HttpOnly`, `Secure`, `SameSite=Strict`, Path `/api/auth`.
3. DevTools → **Console**: không có lỗi CSP (`Content-Security-Policy`).
4. Đăng nhập từng vai trò (tạo tài khoản test trên staging): sale chỉ thấy khách mình; marketing không thấy menu
   Khách hàng / Deal; leader duyệt được deal; admin vào được Quản trị.
5. Báo cáo → Theo nguồn hiện số liệu (nếu lỗi: kiểm tra lại bước 3).

Nếu `/api/auth/login` trả 500: xem Vercel → Project → **Logs**, thường do thiếu biến môi trường ở môi trường đó.

### 6.4. URL cho Auth

Supabase (từng project) → **Authentication → URL Configuration**:
- **Site URL**: domain production, ví dụ `https://crm-netviet.vercel.app`.
- **Redirect URLs**: thêm `https://*-<team>.vercel.app/**` cho Preview (staging).

## 7. Merge và deploy production

Thứ tự bắt buộc: **migration lên production trước, merge sau** (merge vào `main` = Vercel tự deploy production).

1. Làm bước 1–5 với project production.
2. Merge PR theo thứ tự **#6 → #7 → #8** trên GitHub. Sau khi merge #6, đổi base của #7 sang `main` nếu GitHub chưa tự đổi;
   tương tự #8 sau khi merge #7. (Cách nhanh hơn: đổi base của #8 sang `main` và chỉ merge #8: #8 chứa toàn bộ commit của
   #6, #7; sau đó đóng #6, #7.)
3. Vercel tự build từ `main`. Chờ trạng thái **Ready**, mở domain production, lặp lại các kiểm tra ở 6.3.

## 8. Rollback

- **Frontend:** Vercel → Deployments → chọn bản trước → **Promote to Production**.
- **Database:** migration chỉ thêm (tương thích ngược), frontend cũ vẫn chạy được. Không xóa bảng/cột trên production;
  cần đổi thì báo Claude viết migration mới.

## Sau khi lên production

- Bật **Point-in-Time Recovery** / backup theo gói cước.
- Không dùng tài khoản `@crm.local` trên staging/production.
- Không tải dữ liệu khách thật về máy dev; muốn test với dữ liệu giống thật thì dùng staging.
