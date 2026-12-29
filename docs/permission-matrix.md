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

## Chưa làm (task sau)

- Tạo/mời người dùng và chặn đăng nhập ở tầng Auth khi khóa tài khoản: cần Edge Function dùng service role (vùng 🔒 1), sẽ trình duyệt riêng.
- Màn hình đăng nhập và trang quản lý tài khoản.
