// Edge Function: webhook nhận tin nhắn fanpage (Messenger) và Lead Ads từ Facebook. Vùng 🔒 4.
// - GET: Facebook xác minh webhook bằng FB_VERIFY_TOKEN.
// - POST: bắt buộc chữ ký X-Hub-Signature-256 đúng (HMAC bằng FB_APP_SECRET), giới hạn tần suất và kích thước.
// - Chỉ nhận sự kiện của page có trong FB_PAGE_TOKENS (page công ty).
// - Ghi qua hàm ingest_* (chỉ service_role). Khách vào KHO, leader phân bổ.
// - KHÔNG log tên, SĐT, nội dung tin nhắn, token. Log chỉ có số lượng và mã lỗi.
//
// Secrets (chủ dự án đặt bằng `supabase secrets set`, không ghi vào code):
//   FB_APP_SECRET, FB_VERIFY_TOKEN, FB_PAGE_TOKENS = {"<page_id>":"<page access token>"}, FB_GRAPH_VERSION (tùy chọn)
import { createClient } from 'npm:@supabase/supabase-js@2'
import { extractPhone, mapLeadFields, parsePageTokens, parseWebhook, RateLimiter, verifySignature } from '../_shared/facebook.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const APP_SECRET = Deno.env.get('FB_APP_SECRET') ?? ''
const VERIFY_TOKEN = Deno.env.get('FB_VERIFY_TOKEN') ?? ''
const PAGE_TOKENS = parsePageTokens(Deno.env.get('FB_PAGE_TOKENS'))
const GRAPH = `https://graph.facebook.com/${Deno.env.get('FB_GRAPH_VERSION') || 'v23.0'}`

const MAX_BODY_BYTES = 1024 * 1024
// Facebook gom nhiều sự kiện trong một request; 600 request/phút/instance là dư cho một fanpage.
const limiter = new RateLimiter(600, 60_000)

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })

async function graphGet(path: string, token: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${GRAPH}/${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) {
      console.error('facebook-webhook: Graph API lỗi', res.status)
      return null
    }
    return (await res.json()) as Record<string, unknown>
  } catch {
    console.error('facebook-webhook: Graph API không phản hồi')
    return null
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url)

  if (req.method === 'GET') {
    const ok =
      VERIFY_TOKEN !== '' &&
      url.searchParams.get('hub.mode') === 'subscribe' &&
      url.searchParams.get('hub.verify_token') === VERIFY_TOKEN
    const challenge = url.searchParams.get('hub.challenge') ?? ''
    return ok && /^[\w-]{1,128}$/.test(challenge) ? text(challenge, 200) : text('forbidden', 403)
  }
  if (req.method !== 'POST') return text('method_not_allowed', 405)

  if (!limiter.allow()) return text('rate_limited', 429)
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !APP_SECRET || PAGE_TOKENS.size === 0) {
    console.error('facebook-webhook: thiếu cấu hình')
    return text('server_misconfigured', 500)
  }
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return text('too_large', 413)

  const raw = await req.text()
  if (raw.length > MAX_BODY_BYTES) return text('too_large', 413)
  if (!(await verifySignature(raw, req.headers.get('X-Hub-Signature-256'), APP_SECRET))) {
    return text('invalid_signature', 401)
  }

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return text('invalid_body', 400)
  }

  const { messages, leads } = parseWebhook(payload)
  const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  let failed = 0

  for (const m of messages) {
    const token = PAGE_TOKENS.get(m.pageId)
    if (!token) continue
    const { data, error } = await db.rpc('ingest_facebook_message', {
      p_page_id: m.pageId,
      p_psid: m.psid,
      p_text: m.text,
      p_sent_at: m.sentAt,
      p_phone: extractPhone(m.text),
    })
    const row = Array.isArray(data) ? data[0] : null
    if (error || !row) {
      failed++
      console.error('facebook-webhook: ghi tin nhắn lỗi', error?.code ?? '')
      continue
    }
    if (row.needs_name) {
      const profile = await graphGet(`${encodeURIComponent(m.psid)}?fields=first_name,last_name,name`, token)
      const name =
        (typeof profile?.name === 'string' && profile.name) ||
        [profile?.last_name, profile?.first_name].filter((x) => typeof x === 'string' && x).join(' ')
      if (name) await db.rpc('set_social_contact_name', { p_contact_id: row.contact_id, p_name: name })
    }
  }

  for (const l of leads) {
    const token = PAGE_TOKENS.get(l.pageId)
    if (!token) continue
    const lead = await graphGet(`${encodeURIComponent(l.leadgenId)}?fields=field_data,form_id`, token)
    if (!lead) {
      failed++
      continue
    }
    const formId = typeof lead.form_id === 'string' ? lead.form_id : l.formId
    const form = formId ? await graphGet(`${encodeURIComponent(formId)}?fields=name`, token) : null
    const fields = mapLeadFields(lead.field_data)
    const { error } = await db.rpc('ingest_facebook_lead', {
      p_leadgen_id: l.leadgenId,
      p_page_id: l.pageId,
      p_form_id: formId ?? '',
      p_full_name: fields.fullName,
      p_phone: fields.phone,
      p_email: fields.email,
      p_campaign: typeof form?.name === 'string' ? `Lead Ads: ${form.name}` : 'Lead Ads',
    })
    if (error) {
      failed++
      console.error('facebook-webhook: ghi Lead Ads lỗi', error.code ?? '')
    }
  }

  // Lỗi tạm thời (DB, Graph API): trả 500 để Facebook gửi lại. Hàm ingest chống ghi trùng.
  return failed > 0 ? text('retry', 500) : text('EVENT_RECEIVED', 200)
})
