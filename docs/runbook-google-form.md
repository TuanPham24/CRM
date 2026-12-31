# Runbook: gắn Google Form / Google Sheet vào CRM

**Người thực hiện:** admin (tạo form trong CRM) + người quản lý Google Form của marketing.
**Kết quả:** mỗi câu trả lời mới của Google Form tự vào **kho lead** của CRM (nguồn, chiến dịch theo cấu hình), leader phân bổ.

## Cách hoạt động

```
Khách điền Google Form → Google Sheet (bảng trả lời) → Apps Script (onFormSubmit)
  → POST Edge Function website-lead (header X-Lead-Key) → kho lead CRM
```

- Khách mới: tạo trong kho (`owner_id` trống). Khách đã có (trùng SĐT/email): **không sửa** khách cũ, chỉ đếm vào nhật ký.
- Mã khóa (`CRM_KEY`) là bí mật của từng form. CRM chỉ lưu bản băm SHA-256. Mã nằm trong **Script Properties**
  của Google Sheet, không viết vào code, không gửi qua nhóm chat chung.
- Câu trả lời cũ (trước khi gắn) **không** tự vào CRM: dùng **Nhập / xuất → Import** cho phần dữ liệu cũ.

## Bước 1. Chuẩn bị Google Form (Luật Bảo vệ dữ liệu cá nhân)

Form cần có:
- Câu **Họ và tên**, **Số điện thoại** và/hoặc **Email**.
- Câu hỏi dạng **hộp kiểm (checkbox), bắt buộc**: "Tôi đồng ý để công ty lưu và dùng thông tin để liên hệ tư vấn, theo
  [Chính sách bảo mật](link)". Nếu form trong CRM bật "Bắt buộc khách tick ô đồng ý", câu trả lời không tick bị từ chối.
- (Tuỳ chọn) hộp kiểm riêng: "Tôi đồng ý nhận thông tin khuyến mãi qua email/Zalo" → cờ `marketing_consent`.

## Bước 2. Tạo form trong CRM

1. Đăng nhập CRM bằng admin → **Quản trị → Form website → Thêm form**.
2. Đặt tên (ví dụ "Đăng ký workshop 01/2027"), chọn **Nguồn khách** (workshop: "Sự kiện"), chiến dịch, phiên bản chính sách.
3. Bấm **Tạo form**. Hộp thoại hiện **CRM_URL** và **CRM_KEY** đúng một lần: sao chép ngay.

## Bước 3. Gắn Apps Script vào Google Sheet trả lời

1. Mở Google Sheet nhận câu trả lời của form → **Tiện ích mở rộng → Apps Script**.
2. **Cài đặt dự án (biểu tượng bánh răng) → Thuộc tính tập lệnh → Thêm thuộc tính**:
   - `CRM_URL` = địa chỉ nhận lead (bước 2)
   - `CRM_KEY` = mã khóa (bước 2)
3. Dán đoạn mã dưới vào `Code.gs`, **sửa `FIELD_MAP`** cho đúng tiêu đề câu hỏi trong form (giống hệt chữ trên
   hàng tiêu đề của Sheet). Trường nào form không có thì để `''`.
4. **Trình kích hoạt (biểu tượng đồng hồ) → Thêm trình kích hoạt**: hàm `onFormSubmit`, nguồn "Từ bảng tính",
   loại sự kiện "Khi gửi biểu mẫu". Lưu và cấp quyền bằng tài khoản Google quản lý form.
5. Gửi thử 1 câu trả lời giả (SĐT dạng `0900 000 0xx`). Cột **CRM** cuối bảng ghi kết quả; lead hiện trong kho CRM
   (Khách hàng → lọc "Chưa giao (kho)"). Xong thì leader xóa mềm khách thử.

```javascript
// CRM NetViet: gửi câu trả lời Google Form mới vào kho lead CRM.
// Mã khóa đọc từ Script Properties (CRM_URL, CRM_KEY), KHÔNG viết vào đây.
const FIELD_MAP = {
  full_name: 'Họ và tên',
  phone: 'Số điện thoại / Zalo',
  email: 'Email',
  need: 'Bạn quan tâm nội dung gì?',
  consent: 'Tôi đồng ý với chính sách bảo mật',
  marketing_consent: '',
  campaign: '', // để trống: dùng chiến dịch cấu hình trong CRM
};
const STATUS_HEADER = 'CRM';

function onFormSubmit(e) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('CRM_URL');
  const key = props.getProperty('CRM_KEY');
  if (!url || !key) throw new Error('Chưa cấu hình CRM_URL / CRM_KEY trong Script Properties');

  const v = e.namedValues || {};
  const pick = (title) => (title && v[title] ? v[title].join(', ').trim() : '');
  const payload = {};
  Object.keys(FIELD_MAP).forEach((field) => (payload[field] = pick(FIELD_MAP[field])));

  let result;
  try {
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'X-Lead-Key': key },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
    const code = res.getResponseCode();
    const body = JSON.parse(res.getContentText() || '{}');
    result = code === 200 ? 'OK ' + body.status : 'Lỗi ' + code + ' ' + (body.error || '');
  } catch (err) {
    result = 'Lỗi kết nối';
  }
  writeStatus_(e.range, result);
}

function writeStatus_(range, text) {
  const sheet = range.getSheet();
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  let col = headers.indexOf(STATUS_HEADER) + 1;
  if (col === 0) {
    col = lastCol + 1;
    sheet.getRange(1, col).setValue(STATUS_HEADER);
  }
  sheet.getRange(range.getRow(), col).setValue(text + ' ' + new Date().toLocaleString('vi-VN'));
}
```

## Ý nghĩa cột CRM

| Kết quả | Ý nghĩa | Việc cần làm |
|---|---|---|
| `OK inserted` | Đã tạo khách trong kho | Leader phân bổ |
| `OK duplicate` | SĐT/email đã có trong CRM | Không cần; khách cũ giữ nguyên người phụ trách |
| `Lỗi 422 consent_required` | Khách không tick ô đồng ý | Sửa form: câu đồng ý phải bắt buộc |
| `Lỗi 422 invalid_phone` / `invalid_email` / `missing_contact` | Dữ liệu khách nhập sai/thiếu | Liên hệ khách hoặc nhập tay |
| `Lỗi 401 unauthorized` | Sai mã khóa, hoặc form đã bị tắt trong CRM | Kiểm tra `CRM_KEY` / bật lại form |
| `Lỗi 429 rate_limited` | Gửi quá nhiều trong 1 phút | Tự hết sau 1 phút; câu trả lời đó nhập tay |
| `Lỗi 5xx` / `Lỗi kết nối` | CRM tạm lỗi | Nhập tay dòng đó, báo admin |

## Khi nghi mã khóa bị lộ

CRM → **Quản trị → Form website → Đổi mã khóa** (mã cũ hết hiệu lực ngay) → cập nhật `CRM_KEY` trong Script Properties.
Ngừng nhận từ một form: bấm **Tắt**.

## Deploy (chủ dự án, một lần)

Sau khi `db push --remote` migration `20261231062000_website_lead_forms.sql`:

```powershell
npx.cmd supabase functions deploy website-lead --no-verify-jwt --yes
```

`--no-verify-jwt` là đúng thiết kế: Apps Script không có JWT người dùng; function tự kiểm tra mã khóa form.
Không cần `secrets set` (function chỉ dùng `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` do Supabase tự cấp).
