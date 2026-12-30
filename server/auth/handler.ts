/**
 * BFF xác thực (Backend-for-Frontend) — chạy cùng tên miền với frontend
 * (Vercel Function ở production, middleware Vite ở local).
 *
 * - Refresh token CHỈ nằm trong cookie HttpOnly + SameSite=Strict (+ Secure khi HTTPS),
 *   JavaScript ở trình duyệt không đọc được → XSS không lấy được phiên dài hạn.
 * - Access token (JWT ngắn hạn) trả về trong body, frontend giữ trong bộ nhớ.
 * - Chống CSRF: chỉ nhận POST JSON, cùng Origin, có header X-CRM-Request.
 * - Chỉ dùng anon key (công khai). KHÔNG dùng service_role.
 * - Không log email, mật khẩu, token.
 */

export const REFRESH_COOKIE = 'crm_rt'
export const COOKIE_PATH = '/api/auth'
/** Cookie hết hạn sau 7 ngày không dùng (mỗi lần làm mới sẽ gia hạn). */
export const COOKIE_MAX_AGE = 7 * 24 * 60 * 60
export const CSRF_HEADER = 'x-crm-request'

export type AuthConfig = {
  supabaseUrl: string
  anonKey: string
  /** Origin khác được phép (ngoài origin của chính request). */
  allowedOrigins?: string[]
  fetch?: typeof fetch
  rateLimiter?: RateLimiter
}

export type AuthErrorCode =
  | 'invalid_request'
  | 'invalid_credentials'
  | 'rate_limited'
  | 'forbidden'
  | 'unauthorized'
  | 'server_error'

type SupabaseTokenResponse = {
  access_token: string
  refresh_token: string
  expires_at?: number
  expires_in: number
  user: { id: string; email?: string }
}

// ---------------------------------------------------------------------------
// Giới hạn đăng nhập sai (trong bộ nhớ của từng instance — xem docs/auth-session.md)
// ---------------------------------------------------------------------------
export class RateLimiter {
  private hits = new Map<string, number[]>()
  private readonly limit: number
  private readonly windowMs: number
  private readonly now: () => number

  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit
    this.windowMs = windowMs
    this.now = now
  }

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs
    const list = (this.hits.get(key) ?? []).filter((t) => t > cutoff)
    if (list.length) this.hits.set(key, list)
    else this.hits.delete(key)
    return list
  }

  isBlocked(key: string): boolean {
    return this.recent(key).length >= this.limit
  }

  fail(key: string): void {
    const list = this.recent(key)
    list.push(this.now())
    this.hits.set(key, list)
    // Giữ bộ nhớ nhỏ.
    if (this.hits.size > 10_000) this.hits.clear()
  }

  reset(key: string): void {
    this.hits.delete(key)
  }
}

/** 5 lần sai / 15 phút cho mỗi (IP, email); 30 lần sai / 15 phút cho mỗi IP. */
const defaultLimiter = new RateLimiter(5, 15 * 60_000)
const defaultIpLimiter = new RateLimiter(30, 15 * 60_000)

// ---------------------------------------------------------------------------
// Tiện ích
// ---------------------------------------------------------------------------
function json(status: number, body: unknown, extraHeaders: [string, string][] = []): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  for (const [k, v] of extraHeaders) headers.append(k, v)
  return new Response(JSON.stringify(body), { status, headers })
}

function error(status: number, code: AuthErrorCode, extra: [string, string][] = []): Response {
  return json(status, { error: code }, extra)
}

function isHttps(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto')
  if (proto) return proto.split(',')[0]!.trim() === 'https'
  return new URL(req.url).protocol === 'https:'
}

export function buildRefreshCookie(token: string, secure: boolean): string {
  return [
    `${REFRESH_COOKIE}=${encodeURIComponent(token)}`,
    `Path=${COOKIE_PATH}`,
    `Max-Age=${COOKIE_MAX_AGE}`,
    'HttpOnly',
    'SameSite=Strict',
    secure ? 'Secure' : null,
  ]
    .filter(Boolean)
    .join('; ')
}

export function clearRefreshCookie(secure: boolean): string {
  return [
    `${REFRESH_COOKIE}=`,
    `Path=${COOKIE_PATH}`,
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Strict',
    secure ? 'Secure' : null,
  ]
    .filter(Boolean)
    .join('; ')
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get('cookie')
  if (!header) return null
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) {
      try {
        return decodeURIComponent(rest.join('='))
      } catch {
        return null
      }
    }
  }
  return null
}

function clientIp(req: Request): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  )
}

/** Chống CSRF: cùng origin + header tùy chỉnh (trình duyệt không gửi header này cross-site nếu không qua CORS). */
function passesCsrf(req: Request, cfg: AuthConfig): boolean {
  if (req.headers.get(CSRF_HEADER) !== '1') return false
  const fetchSite = req.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin') return false
  const origin = req.headers.get('origin')
  if (!origin) return false
  const self = new URL(req.url).origin
  return origin === self || (cfg.allowedOrigins ?? []).includes(origin)
}

function publicSession(t: SupabaseTokenResponse) {
  const expiresAt = t.expires_at ?? Math.floor(Date.now() / 1000) + t.expires_in
  // KHÔNG trả refresh_token ra body.
  return {
    access_token: t.access_token,
    expires_at: expiresAt,
    user: { id: t.user.id, email: t.user.email ?? '' },
  }
}

async function callToken(
  cfg: AuthConfig,
  grant: 'password' | 'refresh_token',
  body: Record<string, string>,
  ip: string,
): Promise<{ ok: true; data: SupabaseTokenResponse } | { ok: false; status: number }> {
  const doFetch = cfg.fetch ?? fetch
  const res = await doFetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=${grant}`, {
    method: 'POST',
    headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify(body),
  })
  if (!res.ok) return { ok: false, status: res.status }
  return { ok: true, data: (await res.json()) as SupabaseTokenResponse }
}

// ---------------------------------------------------------------------------
// Các thao tác
// ---------------------------------------------------------------------------
async function login(req: Request, cfg: AuthConfig, secure: boolean): Promise<Response> {
  let email: unknown
  let password: unknown
  try {
    ;({ email, password } = (await req.json()) as { email?: unknown; password?: unknown })
  } catch {
    return error(400, 'invalid_request')
  }
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password
      || email.length > 254 || password.length > 200) {
    return error(400, 'invalid_request')
  }

  const ip = clientIp(req)
  const key = `${ip}|${email.trim().toLowerCase()}`
  const limiter = cfg.rateLimiter ?? defaultLimiter
  const ipLimiter = cfg.rateLimiter ? null : defaultIpLimiter
  if (limiter.isBlocked(key) || ipLimiter?.isBlocked(ip)) return error(429, 'rate_limited')

  const r = await callToken(cfg, 'password', { email: email.trim(), password }, ip)
  if (!r.ok) {
    if (r.status === 429) return error(429, 'rate_limited')
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      limiter.fail(key)
      ipLimiter?.fail(ip)
      return error(401, 'invalid_credentials')
    }
    console.error('[auth] upstream login error', r.status)
    return error(502, 'server_error')
  }
  limiter.reset(key)
  return json(200, publicSession(r.data), [['Set-Cookie', buildRefreshCookie(r.data.refresh_token, secure)]])
}

async function refresh(req: Request, cfg: AuthConfig, secure: boolean): Promise<Response> {
  const token = readCookie(req, REFRESH_COOKIE)
  if (!token) return error(401, 'unauthorized')
  const r = await callToken(cfg, 'refresh_token', { refresh_token: token }, clientIp(req))
  if (!r.ok) {
    if (r.status >= 500) {
      console.error('[auth] upstream refresh error', r.status)
      return error(502, 'server_error')
    }
    // Token hết hạn / bị thu hồi / dùng lại → xóa cookie, buộc đăng nhập lại.
    return error(401, 'unauthorized', [['Set-Cookie', clearRefreshCookie(secure)]])
  }
  // Refresh token được xoay vòng: luôn ghi đè cookie bằng token mới.
  return json(200, publicSession(r.data), [['Set-Cookie', buildRefreshCookie(r.data.refresh_token, secure)]])
}

async function logout(req: Request, cfg: AuthConfig, secure: boolean): Promise<Response> {
  const token = readCookie(req, REFRESH_COOKIE)
  if (token) {
    // Đổi refresh token lấy access token mới rồi thu hồi phiên ở Supabase.
    const r = await callToken(cfg, 'refresh_token', { refresh_token: token }, clientIp(req))
    if (r.ok) {
      const doFetch = cfg.fetch ?? fetch
      await doFetch(`${cfg.supabaseUrl}/auth/v1/logout?scope=local`, {
        method: 'POST',
        headers: { apikey: cfg.anonKey, Authorization: `Bearer ${r.data.access_token}` },
      }).catch(() => undefined)
    }
  }
  return json(200, { ok: true }, [['Set-Cookie', clearRefreshCookie(secure)]])
}

/** Xử lý POST /api/auth/{login|refresh|logout}. */
export async function handleAuthRequest(req: Request, action: string, cfg: AuthConfig): Promise<Response> {
  if (req.method !== 'POST') return error(405, 'invalid_request', [['Allow', 'POST']])
  if (!(req.headers.get('content-type') ?? '').startsWith('application/json')) {
    return error(415, 'invalid_request')
  }
  if (!passesCsrf(req, cfg)) return error(403, 'forbidden')

  const secure = isHttps(req)
  try {
    switch (action) {
      case 'login':
        return await login(req, cfg, secure)
      case 'refresh':
        return await refresh(req, cfg, secure)
      case 'logout':
        return await logout(req, cfg, secure)
      default:
        return error(404, 'invalid_request')
    }
  } catch {
    console.error('[auth] unexpected error', action)
    return error(500, 'server_error')
  }
}

function isServiceRoleJwt(key: string): boolean {
  const payload = key.split('.')[1]
  if (!payload) return false
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { role?: unknown }
    return decoded.role === 'service_role'
  } catch {
    return false
  }
}

/** Đọc cấu hình từ biến môi trường server (chỉ URL + anon key công khai). */
export function configFromEnv(env: Record<string, string | undefined>): AuthConfig {
  const supabaseUrl = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY
  if (!supabaseUrl || !anonKey) throw new Error('Thiếu SUPABASE_URL / SUPABASE_ANON_KEY cho API xác thực')
  if (anonKey.startsWith('sb_secret_') || isServiceRoleJwt(anonKey)) {
    throw new Error('Không được dùng secret/service_role key cho API xác thực')
  }
  const allowedOrigins = (env.AUTH_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return { supabaseUrl: supabaseUrl.replace(/\/$/, ''), anonKey, allowedOrigins }
}
