// Xử lý webhook Facebook (Messenger + Lead Ads). Thuần TypeScript + WebCrypto để Vitest test được.

const enc = new TextEncoder()

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** So sánh thời gian hằng (không lộ vị trí ký tự sai qua thời gian phản hồi). */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Kiểm tra header X-Hub-Signature-256 = "sha256=<HMAC-SHA256(app secret, raw body)>". */
export async function verifySignature(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header || !appSecret || !header.startsWith('sha256=')) return false
  const key = await crypto.subtle.importKey('raw', enc.encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const expected = toHex(await crypto.subtle.sign('HMAC', key, enc.encode(rawBody)))
  return safeEqual(header.slice('sha256='.length).toLowerCase(), expected)
}

/**
 * Tìm SĐT Việt Nam trong tin nhắn: di động 0[3|5|7|8|9]xxxxxxxx hoặc +84/84..., cho phép dấu cách/chấm/gạch.
 * Trả về dạng chuẩn hóa 0xxxxxxxxx hoặc null.
 */
export function extractPhone(text: string | null | undefined): string | null {
  if (!text) return null
  const re = /(?<!\d)(?:\+?84|0)[\s.-]?([35789](?:[\s.-]?\d){8})(?!\d)/
  const m = re.exec(text)
  if (!m?.[1]) return null
  return `0${m[1].replace(/\D/g, '')}`
}

export type MessageEvent = { pageId: string; psid: string; text: string; sentAt: string }
export type LeadEvent = { pageId: string; leadgenId: string; formId: string | null }

type Json = Record<string, unknown>
const obj = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : typeof v === 'number' ? String(v) : null)

/** Tách sự kiện cần xử lý từ payload webhook. Bỏ tin do page gửi (echo), tin không có người gửi. */
export function parseWebhook(payload: unknown): { messages: MessageEvent[]; leads: LeadEvent[] } {
  const messages: MessageEvent[] = []
  const leads: LeadEvent[] = []
  const root = obj(payload)
  if (!root || root.object !== 'page') return { messages, leads }

  for (const e of arr(root.entry)) {
    const entry = obj(e)
    if (!entry) continue
    const entryPage = str(entry.id)

    for (const m of arr(entry.messaging)) {
      const ev = obj(m)
      const message = obj(ev?.message)
      const psid = str(obj(ev?.sender)?.id)
      const pageId = str(obj(ev?.recipient)?.id) ?? entryPage
      if (!ev || !message || !psid || !pageId || message.is_echo === true || psid === pageId) continue
      const text = typeof message.text === 'string' ? message.text : arr(message.attachments).length > 0 ? '[Tệp đính kèm]' : ''
      const ts = typeof ev.timestamp === 'number' ? new Date(ev.timestamp).toISOString() : new Date().toISOString()
      messages.push({ pageId, psid, text, sentAt: ts })
    }

    for (const c of arr(entry.changes)) {
      const change = obj(c)
      const value = obj(change?.value)
      if (change?.field !== 'leadgen' || !value) continue
      const leadgenId = str(value.leadgen_id)
      const pageId = str(value.page_id) ?? entryPage
      if (leadgenId && pageId) leads.push({ pageId, leadgenId, formId: str(value.form_id) })
    }
  }
  return { messages, leads }
}

/** field_data của Lead Ads -> họ tên, SĐT, email. Nhận cả câu hỏi tùy chỉnh đặt tên tiếng Việt phổ biến. */
export function mapLeadFields(fieldData: unknown): { fullName: string; phone: string; email: string } {
  const values = new Map<string, string>()
  for (const f of arr(fieldData)) {
    const field = obj(f)
    const name = str(field?.name)?.toLowerCase()
    const value = str(arr(field?.values)[0])
    if (name && value) values.set(name, value.trim())
  }
  const pick = (...keys: string[]) => keys.map((k) => values.get(k)).find((v) => v) ?? ''
  const first = pick('first_name')
  const last = pick('last_name')
  return {
    fullName: pick('full_name', 'ho_ten', 'họ_tên', 'name') || `${last} ${first}`.trim(),
    phone: pick('phone_number', 'phone', 'so_dien_thoai', 'số_điện_thoại', 'sdt'),
    email: pick('email', 'work_email'),
  }
}

/** Secret FB_PAGE_TOKENS dạng JSON {"<page_id>": "<page access token>"}. Sai định dạng -> rỗng. */
export function parsePageTokens(raw: string | undefined): Map<string, string> {
  const map = new Map<string, string>()
  if (!raw) return map
  try {
    const parsed = obj(JSON.parse(raw))
    for (const [k, v] of Object.entries(parsed ?? {})) if (typeof v === 'string' && v) map.set(k, v)
  } catch {
    // Không log nội dung secret.
  }
  return map
}

/** Giới hạn tần suất đơn giản theo cửa sổ trượt (trong một instance của function). */
export class RateLimiter {
  private hits: number[] = []
  private readonly max: number
  private readonly windowMs: number
  constructor(max: number, windowMs: number) {
    this.max = max
    this.windowMs = windowMs
  }
  allow(now = Date.now()): boolean {
    this.hits = this.hits.filter((t) => now - t < this.windowMs)
    if (this.hits.length >= this.max) return false
    this.hits.push(now)
    return true
  }
}
