# CLAUDE.md — CRM NetViet

Hướng dẫn bắt buộc cho Claude (và mọi AI agent) khi làm việc trong repo này.
Các quy tắc ở mục **🔒 Vùng cần chủ dự án kiểm duyệt** và **Quy trình làm việc** là bắt buộc, không tự ý bỏ qua kể cả khi task có vẻ nhỏ.

## Tổng quan dự án

Hệ thống CRM nội bộ giúp các phòng ban làm việc với dữ liệu khách hàng: lead, khách hàng, cơ hội/deal, lịch sử chăm sóc (ghi chú, email, cuộc gọi ghi tay), công việc/lịch hẹn, phân bổ khách, báo cáo doanh số. Giai đoạn 1 tập trung cho **Sale**, dữ liệu được thiết kế để mở rộng cho Marketing, CSKH, Kế toán sau này.

### Vai trò & phạm vi dữ liệu

Phân quyền = **vai trò** (được làm gì) + **phạm vi** (thấy dữ liệu của ai): `own` (của mình) → `team` (nhóm) → `department` (phòng ban) → `all` (toàn công ty).

| Vai trò | Giai đoạn | Phạm vi dữ liệu khách (chi tiết) | Số liệu/báo cáo | Việc chính |
|---|---|---|---|---|
| `admin` | 1 | all | all | Quản lý tài khoản, phân quyền, cấu hình pipeline, import/export, xử lý yêu cầu về dữ liệu cá nhân |
| `director` (ban giám đốc) | 1 | all (chỉ xem) | all | Dashboard, báo cáo doanh số; không sửa dữ liệu chăm sóc |
| `sale_leader` | 1 | team (hiện tại = toàn bộ sale, xem dưới) | team | Phân bổ/chuyển/thu hồi khách trong nhóm, duyệt deal, xem doanh số từng sale trong nhóm |
| `sale` | 1 | **own** | **own** | Chỉ thấy khách, deal, hoạt động và số liệu **của chính mình** |
| `marketing` | 1 | **không có** | **tổng hợp, ẩn danh** | Xem số lượng lead theo nguồn/chiến dịch, tỷ lệ chuyển đổi, doanh số theo nguồn. **Không** xem tên, SĐT, email, ghi chú của bất kỳ khách nào |
| `cskh` | 2 | khách đã mua | — | Chăm sóc sau bán, ghi nhận phản hồi/yêu cầu hỗ trợ |
| `accountant` | 2 | deal đã chốt | doanh thu | Xem hợp đồng, xác nhận đã thu tiền (vùng 🔒 3) |

Đã chốt (giai đoạn 1): có `marketing`; đăng nhập bằng **email + mật khẩu**.

Cách thực thi:
- `sale`: RLS trên `customers`, `deals`, `activities`, `tasks` chỉ cho `owner_id = auth.uid()`. Báo cáo của sale cũng lọc theo `owner_id`, không trả số liệu của người khác. Bảng xếp hạng (đã chốt 29/12/2026): sale chỉ thấy thứ hạng của mình ("Bạn đứng thứ X/Y"), không thấy tên hay doanh số người khác.
- `sale_leader`: phạm vi theo nhóm (`teams`). Đã chốt 29/12/2026: giai đoạn đầu chỉ có **1 nhóm chung gồm toàn bộ sale**, nên leader xem được chi tiết khách và doanh số của mọi sale. Khi công ty chia nhóm, admin xếp lại thành viên các nhóm, không cần sửa RLS.
- `marketing`: **không có quyền `SELECT` trên bảng dữ liệu khách**. Chỉ đọc qua view/RPC tổng hợp trong schema `reporting` (đếm theo nguồn, chiến dịch, tháng, trạng thái). Nhóm có dưới 5 khách thì gộp vào "Khác" để tránh suy ra từng người. Lead do marketing import xong là marketing không xem lại được chi tiết.
- Tài khoản do `admin` tạo/mời; **tắt tự đăng ký** (Auth → disable sign-ups). Người dùng không tự đổi vai trò của mình.

### Tài khoản admin

- **Local:** `supabase/seed.sql` tạo sẵn tài khoản giả cho từng vai trò để test (ví dụ `admin@crm.local`, `sale1@crm.local`, `marketing@crm.local`…), mật khẩu chung chỉ dùng ở local, ghi trong `docs/local-dev.md`. Không dùng các tài khoản này trên staging/production.
- **Staging/Production:** tài khoản admin đầu tiên do **chủ dự án tự tạo** theo `docs/runbook-create-admin.md` (tạo user trên Supabase Dashboard với email thật của công ty → chạy 1 câu SQL gán vai trò `admin`). Claude chỉ viết runbook và SQL, không tự chạy, không đặt mật khẩu thay.
- Luôn có ít nhất 1 admin đang hoạt động: function đổi vai trò/khóa tài khoản phải chặn việc gỡ/khóa admin cuối cùng.
- Bắt buộc mật khẩu mạnh (tối thiểu 10 ký tự) trong cấu hình Auth; nên bật MFA (TOTP) cho `admin` và `director`.

### Stack

- **Frontend:** React + Vite + TypeScript (SPA, công cụ nội bộ, không cần SEO).
  - UI: Tailwind CSS + shadcn/ui. Bảng dữ liệu: TanStack Table. Gọi dữ liệu/cache: TanStack Query. Form: React Hook Form + Zod.
- **Supabase** (backend chính):
  - **Postgres** — lưu toàn bộ dữ liệu.
  - **Auth** — đăng nhập email + mật khẩu, tắt tự đăng ký, admin mời người dùng.
  - **Row Level Security (RLS)** — **lớp phân quyền chính**, chạy trong database nên không thể lách qua frontend.
  - **Postgres functions (RPC)** — nghiệp vụ cần tính nguyên tử: chuyển owner, gộp trùng, đổi trạng thái deal kèm audit log.
  - **Edge Functions** (Deno) — việc cần quyền cao hoặc gọi dịch vụ ngoài: import/export, gửi email, webhook nhận lead.
  - **Storage** — file đính kèm (hợp đồng, báo giá), bucket private + policy.
- **Hosting:** Frontend deploy lên **Vercel**, dữ liệu trên **Supabase Cloud**.

### Môi trường & deploy

| Môi trường | Frontend | Supabase | Khi nào |
|---|---|---|---|
| Local | `npm.cmd run dev` | Supabase local (Docker) | Claude và dev làm việc hằng ngày |
| Preview | Vercel Preview (tự tạo cho mỗi PR/nhánh) | Project `staging` (dữ liệu giả) | Review PR, test trước khi merge |
| Production | Vercel Production (từ nhánh `main`) | Project `production` (dữ liệu thật) | Sau khi chủ dự án merge PR |

- Vercel nối GitHub repo: **merge vào `main` = tự deploy production**. Vì vậy không push/merge `main` (xem Bước 9).
- Biến môi trường frontend (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) khai báo trên Vercel theo từng môi trường: Preview trỏ `staging`, Production trỏ `production`. Không đặt secret nào khác vào Vercel cho frontend.
- `vercel.json` cần rewrite mọi đường dẫn về `index.html` (SPA, React Router), và header bảo mật cơ bản (`X-Frame-Options`, `Referrer-Policy`, CSP nếu có).
- Thứ tự release khi có migration: chủ dự án áp migration lên Supabase `production` (`supabase db push`) **trước**, rồi mới merge để Vercel deploy frontend mới. Migration phải tương thích ngược để frontend cũ vẫn chạy trong lúc chuyển.
- Supabase Auth: thêm domain Vercel production (và pattern domain preview) vào **Site URL / Redirect URLs** để link mời, reset mật khẩu, đăng nhập Google hoạt động.

### Cấu trúc thư mục

- `src/` — frontend.
  - `src/features/<module>/` — `customers`, `leads`, `deals`, `activities`, `tasks`, `users`, `reports`, `import-export`. Mỗi module có component, hook truy vấn, test riêng.
  - `src/lib/` — Supabase client, helper dùng chung (chuẩn hóa SĐT, tìm kiếm tiếng Việt, định dạng tiền/ngày).
  - `src/types/database.ts` — type sinh tự động từ schema, **không sửa tay**.
- `supabase/migrations/` — migration SQL (schema, RLS policy, function). Nguồn sự thật duy nhất của schema.
- `supabase/seed.sql` — **dữ liệu giả** cho môi trường local.
- `supabase/functions/` — Edge Functions.
- `supabase/tests/` — test pgTAP cho RLS và function.
- `docs/` — runbook, tài liệu nghiệp vụ (pipeline, quy tắc phân bổ khách, ma trận phân quyền).

## Lệnh thường dùng (Windows: dùng `npm.cmd` / `npx.cmd`)

```powershell
npm.cmd install                         # cài dependencies
npx.cmd supabase start                  # chạy Supabase local (cần Docker Desktop)
npx.cmd supabase db reset               # áp lại migration + seed giả vào DB LOCAL
npm.cmd run typegen                     # sinh lại src/types/database.ts từ DB local
npm.cmd run dev                         # chạy frontend, trỏ vào Supabase local
npm.cmd test                            # test frontend/unit (Vitest)
npx.cmd supabase test db                # test RLS/function (pgTAP)
npm.cmd run lint                        # ESLint + kiểm tra type
npm.cmd run build                       # build production
```

Lưu ý:
- Mọi thay đổi schema phải qua file migration mới: `npx.cmd supabase migration new <ten>`. Không sửa schema bằng Dashboard rồi để lệch với migration.
- Sau khi thêm migration: chạy `db reset` → `typegen` → test.
- `supabase db reset` chỉ chạy trên local. **Không bao giờ** dùng `--linked`, `--db-url` trỏ tới project thật.

---

## 🔒 Vùng cần chủ dự án kiểm duyệt (dữ liệu khách hàng & phân quyền)

Mọi thay đổi chạm vào các vùng dưới đây **phải được chủ dự án duyệt trước khi thực hiện, và duyệt lại trước khi commit**.
Claude chỉ được: đọc, phân tích, đề xuất kế hoạch, viết diff để review. **Không tự ý áp dụng, commit, push hay chạy.**

### 1. Phân quyền: RLS, Auth, quyền sở hữu dữ liệu

Đây là rủi ro lớn nhất của CRM: người dùng xem được khách của người khác, hoặc lấy danh sách khách mang đi.

- Mọi RLS policy, bảng `profiles`/`user_roles`/`teams`, function kiểm tra quyền (`auth.uid()`, `is_admin()`, `can_access_customer()`…).
- Function `SECURITY DEFINER`, Edge Function dùng service role key.
- Logic phân bổ/chuyển khách, thu hồi khách khi nhân viên nghỉ việc.
- Cấu hình Auth (đăng ký, mời người dùng, reset mật khẩu, khóa tài khoản).

Quy tắc bổ sung:
- **Mọi bảng trong schema `public` phải bật RLS** ngay trong migration tạo bảng. Bảng không có policy = không ai đọc được (an toàn mặc định); không bao giờ tạo policy `USING (true)` cho dữ liệu khách.
- Không dựa vào frontend để ẩn dữ liệu. Frontend dùng `anon key` là công khai, ai cũng có thể gọi thẳng API Supabase.
- Function `SECURITY DEFINER` phải đặt `SET search_path = ''`, tự kiểm tra quyền người gọi bên trong, và `REVOKE EXECUTE` khỏi `anon`/`public` nếu không cần.
- Vai trò người dùng lưu trong bảng do admin quản lý (hoặc custom claim), **không** lưu trong `user_metadata` (người dùng tự sửa được).
- Mọi thay đổi RLS phải có test pgTAP cho đủ trường hợp: chưa đăng nhập, `sale` (khách của mình / của người khác), `sale_leader` (trong nhóm / ngoài nhóm), `marketing`, `director`, `admin`.

### 2. Xuất / nhập / thao tác hàng loạt

- Export Excel/CSV, in danh sách, truy vấn trả nhiều dòng.
- Import khách hàng từ Excel/CSV/Google Sheets, gộp trùng.
- Thao tác hàng loạt: chuyển owner, đổi trạng thái, xóa nhiều bản ghi.

Quy tắc bổ sung:
- Export chạy qua Edge Function, kiểm tra vai trò (mặc định chỉ `admin`, `director`), ghi audit log (ai, lúc nào, bao nhiêu dòng, bộ lọc gì).
- Truy vấn danh sách luôn phân trang (`.range()`), giới hạn số dòng tối đa. Cấu hình `max_rows` của Data API không được nâng tùy tiện.
- Import phải có bước xem trước và báo lỗi theo dòng; không ghi đè dữ liệu đã có khi chưa được xác nhận. Gộp trùng phải giữ lịch sử chăm sóc của cả hai bản ghi.
- Xóa khách hàng/deal mặc định là **xóa mềm** (`deleted_at`). Xóa cứng chỉ khi chủ dự án yêu cầu.

### 3. Doanh số, giá trị deal, hoa hồng/KPI, xác nhận thu tiền

- Công thức tính doanh số, giá trị deal, tỷ lệ chốt, hoa hồng/KPI, báo cáo dùng để trả lương/thưởng.
- Quy tắc ghi nhận doanh số khi chuyển khách giữa sale (doanh số tính cho ai).
- Trạng thái thanh toán / xác nhận đã thu tiền (giai đoạn 2, vai trò `accountant`).

Quy tắc bổ sung:
- Không đổi công thức, làm tròn, đơn vị. Tiền VND là số nguyên (`bigint`), không dùng `float`/`real`.
- Thay đổi công thức phải có test với số liệu trước/sau cụ thể.
- Deal đã chốt/đã xác nhận thu tiền thì không cho sale sửa giá trị (chặn bằng RLS/trigger, không chỉ ở UI).

### 4. Gửi email & nhận lead từ bên ngoài

- Gửi email cho khách (từng người hoặc hàng loạt), email thông báo nội bộ.
- Webhook nhận lead từ landing page / form website / Facebook Lead Ads.
- **Không bao giờ** gửi email thật tới khách hàng thật từ máy dev hay trong test. Local dùng Inbucket/Mailpit có sẵn của Supabase local; test phải mock.
- Webhook nhận lead phải xác thực secret/chữ ký, giới hạn tần suất, validate dữ liệu; không nới lỏng kiểm tra.

### 5. Dữ liệu thật & môi trường Supabase thật

- Project Supabase `staging` và `production`: Dashboard, SQL Editor, `supabase link`, `supabase db push`, `supabase functions deploy`, `supabase secrets set`.
- Vercel: project settings, biến môi trường, domain, `vercel` / `vercel --prod` / `vercel env`, promote/rollback deployment.
- File dump/backup (`*.sql`, `*.csv`, `*.xlsx`, `*.json` chứa khách thật).
- Migration trong `supabase/migrations/` (sẽ được áp lên production).

Quy tắc bổ sung:
- **Không bao giờ** kết nối, đọc ghi hay chạy lệnh trên project Supabase staging/production. Claude chỉ làm việc với Supabase local.
- Không chạy import, restore, `DROP`, `TRUNCATE`, `DELETE`/`UPDATE` không có `WHERE` ở bất kỳ đâu khi chưa được cho phép rõ ràng.
- Migration chỉ được **thêm** (additive, `IF NOT EXISTS`, idempotent). Không xóa/đổi tên cột/bảng, không đổi kiểu dữ liệu, không viết lại dữ liệu cũ khi chưa được duyệt. Không sửa migration đã được áp lên production; muốn đổi thì tạo migration mới.
- **Dữ liệu cá nhân của khách hàng** (họ tên, SĐT, email, địa chỉ, CCCD, MST, ghi chú chăm sóc, file đính kèm): không in, log, commit hay gửi ra ngoài. Khi cần dẫn chứng thì che bớt (`0912***678`, `ng***@gmail.com`).
- Log (kể cả log Edge Function) không ghi SĐT/email đầy đủ, không ghi body request chứa thông tin khách.
- Dữ liệu trong `seed.sql` và test phải là dữ liệu giả.
- Không sửa `.env*` (trừ `.env.example` với giá trị giả) và không đọc rồi in nội dung secrets.

### 6. Key bí mật (secrets) — tuyệt đối không đưa ra ngoài

Secrets gồm: **Supabase `service_role` key / secret key**, mật khẩu database và connection string, `SUPABASE_ACCESS_TOKEN` (CLI), JWT secret của project, khóa gửi email (Resend/Brevo/SMTP), secret webhook nhận lead, Facebook app secret, Google OAuth client secret, token Vercel, GitHub secrets.

- **`service_role` key bỏ qua toàn bộ RLS.** Chỉ dùng trong Edge Function (đọc từ biến môi trường), **không bao giờ** đặt trong `src/`, biến `VITE_*`, hay bất kỳ file nào đóng gói vào frontend.
- Frontend chỉ được có `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (publishable key). Key này công khai, nên an toàn hoàn toàn phụ thuộc vào RLS.
- **Không in ra:** khi cần xem `.env`, chỉ xem tên biến hoặc che giá trị (`SUPABASE_SERVICE_ROLE_KEY=<redacted>`). Không `cat`/`echo` nguyên file `.env`.
- **Không hardcode:** không viết key vào source code, test, migration, docs, comment.
- **Không log/trả về:** không `console.log` key, token, header `Authorization`, session/JWT người dùng. Lỗi trả cho client không chứa key, connection string hay stack trace.
- **Không gửi ra dịch vụ bên ngoài:** không dán key hay dữ liệu khách vào web search, công cụ online, issue/PR/comment GitHub, Gmail, tài liệu chia sẻ, artifact, tin nhắn cho agent khác, hay câu trả lời cho người dùng.
- **Không commit:** `.env`, `.env.*` (trừ `.env.example`), `supabase/.env`, `supabase/.temp/`, file key, file log, file backup, file Excel/CSV khách hàng. Trước khi commit, kiểm tra `git diff --cached` không có chuỗi giống key (`eyJhbGci` của JWT, `sb_secret_`, `service_role`, `-----BEGIN`, mật khẩu trong URL) và không có SĐT/email thật.
- **Khi phát hiện key hoặc dữ liệu khách bị lộ:** dừng lại và báo ngay cho chủ dự án. Không tự xóa lịch sử git hay force push. Key đã lộ phải được **thu hồi và tạo key mới (rotate)** trên Supabase Dashboard; xóa khỏi code là chưa đủ.

### Cách xin duyệt

Khi task chạm vào vùng 🔒, dừng lại và báo cho chủ dự án:
1. File/policy/function sẽ sửa và lý do.
2. Ảnh hưởng (vai trò nào xem/sửa được dữ liệu gì sau thay đổi, số liệu doanh số nào thay đổi, có migration không, có rollback được không).
3. Kế hoạch test.
4. Chờ trả lời "đồng ý" rõ ràng rồi mới làm. Sự đồng ý chỉ áp dụng cho đúng thay đổi đó, không áp dụng cho các lần sau.

---

## Quy tắc nghiệp vụ CRM (cần giữ nhất quán)

- **Số điện thoại:** luôn chuẩn hóa trước khi lưu và so sánh (bỏ khoảng trắng/dấu chấm, `+84`/`84` → `0`), làm ở cả DB (function/generated column) lẫn helper frontend. Dùng SĐT chuẩn hóa để phát hiện trùng.
- **Chống trùng:** unique index trên SĐT/email chuẩn hóa (trừ bản ghi đã xóa mềm). Khách đã có owner thì không tự gán cho người khác.
- **Lịch sử chăm sóc là bất biến:** hoạt động không xóa cứng; sửa thì lưu người sửa và thời gian.
- **Audit log:** ghi bằng trigger trong DB (không phụ thuộc frontend) cho thay đổi owner, trạng thái deal, giá trị deal, xóa, export, import.
- **Thời gian:** lưu `timestamptz`, hiển thị theo giờ Việt Nam (`Asia/Ho_Chi_Minh`). Lịch hẹn/nhắc việc tính theo giờ VN.
- **Tìm kiếm tên tiếng Việt:** dùng extension `unaccent` + helper chung để không phân biệt hoa/thường và dấu.

### Ghi nhận doanh số khi chuyển khách (đã chốt 29/12/2026)

- **"Khách chốt với ai thì người đó được ghi số":** doanh số của deal ghi **toàn bộ** cho `owner_id` **tại thời điểm deal chuyển sang "Thắng"**, lưu cố định vào `deals.credited_to` + `credited_at`. Chuyển khách sau khi chốt **không** làm đổi người được tính. Ví dụ: A chốt deal rồi nghỉ việc → deal đó vẫn của A; deal mới sau khi khách chuyển sang B thì tính cho B.
- **Không chia doanh số** theo tỷ lệ (không có bảng `deal_splits`). Người hỗ trợ không được ghi số.
- **Bàn giao khi sale nghỉ việc:** khóa tài khoản (không xóa) → khách chuyển về `sale_leader` → leader giao cho sale mới. Sale mới phụ trách chăm sóc và chốt các deal tiếp theo.
- **Lịch sử chuyển owner bất biến:** bảng `ownership_history` (ai chuyển, từ ai, sang ai, lý do, lúc nào) chỉ được thêm, không sửa/xóa — làm căn cứ khi có tranh chấp hoa hồng.
- Quy tắc trên phải khớp với **quy chế lương thưởng** công ty công bố (Điều 104 Bộ luật Lao động 2019). CRM chỉ ghi nhận số liệu; tỷ lệ hoa hồng và cách trả do quy chế quyết định.

### Theo dõi tư vấn & thu hồi lead (đã chốt 29/12/2026)

- **Trạng thái tư vấn** của khách/lead: `Mới` → `Đã gọi` → `Đang tư vấn` → `Đã báo giá` → `Hẹn lại` → `Chốt` / `Không tiềm năng`.
- Mỗi khách có thêm: **mức tiềm năng** (cao / trung bình / thấp), **dự kiến thời gian chốt**, và **ghi chú tư vấn** (lịch sử, bất biến) để leader theo dõi quá trình.
- **Đếm ngày theo ngày làm việc:** bỏ thứ 7, chủ nhật và **ngày lễ, Tết**. Ngày lễ lưu trong bảng ngày nghỉ do `admin` nhập hằng năm; tính toán dùng một function SQL chung, theo giờ VN.
- **Hai mốc cảnh báo** (hệ thống chỉ cảnh báo cho leader, **không tự thu hồi**):
  1. Nhận lead quá **3 ngày làm việc** mà chưa liên hệ (trạng thái vẫn `Mới`, chưa có hoạt động).
  2. Đã liên hệ nhưng **7 ngày làm việc** không có ghi chú/hoạt động mới.
- **Thu hồi:** `sale_leader` (hoặc `admin`) bấm thu hồi và giao cho sale khác; ghi vào `ownership_history` kèm lý do.
- **Thời hạn lưu lead không giao dịch:** chưa chốt (luật không quy định con số cụ thể, công ty tự quyết). Chức năng ẩn danh hóa làm sẵn nhưng **tắt**, chỉ bật khi admin cấu hình thời hạn.

---

## Tuân thủ pháp luật về dữ liệu khách hàng

Căn cứ: Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP (hiệu lực 01/01/2026, thay Nghị định 13/2023); Nghị định 91/2020/NĐ-CP về chống thư điện tử rác. Đây là yêu cầu kỹ thuật cho hệ thống, **không thay cho tư vấn pháp lý** — điều khoản cụ thể cần chủ dự án/luật sư xác nhận.

- **Nguồn và căn cứ thu thập:** mỗi khách lưu `source` (landing page, form, giới thiệu, sự kiện…), `collected_at`, và căn cứ xử lý (đồng ý / thực hiện hợp đồng). Lead từ form web phải có checkbox đồng ý kèm link chính sách bảo mật; lưu nội dung/phiên bản điều khoản đã đồng ý.
- **Đồng ý nhận quảng cáo tách riêng:** cờ `marketing_consent` + `consent_at`, `unsubscribed_at`. Email hàng loạt/quảng cáo **chỉ gửi cho khách có đồng ý và chưa hủy**; mọi email quảng cáo có link hủy đăng ký hoạt động. Chặn ở backend, không chỉ ở UI.
- **Quyền của khách:** admin có công cụ để (1) xuất toàn bộ dữ liệu của một khách, (2) sửa, (3) rút đồng ý, (4) xóa/ẩn danh hóa (thay tên, SĐT, email bằng giá trị ẩn danh nhưng giữ số liệu doanh số). Mỗi yêu cầu ghi vào `data_subject_requests` kèm hạn xử lý.
- **Tối thiểu hóa:** không thu thập CCCD, ngày sinh, thông tin sức khỏe/tài chính cá nhân nếu nghiệp vụ không cần. Dữ liệu nhạy cảm (nếu có) phải được chủ dự án duyệt trước khi thêm cột.
- **Kiểm soát truy cập & nhật ký:** phân quyền theo bảng vai trò ở trên; ghi nhật ký xem/xuất dữ liệu khách hàng loạt; khóa tài khoản ngay khi nhân viên nghỉ việc và chuyển khách cho người khác.
- **Lưu trữ có thời hạn:** lead không phát sinh giao dịch sau thời hạn do chủ dự án quy định thì ẩn danh hóa/xóa (job định kỳ).
- **Sự cố lộ dữ liệu:** có quy trình trong `docs/runbook-data-breach.md` (ai phát hiện báo ai, khóa key/tài khoản, đánh giá phạm vi, thông báo cơ quan chức năng/khách theo thời hạn luật định).
- **Nơi lưu dữ liệu:** chọn region Supabase gần Việt Nam (Singapore). Việc lưu dữ liệu ở nước ngoài có thể phát sinh nghĩa vụ hồ sơ chuyển dữ liệu xuyên biên giới — chủ dự án cần xác nhận với pháp chế.

---

## Quy trình làm việc (bắt buộc)

### Bước 1 — Hiểu yêu cầu
- Đọc kỹ yêu cầu. Nếu mơ hồ hoặc có nhiều cách hiểu ảnh hưởng tới kết quả, hỏi lại trước khi code.
- Xác định task có chạm vùng 🔒 không. Nếu có, theo mục **Cách xin duyệt**.

### Bước 2 — Chuẩn bị nhánh
- Không làm trực tiếp trên `main`. Luôn tạo nhánh mới từ `main` mới nhất:
  `git checkout main && git pull --ff-only && git checkout -b <loai>/<mo-ta-ngan>`
  (`feat/`, `fix/`, `chore/`, `refactor/`, `test/`, `docs/`)
- Kiểm tra `git status` sạch trước khi bắt đầu.

### Bước 3 — Khảo sát code
- Đọc code, migration, RLS policy và test liên quan trước khi sửa. Tìm helper sẵn trong `src/lib/` hoặc function SQL sẵn có, tránh viết trùng.
- Tìm đúng đoạn code bằng tìm kiếm, không đoán.

### Bước 4 — Lên kế hoạch
- Với thay đổi lớn hơn 1–2 file hoặc có rủi ro: trình bày kế hoạch ngắn (file sẽ sửa, cách làm, cách test) và chờ xác nhận.
- Giữ phạm vi nhỏ: chỉ sửa những gì task yêu cầu. Không refactor, đổi format hay nâng dependency ngoài phạm vi.

#### Chia nhỏ task (bắt buộc với yêu cầu có từ 2 việc trở lên)
- Tách yêu cầu thành các task nhỏ, đánh số (`T1`, `T2`…), mỗi task là **một thay đổi logic** làm xong và kiểm chứng được độc lập. Trình bày danh sách task cho chủ dự án trước khi làm.
- Mỗi task ghi rõ: file sẽ sửa, có chạm vùng 🔒 không, cách test, và ai thực hiện (Claude làm trên Supabase local, hay chủ dự án tự áp lên staging/production).
- Sắp thứ tự: khảo sát → schema + RLS → sửa lỗi bảo mật/phân quyền → tính năng → tài liệu/runbook → bước trên production. Task phụ thuộc task khác thì ghi rõ.
- Tách riêng các bước không hoàn tác được hoặc chạy trên môi trường thật (`db push`, deploy Edge Function, import dữ liệu khách thật, chuyển owner hàng loạt, xóa/khóa tài khoản, đổi secrets) thành task cuối, **chỉ làm khi chủ dự án bảo**, kể cả khi các task trước đã được đồng ý.
- Câu hỏi cần chủ dự án quyết định (doanh số tính cho ai khi chuyển khách, khóa hay xóa tài khoản người nghỉ việc, marketing có được xem SĐT không) thì hỏi **trước** khi bắt đầu task liên quan, không tự chọn.
- Làm xong task nào thì chạy test của task đó và báo kết quả ngắn (`T2 xong: 4/4 pass`) rồi mới sang task kế tiếp.
- Mỗi task một commit riêng. Không trộn thay đổi của task này vào commit của task khác.
- Nếu nhánh đang làm có sẵn thay đổi chưa commit thuộc việc khác, làm task mới trong nhánh/worktree riêng từ `main` mới nhất, không đụng vào thay đổi đó.
- Khi báo cáo cuối, liệt kê trạng thái từng task: xong / chưa làm / chờ chủ dự án, kèm việc chủ dự án cần làm tiếp.

### Bước 5 — Viết test trước hoặc cùng lúc với code
- Sửa bug: viết test tái hiện bug (test phải **fail** trước khi sửa), rồi sửa cho test pass.
- Tính năng mới: có test cho trường hợp bình thường, trường hợp biên và trường hợp lỗi.
- Bảng mới / policy mới: **bắt buộc** có test pgTAP trong `supabase/tests/` chứng minh người ngoài phạm vi không đọc/sửa được.
- Frontend/helper: Vitest, file `*.test.ts` cạnh code.
- Edge Function: `deno test`, mock dịch vụ ngoài (email, Facebook).

### Bước 6 — Kiểm thử trước khi output (bắt buộc, không được bỏ qua)

Trước khi báo "xong", commit hay tạo PR, **phải chạy đủ và tất cả phải pass**:

```powershell
npx.cmd supabase db reset
npx.cmd supabase test db
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

- Báo kết quả thật: số test pass/fail, lỗi build nếu có. Không nói "đã test" khi chưa chạy.
- Nếu có test fail (kể cả test không liên quan): dừng lại, báo lỗi kèm output, không commit để "sửa sau".
- Không xóa, skip hay nới lỏng assertion của test để cho pass.
- Chạy `npx.cmd supabase db lint` / Security Advisor local để chắc không có bảng thiếu RLS hay function `SECURITY DEFINER` hở.
- Thay đổi giao diện: chạy `npm.cmd run dev` và kiểm tra trên trình duyệt (desktop + mobile), đăng nhập bằng tài khoản seed của từng vai trò, mô tả những gì đã kiểm tra.
- Thay đổi danh sách/báo cáo: thử với vài nghìn khách giả để kiểm tra phân trang, index và tốc độ truy vấn.

### Bước 7 — Tự review diff
- Đọc lại `git diff` toàn bộ trước khi commit. Kiểm tra:
  - Không còn `console.log` debug, code chết, file tạm.
  - Không có secrets, `service_role` key, dữ liệu khách thật, file `.env`, file log, file Excel/CSV, `dist/`.
  - Không vô tình sửa file trong vùng 🔒.
  - Bảng mới đã bật RLS và có policy đúng phạm vi; function mới không hở quyền.
  - `src/types/database.ts` đã sinh lại khớp với migration.
  - Input được validate (Zod ở frontend, constraint/check ở DB). SQL trong function dùng tham số, không ghép chuỗi động (cột sắp xếp/lọc động phải dùng whitelist).

### Bước 8 — Commit
- Chỉ commit khi chủ dự án yêu cầu.
- Định dạng Conventional Commits, tiếng Việt không dấu:
  `feat(customers): loc khach hang theo trang thai cham soc`
  `fix(rls): sale khong xem duoc deal cua nguoi khac`
- Mỗi commit một thay đổi logic. Không dùng message chung chung như `add`, `update`.
- Không dùng `--no-verify`, không `git push --force` lên nhánh dùng chung.

### Bước 9 — Push & Pull Request
- **Không bao giờ push trực tiếp lên `main`.** Vercel tự deploy production khi `main` thay đổi.
- Sau khi push nhánh, kiểm tra Vercel Preview build thành công và mở link preview để kiểm tra nhanh (đăng nhập bằng tài khoản test của `staging`).
- Chỉ push nhánh tính năng và tạo PR khi chủ dự án yêu cầu.
- **Không tự merge PR.** Chủ dự án là người merge.
- Mô tả PR gồm: mục đích, thay đổi chính, cách test (kèm kết quả test), ảnh chụp nếu đổi UI, có chạm vùng 🔒 không, có migration/RLS mới không.

### Bước 10 — Báo cáo
- Tóm tắt ngắn: đã làm gì, file nào, kết quả test/build, việc còn lại hoặc rủi ro cần chủ dự án quyết định.

---

## Những việc tuyệt đối không làm
- Push/merge vào `main`, chạy `vercel`/`vercel --prod`/`vercel env`, `supabase link`/`db push`/`functions deploy`/`secrets set` lên project thật, chạy SQL trên Dashboard thật.
- Chạm vào RLS/phân quyền, dữ liệu khách thật hoặc công thức doanh số khi chưa được duyệt (xem mục 🔒).
- Đưa `service_role` key vào frontend, hoặc tạo bảng không bật RLS.
- Gửi email thật tới khách hàng thật.
- Tạo tính năng cho phép tải toàn bộ danh sách khách hàng mà không qua phân quyền và audit log.
- Cài hoặc nâng cấp dependency khi chưa được đồng ý.
- Xóa file/nhánh/dữ liệu khi chưa xem nội dung và chưa được đồng ý.
- In, commit, log hoặc gửi key bí mật hay dữ liệu khách ra bất kỳ đâu (xem mục 🔒 5, 6).
- Bỏ qua bước kiểm thử, hoặc báo cáo kết quả không đúng sự thật.

## Quy ước code
- TypeScript strict, không dùng `any` khi tránh được, không `@ts-nocheck`. Dùng type sinh từ Supabase cho dữ liệu DB.
- Truy vấn Supabase đặt trong hook của từng module (`src/features/<module>/api.ts`), không gọi `supabase.from()` rải rác trong component.
- SQL: tên bảng/cột `snake_case`, số nhiều cho bảng (`customers`, `deals`). Mọi bảng có `id uuid`, `created_at`, `updated_at`, `created_by`; bảng dữ liệu khách có `owner_id`, `deleted_at`.
- Frontend: dùng design tokens (Tailwind config / `tokens.css`), xem thêm `design.md` và `PRODUCT.md` khi có.
- Giao diện và thông báo cho người dùng bằng tiếng Việt có dấu.
- Định dạng hiển thị: tiền `1.250.000 ₫`, ngày `dd/MM/yyyy`, SĐT `0912 345 678`.
