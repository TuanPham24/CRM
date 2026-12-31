# Runbook: nối fanpage công ty vào CRM (Messenger + Lead Ads)

Người làm: **chủ dự án** (cần quyền admin fanpage và Meta Business của công ty). Claude không tự làm các bước trên
tài khoản Meta hay Supabase thật.

## Cách hoạt động

```
Khách nhắn tin vào fanpage ──► Facebook gửi webhook ──► Edge Function facebook-webhook (kiểm tra chữ ký)
                                                          │
                                   ┌──────────────────────┴───────────────────────┐
                    tin nhắn chưa có SĐT                              tin nhắn có SĐT / Lead Ads có SĐT
                                   │                                               │
               CRM → "Lead Facebook" (leader xem,              tạo khách trong KHO (nguồn Facebook),
                tạo khách khi hỏi được SĐT, hoặc bỏ qua)        trùng SĐT thì nối vào khách đã có
                                                                                   │
                                                              leader giao cho sale (trang Khách hàng)
```

- Lưu: tên Facebook, PSID (mã người dùng riêng theo page), **đoạn đầu tin nhắn đầu tiên** (tối đa 200 ký tự),
  thời điểm tin cuối, số tin. **Không** lưu toàn bộ hội thoại. Trả lời khách vẫn làm trên Meta Business Suite.
- Facebook **không** cung cấp SĐT/email của người nhắn tin. SĐT chỉ có khi khách tự gõ vào tin nhắn,
  hoặc điền form Lead Ads.

## 1. Chuẩn bị tài khoản Meta (làm một lần, mất 1–4 tuần do Meta duyệt)

1. **Meta Business Suite** của công ty: fanpage nằm trong Business này.
2. **Xác minh doanh nghiệp** (Business Settings → Security Center → Start verification): cần giấy phép kinh doanh,
   tên miền/website công ty.
3. **developers.facebook.com** → Create App → loại **Business** → gắn với Business của công ty.
4. Trong app, thêm sản phẩm **Messenger** và **Webhooks**.
5. App Settings → Basic: điền **Privacy Policy URL** (trang chính sách bảo mật của công ty, bắt buộc theo
   Luật BVDLCN và để Meta duyệt), lưu lại **App Secret** (giữ bí mật).
6. **App Review** xin quyền: `pages_messaging`, `pages_show_list`, `pages_manage_metadata`,
   `pages_read_engagement`, `leads_retrieval` (nếu dùng Lead Ads). Mô tả: "CRM nội bộ ghi nhận khách nhắn tin vào
   fanpage để nhân viên sale chăm sóc".

## 2. Lấy Page Access Token không hết hạn

Business Settings → Users → **System users** → Add (vai trò Admin) → Assign assets: chọn fanpage (Full control)
→ **Generate new token**: chọn app ở bước 1, tick các quyền ở bước 1.6. Token của System User không hết hạn.

Lấy **Page ID**: fanpage → Giới thiệu → Minh bạch trang, hoặc Business Settings → Pages.

## 3. Đặt secrets và deploy function (Supabase production)

Tạo một chuỗi ngẫu nhiên dài làm `FB_VERIFY_TOKEN` (ví dụ dùng trình tạo mật khẩu, 32 ký tự). Chạy trên máy của
chủ dự án (không dán token vào chat, issue hay tài liệu):

```powershell
npx.cmd supabase secrets set FB_APP_SECRET=<app secret> FB_VERIFY_TOKEN=<chuỗi ngẫu nhiên> --project-ref <ref>
npx.cmd supabase secrets set 'FB_PAGE_TOKENS={"<page_id>":"<page access token>"}' --project-ref <ref>
npx.cmd supabase functions deploy facebook-webhook --no-verify-jwt --project-ref <ref>
```

`--no-verify-jwt`: Facebook không gửi JWT của Supabase; function tự kiểm tra chữ ký `X-Hub-Signature-256`.

## 4. Đăng ký webhook

1. developers.facebook.com → app → **Webhooks** → chọn **Page** → Subscribe to this object:
   - Callback URL: `https://<ref>.supabase.co/functions/v1/facebook-webhook`
   - Verify token: giá trị `FB_VERIFY_TOKEN` ở bước 3.
   - Tick field: `messages`, `leadgen`.
2. Messenger → Settings → **Webhooks** → Add subscriptions cho fanpage công ty: `messages`.
3. Lead Ads (nếu dùng): Business Settings → Integrations → **Leads Access** → cho phép app đọc lead của page.

## 5. Kiểm tra

1. Dùng một tài khoản Facebook cá nhân (không phải admin page) nhắn "Xin chào" vào fanpage.
   CRM → **Lead Facebook** phải hiện người đó trong vài giây.
2. Nhắn tiếp một SĐT giả, ví dụ `0900 000 001`: lead chuyển "Đã có khách", khách mới nằm trong **kho**
   (Khách hàng → lọc "Chưa giao").
3. Lead Ads: dùng **Lead Ads Testing Tool** (developers.facebook.com/tools/lead-ads-testing) tạo lead thử.
4. Supabase Dashboard → Edge Functions → facebook-webhook → Logs: chỉ có số lượng / mã lỗi, không có tên hay SĐT.

## Sự cố thường gặp

| Hiện tượng | Nguyên nhân / cách xử lý |
|---|---|
| Verify webhook thất bại | `FB_VERIFY_TOKEN` khác giá trị nhập trên Meta, hoặc chưa deploy function |
| Log `invalid_signature` | `FB_APP_SECRET` sai (lấy lại ở App Settings → Basic) |
| Lead hiện nhưng không có tên | Token page thiếu quyền `pages_messaging` hoặc hết hạn; tạo lại token System User |
| Không nhận Lead Ads | Chưa cấp Leads Access cho app, hoặc thiếu quyền `leads_retrieval` |
| Lộ App Secret / token | Rotate ngay trên Meta (App Secret: Reset; token: tạo lại), `secrets set` lại, báo theo `runbook-data-breach` |
