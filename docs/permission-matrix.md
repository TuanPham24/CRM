# Ma trận phân quyền

Phân quyền thực thi bằng **RLS trong database**, không dựa vào frontend.
Tài liệu này cập nhật theo từng module. Mỗi dòng phải có test pgTAP tương ứng trong `supabase/tests/`.

## Nguyên tắc chung

- Vai trò lưu trong `user_roles`, mỗi người 1 vai trò, chỉ admin đổi được (qua hàm `admin_set_user_role`).
- Vai trò **không** đọc từ `user_metadata` hay JWT do người dùng gửi.
- Tài khoản **bị khóa** hoặc **chưa có vai trò**: `current_app_role()` trả `NULL`, mất mọi quyền. Vẫn thấy hồ sơ và vai trò của chính mình để giao diện báo trạng thái.
- Chưa đăng nhập (`anon`): không có quyền trên bất kỳ bảng nào.
- Hàm kiểm tra quyền dùng chung: `current_app_role()`, `has_any_role(roles[])`, `is_admin()`, `is_leader_of(user)`, `is_my_leader(user)`, `is_team_leader(team)`, `is_team_member(team)`.

## T2: Tài khoản, vai trò, nhóm

| Bảng | Chưa đăng nhập | sale | sale_leader | marketing | director | admin |
|---|---|---|---|---|---|---|
| `profiles` (xem) | ✗ | mình + leader của mình | mình + thành viên nhóm | mình | tất cả | tất cả |
| `profiles` (sửa) | ✗ | họ tên của mình | họ tên của mình | họ tên của mình | họ tên của mình | họ tên của mình; khóa/mở qua hàm admin |
| `user_roles` (xem) | ✗ | của mình | mình + thành viên nhóm | của mình | tất cả | tất cả |
| `user_roles` (sửa) | ✗ | ✗ | ✗ | ✗ | ✗ | qua `admin_set_user_role` |
| `teams` (xem) | ✗ | nhóm của mình | nhóm của mình | ✗ | tất cả | tất cả |
| `team_members` (xem) | ✗ | dòng của mình | thành viên nhóm mình lead | ✗ | tất cả | tất cả |
| `team_members` (sửa) | ✗ | ✗ | ✗ | ✗ | ✗ | qua `admin_add_team_member` / `admin_remove_team_member` |
| `role_change_history` (xem) | ✗ | ✗ | ✗ | ✗ | tất cả | tất cả |
| `role_change_history` (sửa/xóa) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ (chỉ được thêm, chặn bằng trigger với mọi role) |

## Quy tắc của hàm admin

| Quy tắc | Cách chặn |
|---|---|
| Chỉ admin đang hoạt động được gọi | `assert_admin_caller()` trả lỗi `42501` |
| Không tự đổi vai trò / tự khóa mình | Kiểm tra trong hàm |
| Luôn còn ít nhất 1 admin đang hoạt động | Kiểm tra trong hàm + advisory lock để 2 admin không đồng thời hạ quyền nhau |
| Chỉ `sale` / `sale_leader` được vào nhóm; chỉ `sale_leader` làm leader | Kiểm tra trong hàm |
| Hạ leader xuống vai trò khác thì tự bỏ cờ leader | Trong `admin_set_user_role` |
| Không xóa tài khoản đã có hồ sơ | Khóa ngoại `on delete restrict` |
| Mọi thao tác đều ghi nhật ký (ai, lúc nào, từ gì sang gì, lý do) | `role_change_history` |

## T3: Khách hàng / lead

| Thao tác | Chưa đăng nhập | sale | sale_leader | marketing | director | admin |
|---|---|---|---|---|---|---|
| Xem `customers` | ✗ | khách của mình | khách của mình + thành viên nhóm + kho chưa giao | ✗ (0 dòng) | tất cả chưa xóa | tất cả, kể cả đã xóa mềm |
| Thêm khách | ✗ | có, định tuyến theo nguồn (dưới) | cho mình / thành viên nhóm / vào kho | ✗ | ✗ | có |
| Sửa thông tin, trạng thái tư vấn | ✗ | khách của mình | khách trong phạm vi | ✗ | ✗ | có |
| Đổi người phụ trách (`owner_id`) | ✗ | không sửa trực tiếp; trả về kho qua `transfer_customer` (T4) | qua `transfer_customer` (T4) | ✗ | ✗ | qua `transfer_customer` (T4) |
| Xóa mềm (`soft_delete_customer`, bắt buộc lý do) | ✗ | ✗ | khách trong phạm vi | ✗ | ✗ | có |
| Khôi phục (`restore_customer`) | ✗ | ✗ | ✗ | ✗ | ✗ | có |
| Xóa cứng | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ (không cấp quyền DELETE) |
| Xem `audit_log` | ✗ | ✗ | ✗ | ✗ | có | có |
| Xem `lead_sources` | ✗ | có | có | có | có | có (sửa được) |

Tài khoản bị khóa / chưa có vai trò: không thấy khách nào, kể cả khách cũ của mình.

### Khách thuộc về ai khi thêm mới (đã chốt lại 31/12/2026)

| Cách khách vào hệ thống | Khách thuộc về |
|---|---|
| Sale tự nhập (mọi nguồn) | Chính sale đó |
| Leader / admin thêm tay | Người được chọn, hoặc kho (`owner_id = NULL`) |
| Lead marketing: import, fanpage Messenger, Facebook Lead Ads, form/link | Kho leader, leader phân bổ |

- Trigger `customers_before_insert` đặt `owner_id = auth.uid()` khi người nhập là sale; sale không gán khách hộ người
  khác và không đẩy khách vào kho được. RLS kiểm tra lại lần nữa.
- Luôn ghi `created_by` = người đã nhập.
- Thay quy tắc cũ (29/12/2026: định tuyến theo `lead_sources.is_self_sourced`). Cột `is_self_sourced` còn giữ nhưng
  không dùng để định tuyến nữa.

### Chặn trùng

- Unique index trên `phone_normalized` và `email_normalized` (bỏ qua khách đã xóa mềm).
- Lỗi trả về là `23505` kèm tên ràng buộc `customers_phone_unique` / `customers_email_unique`, **không** cho biết khách đang thuộc ai.

### Ghi chú cho frontend

- Thêm khách gửi với `Prefer: return=minimal` (không `.select()` sau `.insert()`): leader/admin có thể đưa khách vào kho hoặc giao cho người ngoài phạm vi đọc của mình.
- Lỗi `23505` + `customers_phone_unique` / `customers_email_unique`: báo "Khách đã có trong hệ thống, vui lòng liên hệ leader".
- Tìm kiếm dùng RPC `search_customers(p_query, p_limit, p_offset)`: không phân biệt dấu, tối đa 100 dòng mỗi trang, RLS áp dụng như đọc bảng.
- Không tự đặt `id`, `owner_id` (với sale), `created_by`, `deleted_at`: không được cấp quyền ghi các cột này.

### Nhật ký `audit_log`

- Ghi bằng trigger khi thêm khách, đổi người phụ trách, trạng thái tư vấn, nguồn, đồng ý quảng cáo, xóa mềm, khôi phục.
- **Không** lưu tên, SĐT, email. Chỉ được thêm, chặn sửa/xóa với mọi role.

## T4: Giao / chuyển / thu hồi khách

Không ai sửa `customers.owner_id` trực tiếp. Mọi thay đổi đi qua 2 hàm dưới đây: bắt buộc lý do (1–500 ký tự), ghi vào `ownership_history` (chỉ được thêm) và `audit_log`.

| Thao tác | Chưa đăng nhập | sale | sale_leader | marketing | director | admin |
|---|---|---|---|---|---|---|
| `transfer_customer(khách, người_nhận, lý_do)`: giao từ kho / chuyển / thu hồi về kho (`người_nhận = NULL`) | ✗ | chỉ **trả khách của mình về kho** | khách trong nhóm + kho; người nhận là mình hoặc thành viên nhóm | ✗ | ✗ | mọi khách, mọi người nhận hợp lệ |
| `handover_user_customers(người_cũ, người_nhận, lý_do)`: bàn giao toàn bộ khách (nghỉ việc) | ✗ | ✗ | người cũ và người nhận trong nhóm mình | ✗ | ✗ | có |
| Xem `ownership_history` | ✗ | lịch sử khách đang thuộc mình | lịch sử khách trong phạm vi | ✗ | tất cả | tất cả |
| Sửa / xóa `ownership_history` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ (chặn bằng trigger với mọi role) |

- Người nhận phải **đang hoạt động** và có vai trò `sale` hoặc `sale_leader`.
- Khách ngoài phạm vi hoặc đã xóa mềm: báo "Không tìm thấy khách", không lộ khách đang thuộc ai.
- Loại thao tác lưu trong `ownership_history.action`: `assign` (giao từ kho), `transfer`, `recall` (leader/admin thu hồi về kho), `return` (sale tự trả), `handover` (bàn giao khi nghỉ việc).
- Mốc người phụ trách ban đầu (lúc tạo khách) nằm trong `audit_log` (action `insert`).
- Quy trình nghỉ việc: admin khóa tài khoản (`admin_set_user_active`) → admin/leader gọi `handover_user_customers` chuyển khách về leader → leader giao lại bằng `transfer_customer`.
- Đổi người phụ trách **không** đổi người được ghi doanh số của deal đã chốt (sẽ làm ở module deals).

## T5: Ghi chú tư vấn & hoạt động (`activities`)

| Thao tác | Chưa đăng nhập | sale | sale_leader | marketing | director | admin |
|---|---|---|---|---|---|---|
| Xem | ✗ | hoạt động của khách đang thuộc mình | hoạt động của khách trong phạm vi + kho | ✗ (0 dòng) | tất cả khách chưa xóa | tất cả |
| Thêm | ✗ | khách của mình | khách trong phạm vi + kho | ✗ | ✗ (chỉ xem) | mọi khách chưa xóa mềm |
| Sửa / xóa | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ (bất biến, chặn bằng trigger với mọi role) |

- Ghi sai thì thêm **ghi chú đính chính** (`corrects_activity_id` trỏ về ghi chú cũ của cùng khách). Ghi chú cũ giữ nguyên.
- Người viết (`created_by`) và thời điểm ghi (`created_at`) do trigger đặt, người dùng không tự đặt được.
- `occurred_at`: thời điểm hoạt động diễn ra, cho phép ghi bù quá khứ, chặn tương lai.
- Mỗi hoạt động mới cập nhật `customers.last_activity_at` = thời điểm ghi lên CRM (dùng cho cảnh báo ở T6).
- Khách chuyển sang sale mới: sale mới thấy toàn bộ lịch sử chăm sóc cũ; sale cũ không còn thấy.
- Nội dung ghi chú là dữ liệu cá nhân (🔒 5): không đưa vào `audit_log`, không log.

## T6: Ngày làm việc & cảnh báo lead

| Thao tác | Chưa đăng nhập | sale | sale_leader | marketing | director | admin |
|---|---|---|---|---|---|---|
| Xem `holidays` (lịch nghỉ lễ/Tết) | ✗ | có | có | có | có | có |
| Thêm / sửa / xóa `holidays` | ✗ | ✗ | ✗ | ✗ | ✗ | có |
| `working_days_between(từ, đến)` | ✗ | có | có | có | có | có |
| `lead_alerts(mốc, limit, offset)` | ✗ | ✗ | khách trong nhóm (theo RLS `customers`) | ✗ | ✗ | tất cả |

- **Ngày làm việc:** tính theo ngày giờ Việt Nam (`Asia/Ho_Chi_Minh`), bỏ thứ 7, chủ nhật và ngày trong `holidays`. Đếm các ngày trong khoảng (ngày bắt đầu, ngày kết thúc]: không tính ngày bắt đầu.
- **Cảnh báo** (chỉ cảnh báo, không tự thu hồi; leader quyết định thu hồi bằng `transfer_customer`):

  | Loại (`alert_type`) | Điều kiện | Mốc tính |
  |---|---|---|
  | `chua_lien_he` | Trạng thái "Mới" và chưa có hoạt động nào kể từ lúc nhận, **đủ 3** ngày làm việc | `assigned_at` |
  | `cham_soc_cham` | Đã liên hệ, **đủ 7** ngày làm việc không có hoạt động mới | hoạt động gần nhất (hoặc `assigned_at` nếu chưa có) |

  Ví dụ: nhận lead thứ 2, đến thứ 5 là đủ 3 ngày (T3, T4, T5) thì cảnh báo ngay trong ngày thứ 5.
- Không cảnh báo khách trong kho, đã xóa mềm, trạng thái "Chốt" hoặc "Không tiềm năng".
- Chuyển khách cho sale mới thì `assigned_at` đặt lại, sale mới được tính lại từ đầu.
- `lead_alerts` chỉ trả id khách, id người phụ trách, loại, mốc, số ngày; tối đa 200 dòng mỗi trang.
- Chưa hỗ trợ **ngày làm bù** (thứ 7 đi làm thay ngày nghỉ). Nếu công ty cần, sẽ thêm sau.

## T7: Deals & ghi nhận doanh số

### Giai đoạn

`Mới` → `Đang tư vấn` → `Đã gửi báo giá` → `Đàm phán` → `Chờ duyệt` → `Thắng` / `Thua`

- 4 giai đoạn đầu (deal **đang mở**): sale tự chuyển qua lại bằng UPDATE.
- `Chờ duyệt`, `Thắng`, `Thua`: chỉ qua hàm. Sửa trực tiếp bị trigger chặn (`42501`).

### Giá trị (VND, `bigint`)

| Cột | Ý nghĩa |
|---|---|
| `list_amount` | Giá niêm yết |
| `discount_amount` | Chiết khấu (≤ giá niêm yết) |
| `amount` | **Doanh số** = niêm yết − chiết khấu, chưa gồm VAT (cột tính tự động) |
| `vat_rate_percent` | Thuế suất: 0, 5, 8, 10 |
| `vat_amount` | `amount × thuế suất / 100`, làm tròn tới đồng, nửa đồng làm tròn lên |
| `total_amount` | Khách thanh toán = `amount + vat_amount` |

Ví dụ: 50.000.000 − 5.000.000 = **45.000.000** (doanh số); VAT 10% = 4.500.000; tổng 49.500.000.

### Quyền

| Thao tác | Chưa đăng nhập | sale | sale_leader | marketing | director | admin |
|---|---|---|---|---|---|---|
| Xem deal | ✗ | deal của khách mình + deal mình được ghi số | deal khách trong phạm vi + deal nhóm được ghi số | ✗ | tất cả chưa xóa | tất cả |
| Tạo deal (giai đoạn mở) | ✗ | khách của mình | khách trong phạm vi (đã có người phụ trách) | ✗ | ✗ | có |
| Sửa deal đang mở | ✗ | deal của mình | trong phạm vi | ✗ | ✗ | có |
| `submit_deal_won` (báo Thắng + ngày ký) | ✗ | deal của mình | trong phạm vi | ✗ | ✗ | có |
| `approve_deal` / `reject_deal` (lý do) | ✗ | ✗ | deal của thành viên nhóm, **không** tự duyệt deal của mình | ✗ | ✗ | có |
| `mark_deal_lost` (lý do; "Khác" cần ghi chú) | ✗ | deal của mình | trong phạm vi | ✗ | ✗ | có |
| `admin_adjust_won_deal` (lý do) | ✗ | ✗ | ✗ | ✗ | ✗ | có, tháng chưa khóa |
| `soft_delete_deal` (lý do) | ✗ | ✗ | deal chưa thắng trong phạm vi | ✗ | ✗ | có (deal thắng: tháng chưa khóa) |
| `lock_period` / `unlock_period` (lý do) | ✗ | ✗ | ✗ | ✗ | ✗ | có |
| Xem `period_locks`, `deal_services` | ✗ | có | có | có | có | có |

### Ghi nhận doanh số (cách C, đã chốt 29/12/2026)

- Duyệt Thắng: `credited_to` = người phụ trách deal lúc đó, `credited_at` = lúc duyệt. Không đổi khi chuyển khách.
- Ngày ký hợp đồng (`contract_signed_date`): sale nhập khi báo Thắng, leader xác nhận hoặc sửa khi duyệt. Không được ở tương lai.
- **Tháng ghi doanh số = `revenue_month`** (đổi ở T11, xem dưới): bằng tháng ký nếu tháng đó chưa khóa sổ, ngược lại là tháng đầu tiên còn mở.
- Tháng đã khóa (`period_locks`): không sửa hay xóa deal thắng **ghi số vào** tháng đó. Admin muốn điều chỉnh phải mở khóa (có lý do, ghi `audit_log`).
- Deal `Chờ duyệt` / `Thắng` / `Thua` **không** chuyển theo khách. Deal đang mở chuyển sang người phụ trách mới.
- Duyệt Thắng thì khách tự chuyển trạng thái `Chốt`.
- Lịch sử giai đoạn: `deal_stage_history` (chỉ được thêm). Thay đổi giá trị, giai đoạn, người phụ trách, ngày ký, xóa: `audit_log`.

## T8: Báo cáo doanh số & xếp hạng

Doanh số dùng đúng công thức T7: `deals.amount` của deal **Thắng**, chưa xóa mềm, ghi cho `credited_to`, theo tháng `revenue_month` (T11). Không tính deal chờ duyệt, thua, đã xóa.

| Hàm | Chưa đăng nhập | sale | sale_leader | marketing | director | admin |
|---|---|---|---|---|---|---|
| `revenue_summary(từ, đến)`: doanh số theo tháng × người | ✗ | của mình | mình + thành viên nhóm | ✗ | tất cả | tất cả |
| `my_revenue_rank(tháng)`: "Bạn đứng thứ X/Y" | ✗ | hạng của mình | hạng của mình | ✗ | ✗ | ✗ |
| `reporting.source_performance(từ, đến, 'source' \| 'campaign')` | ✗ | ✗ | có | có | có | có |

- `revenue_summary`: tối đa 24 tháng mỗi lần; tên người lấy từ `profiles` (qua RLS).
- `my_revenue_rank`: nhóm xếp hạng gồm sale và leader đang hoạt động, cộng người đã nghỉ nhưng có doanh số tháng đó. Cùng doanh số thì cùng hạng (hạng kế tiếp bị nhảy, ví dụ 1, 2, 2, 4). Chỉ trả 1 dòng của người gọi.
- `reporting.source_performance` (marketing): theo tháng khách được tạo, đếm số lead, số khách có deal Thắng, tổng doanh số của nhóm khách đó. Nhóm dưới 5 khách gộp vào **"Khác"**. Không trả id, tên hay SĐT khách. Marketing vẫn không có quyền đọc bảng `customers` / `deals`.
- Schema `reporting` phải được thêm vào **Exposed schemas** của API (local: `supabase/config.jsonc`; staging/production: Dashboard → Settings → API) **sau khi** đã áp migration, nếu không PostgREST không khởi động được. Frontend gọi với header `Content-Profile: reporting` (supabase-js: `supabase.schema('reporting').rpc(...)`).

## T9: Tăng tốc RLS phạm vi leader (30/12/2026)

**Không đổi quyền**, chỉ đổi cách tính để nhanh hơn.

- Hàm `led_member_ids()` (SECURITY DEFINER, chỉ `authenticated`): mảng id thành viên các nhóm người gọi làm leader; rỗng nếu không phải `sale_leader` đang hoạt động. `x ∈ led_member_ids()` ⇔ `is_leader_of(x)`.
- Policy `customers_select`, `customers_update`, `deals_select` dùng `owner_id = any ((select led_member_ids())::uuid[])` thay vì gọi `is_leader_of(owner_id)` cho từng dòng. Postgres tính mảng một lần cho cả truy vấn.
- Các hàm kiểm tra 1 dòng (`transfer_customer`, `can_work_on_owner`, `can_approve_deal_of`, policy insert) giữ nguyên `is_leader_of`.
- Đo với 5.000 khách giả (local): leader tải trang danh sách **1.251 ms → 18 ms**; tìm kiếm 861 ms → 203 ms. Sale/director không đổi.
- Test: `09_leader_scope_perf.test.sql` (24 test). 17 test phạm vi quyền đã chạy pass trên policy **cũ** trước khi áp migration, rồi pass lại trên policy mới.
- Rollback: tạo migration mới khôi phục 3 policy theo định nghĩa trong `20261229094049_customers.sql` và `20261229162738_deals.sql`; không đụng dữ liệu.

## T11: Tháng ghi nhận doanh số khi tháng ký đã khóa sổ (chốt 30/12/2026, cách B)

Tình huống: hợp đồng ký 28/01, admin đã khóa tháng 01 để tính lương, 10/02 sale mới báo Thắng.

- Deal ký vào tháng đã khóa **vẫn báo Thắng và duyệt được**. Ngày ký giữ nguyên ngày thật (28/01).
- Doanh số ghi vào **tháng đầu tiên còn mở** kể từ tháng ký (ví dụ tháng 02), lưu ở cột `deals.revenue_month`. Người được ghi số không đổi (`credited_to` = người phụ trách lúc duyệt).
- Số liệu và xếp hạng của tháng đã khóa **không bao giờ thay đổi**, nên bảng lương đã chốt không phải tính lại.
- Hàm `revenue_month_for(ngày)` (chỉ `authenticated`): cho biết deal ký ngày đó sẽ ghi số tháng nào, dùng để giao diện báo trước cho sale/leader.
- `revenue_month` chỉ do hàm duyệt / hàm admin đặt, người dùng không sửa trực tiếp qua API. Ràng buộc: là ngày đầu tháng, không trước tháng ký, deal Thắng bắt buộc có.
- Admin sửa deal thắng (`admin_adjust_won_deal`): tháng đang ghi số phải còn mở. Đổi ngày ký thì tính lại tháng ghi số; giữ ngày ký thì giữ tháng.
- Xóa mềm deal thắng: theo tháng ghi số (`revenue_month`) chưa khóa.
- `audit_log` ghi `revenue_month`; khi duyệt mà tháng ký đã khóa, lý do ghi rõ "ghi doanh số tháng MM/YYYY".
- `revenue_summary`, `my_revenue_rank` lọc theo `revenue_month`. Deal thắng cũ (chỉ có ở local/seed) được điền `revenue_month` = tháng ký.
- Test: `10_revenue_month.test.sql` (24 test). Hai test của T7 đổi theo quy tắc mới: "ngày ký vào tháng đã khóa bị chặn" thay bằng kiểm tra ghi sang tháng mở.
- Báo cáo marketing (`reporting.source_performance`) không đổi: vẫn tính theo tháng khách được tạo.

## Chưa làm (task sau)

- Tạo/mời người dùng và chặn đăng nhập ở tầng Auth khi khóa tài khoản: cần Edge Function dùng service role (vùng 🔒 1), sẽ trình duyệt riêng.
- Màn hình đăng nhập và trang quản lý tài khoản.

### Giao nhiều khách, form website, đặt lại mật khẩu (31/12/2026)

| Thao tác | sale | sale_leader | director | marketing | admin |
|---|---|---|---|---|---|
| `transfer_customers_bulk` (tối đa 200 khách/lần) | ✗ | khách trong nhóm + kho, giao cho thành viên nhóm | ✗ | ✗ | có |
| Xem / tạo / tắt / đổi mã khóa `lead_forms` | ✗ | ✗ | ✗ | ✗ | có |
| Xem `website_lead_events` (không chứa thông tin khách) | ✗ | ✗ | có | ✗ | có |
| `ingest_website_lead` | chỉ `service_role` (Edge Function `website-lead`, xác thực bằng mã khóa form) |||||
| Đặt lại mật khẩu (`admin_prepare_password_reset` + Edge Function) | ✗ | ✗ | ✗ | ✗ | người không phải admin |

- Giao hàng loạt đi qua `transfer_customer` cho từng khách: cùng kiểm tra phạm vi, cùng ghi `ownership_history`;
  1 dòng `audit_log` (`customers_bulk_transfer`) cho cả lô. Lỗi ở 1 khách thì cả lô không đổi.
- Lead từ form vào kho (`owner_id = NULL`); trùng SĐT/email không sửa khách cũ.
- Đặt lại mật khẩu: bật `must_change_password`, xóa phiên cũ (`auth.sessions`), ghi `role_change_history` (`reset_password`).
