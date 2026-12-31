// Kiểm tra dữ liệu lead từ Google Form / form website. Thuần TypeScript để Vitest test được.

export type WebsiteLead = {
  full_name: string
  phone: string
  email: string
  need: string
  campaign: string
  consent: boolean
  marketing_consent: boolean
}

const MAX = { full_name: 200, phone: 40, email: 254, need: 1000, campaign: 200 } as const

const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim()

const FALSE_VALUES = new Set(['', 'khong', 'khong dong y', 'no', 'false', '0', 'n'])

/**
 * Ô đồng ý: Google Form gửi chữ của lựa chọn đã tick ("Tôi đồng ý…"), để trống nếu không tick.
 * true/false (JSON) cũng nhận.
 */
export function parseConsent(v: unknown): boolean {
  if (typeof v === 'boolean') return v
  if (Array.isArray(v)) return v.some(parseConsent)
  if (typeof v !== 'string') return false
  return !FALSE_VALUES.has(fold(v))
}

const str = (v: unknown): string => {
  if (Array.isArray(v)) return v.filter((x) => typeof x === 'string').join(', ')
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''
}

/**
 * Trả về dữ liệu đã cắt gọn, hoặc:
 * - 'honeypot': ô bẫy bot có dữ liệu (bỏ qua, không ghi)
 * - mã lỗi ngắn (không chứa dữ liệu khách).
 */
export function parseWebsiteLead(
  body: unknown,
): { ok: true; value: WebsiteLead } | { ok: false; error: 'invalid_body' | 'honeypot' | 'too_long' | 'missing_contact' } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'invalid_body' }
  const b = body as Record<string, unknown>
  if (str(b.website) !== '') return { ok: false, error: 'honeypot' }

  const value: WebsiteLead = {
    full_name: str(b.full_name).replace(/\s+/g, ' '),
    phone: str(b.phone),
    email: str(b.email),
    need: str(b.need),
    campaign: str(b.campaign),
    consent: parseConsent(b.consent),
    marketing_consent: parseConsent(b.marketing_consent),
  }
  for (const [k, max] of Object.entries(MAX) as Array<[keyof typeof MAX, number]>) {
    if (value[k].length > max) return { ok: false, error: 'too_long' }
  }
  if (value.phone === '' && value.email === '') return { ok: false, error: 'missing_contact' }
  return { ok: true, value }
}

/** SHA-256 dạng hex (Web Crypto, chạy được trên Deno và Node). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const LEAD_KEY_RE = /^lf_[0-9a-f]{64}$/
