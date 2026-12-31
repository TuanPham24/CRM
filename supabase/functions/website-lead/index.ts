// Edge Function: nhận lead từ Google Form / Google Sheet (Apps Script) hoặc form website. Vùng 🔒 4.
// - Bắt buộc header X-Lead-Key = mã khóa của form (admin tạo trong Quản trị > Form website).
//   Function chỉ băm mã khóa (SHA-256) rồi so trong DB; mã khóa không được log, không lưu.
// - Giới hạn tần suất (theo form và toàn cục), kích thước body, kiểm tra dữ liệu; ô bẫy bot "website".
// - Ghi qua ingest_website_lead (chỉ service_role). Khách mới vào KHO, leader phân bổ.
// - KHÔNG log tên, SĐT, email, nội dung form. Log chỉ có mã lỗi.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { RateLimiter } from '../_shared/facebook.ts'
import { errorJson, json } from '../_shared/http.ts'
import { LEAD_KEY_RE, parseWebsiteLead, sha256Hex } from '../_shared/website-lead.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

const MAX_BODY_BYTES = 16 * 1024
const globalLimiter = new RateLimiter(600, 60_000)
const formLimiters = new Map<string, RateLimiter>()
// Form đăng ký bình thường không quá vài chục câu trả lời/phút; 120 là dư.
const formLimiter = (hash: string) => {
  let l = formLimiters.get(hash)
  if (!l) {
    if (formLimiters.size > 500) formLimiters.clear()
    l = new RateLimiter(120, 60_000)
    formLimiters.set(hash, l)
  }
  return l
}

// Server-to-server (Apps Script): không cần CORS cho trình duyệt.
const noCors: Record<string, string> = {}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, noCors)
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    console.error('website-lead: thiếu biến môi trường')
    return errorJson('server_misconfigured', 500)
  }
  if (!globalLimiter.allow()) return json({ error: 'rate_limited' }, 429, noCors)

  const key = (req.headers.get('x-lead-key') ?? '').trim()
  if (!LEAD_KEY_RE.test(key)) return json({ error: 'unauthorized' }, 401, noCors)
  const keyHash = await sha256Hex(key)
  if (!formLimiter(keyHash).allow()) return json({ error: 'rate_limited' }, 429, noCors)

  const declared = Number(req.headers.get('content-length') ?? '0')
  if (declared > MAX_BODY_BYTES) return json({ error: 'too_large' }, 413, noCors)
  const raw = await req.text()
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json({ error: 'too_large' }, 413, noCors)

  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return json({ error: 'invalid_body' }, 400, noCors)
  }
  const parsed = parseWebsiteLead(body)
  if (!parsed.ok) {
    // Bot: trả 200 để không gợi ý cho bot biết đã bị chặn.
    if (parsed.error === 'honeypot') return json({ status: 'ignored' }, 200, noCors)
    return json({ error: parsed.error }, 422, noCors)
  }
  const lead = parsed.value

  const service = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await service.rpc('ingest_website_lead', {
    p_key_hash: keyHash,
    p_full_name: lead.full_name,
    p_phone: lead.phone,
    p_email: lead.email,
    p_need: lead.need,
    p_campaign: lead.campaign,
    p_consent: lead.consent,
    p_marketing_consent: lead.marketing_consent,
  })
  if (error) {
    console.error('website-lead: ghi lead lỗi', error.code ?? '')
    return json({ error: 'ingest_failed' }, 500, noCors)
  }
  const result = data as { status: string; error?: string }
  if (result.status === 'unknown_form') return json({ error: 'unauthorized' }, 401, noCors)
  if (result.status === 'invalid') return json({ error: result.error ?? 'invalid' }, 422, noCors)
  return json({ status: result.status }, 200, noCors)
})
