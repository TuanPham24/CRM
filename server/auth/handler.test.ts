// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { configFromEnv, handleAuthRequest, RateLimiter, REFRESH_COOKIE, type AuthConfig } from './handler.js'

const ORIGIN = 'http://127.0.0.1:5173'

function req(action: string, opts: { body?: unknown; cookie?: string; headers?: Record<string, string>; method?: string } = {}) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    origin: ORIGIN,
    'x-crm-request': '1',
    ...(opts.cookie ? { cookie: opts.cookie } : {}),
    ...opts.headers,
  }
  return new Request(`${ORIGIN}/api/auth/${action}`, {
    method: opts.method ?? 'POST',
    headers,
    body: opts.method === 'GET' ? undefined : JSON.stringify(opts.body ?? {}),
  })
}

const tokenBody = (rt: string) => ({
  access_token: 'access-' + rt,
  refresh_token: rt,
  expires_in: 3600,
  expires_at: 2_000_000_000,
  user: { id: 'u1', email: 'sale1@crm.local' },
})

function config(fetchImpl: (url: string, init: RequestInit) => Promise<Response>, limiter = new RateLimiter(5, 60_000)): AuthConfig {
  return { supabaseUrl: 'http://supabase.test', anonKey: 'anon', fetch: vi.fn(fetchImpl) as unknown as typeof fetch, rateLimiter: limiter }
}

const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
const fail = (status: number) => Promise.resolve(new Response('{}', { status }))

describe('login', () => {
  it('đặt refresh token vào cookie HttpOnly, không trả refresh token trong body', async () => {
    const res = await handleAuthRequest(req('login', { body: { email: 'sale1@crm.local', password: 'x' } }), 'login', config(() => ok(tokenBody('rt1'))))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ access_token: 'access-rt1', expires_at: 2_000_000_000, user: { id: 'u1', email: 'sale1@crm.local' } })
    expect(body).not.toHaveProperty('refresh_token')
    expect(JSON.stringify(body)).not.toContain('"rt1"')
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain(`${REFRESH_COOKIE}=rt1`)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Path=/api/auth')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('đặt cờ Secure khi chạy HTTPS', async () => {
    const r = req('login', { body: { email: 'a@b.c', password: 'x' }, headers: { 'x-forwarded-proto': 'https' } })
    const res = await handleAuthRequest(r, 'login', config(() => ok(tokenBody('rt1'))))
    expect(res.headers.get('set-cookie')).toContain('Secure')
  })

  it('sai mật khẩu: 401 invalid_credentials, không đặt cookie', async () => {
    const res = await handleAuthRequest(req('login', { body: { email: 'a@b.c', password: 'sai' } }), 'login', config(() => fail(400)))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'invalid_credentials' })
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('chặn sau 5 lần sai liên tiếp với cùng email (429), không gọi Supabase nữa', async () => {
    const cfg = config(() => fail(400))
    for (let i = 0; i < 5; i++) {
      await handleAuthRequest(req('login', { body: { email: 'A@b.c', password: 'sai' } }), 'login', cfg)
    }
    const res = await handleAuthRequest(req('login', { body: { email: 'a@b.c', password: 'dung' } }), 'login', cfg)
    expect(res.status).toBe(429)
    expect(cfg.fetch).toHaveBeenCalledTimes(5)
  })

  it('từ chối dữ liệu sai kiểu', async () => {
    const res = await handleAuthRequest(req('login', { body: { email: 123, password: 'x' } }), 'login', config(() => ok(tokenBody('x'))))
    expect(res.status).toBe(400)
  })
})

describe('chống CSRF', () => {
  const cfg = () => config(() => ok(tokenBody('rt1')))

  it('thiếu header X-CRM-Request: 403', async () => {
    const r = new Request(`${ORIGIN}/api/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: `${REFRESH_COOKIE}=rt1` }, body: '{}' })
    expect((await handleAuthRequest(r, 'refresh', cfg())).status).toBe(403)
  })

  it('Origin khác tên miền: 403', async () => {
    const r = req('refresh', { cookie: `${REFRESH_COOKIE}=rt1`, headers: { origin: 'https://evil.example' } })
    expect((await handleAuthRequest(r, 'refresh', cfg())).status).toBe(403)
  })

  it('Sec-Fetch-Site cross-site: 403', async () => {
    const r = req('refresh', { cookie: `${REFRESH_COOKIE}=rt1`, headers: { 'sec-fetch-site': 'cross-site' } })
    expect((await handleAuthRequest(r, 'refresh', cfg())).status).toBe(403)
  })

  it('không phải JSON (form submit): 415; không phải POST: 405', async () => {
    const r = req('refresh', { headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    expect((await handleAuthRequest(r, 'refresh', cfg())).status).toBe(415)
    expect((await handleAuthRequest(req('refresh', { method: 'GET' }), 'refresh', cfg())).status).toBe(405)
  })
})

describe('refresh', () => {
  it('không có cookie: 401', async () => {
    const res = await handleAuthRequest(req('refresh'), 'refresh', config(() => ok(tokenBody('x'))))
    expect(res.status).toBe(401)
  })

  it('xoay vòng: gửi token cũ lên Supabase, ghi cookie bằng token mới', async () => {
    const cfg = config(() => ok(tokenBody('rt2')))
    const res = await handleAuthRequest(req('refresh', { cookie: `other=1; ${REFRESH_COOKIE}=rt1` }), 'refresh', cfg)
    expect(res.status).toBe(200)
    const [url, init] = (cfg.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!
    expect(url).toBe('http://supabase.test/auth/v1/token?grant_type=refresh_token')
    expect(JSON.parse(init.body)).toEqual({ refresh_token: 'rt1' })
    expect(res.headers.get('set-cookie')).toContain(`${REFRESH_COOKIE}=rt2`)
  })

  it('token bị thu hồi/hết hạn: 401 và xóa cookie', async () => {
    const res = await handleAuthRequest(req('refresh', { cookie: `${REFRESH_COOKIE}=old` }), 'refresh', config(() => fail(400)))
    expect(res.status).toBe(401)
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
  })
})

describe('logout', () => {
  it('thu hồi phiên ở Supabase và xóa cookie', async () => {
    const calls: string[] = []
    const cfg = config((url) => {
      calls.push(url)
      return url.includes('/logout') ? Promise.resolve(new Response(null, { status: 204 })) : ok(tokenBody('rt2'))
    })
    const res = await handleAuthRequest(req('logout', { cookie: `${REFRESH_COOKIE}=rt1` }), 'logout', cfg)
    expect(res.status).toBe(200)
    expect(calls[1]).toBe('http://supabase.test/auth/v1/logout?scope=local')
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
  })
})

describe('configFromEnv', () => {
  it('từ chối secret key và service_role key', () => {
    expect(() => configFromEnv({ SUPABASE_URL: 'http://x', SUPABASE_ANON_KEY: 'sb_secret_abc' })).toThrow()
    const payload = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')
    expect(() => configFromEnv({ SUPABASE_URL: 'http://x', SUPABASE_ANON_KEY: `h.${payload}.s` })).toThrow()
  })

  it('dùng biến VITE_ khi không có biến riêng cho server', () => {
    expect(configFromEnv({ VITE_SUPABASE_URL: 'http://x/', VITE_SUPABASE_ANON_KEY: 'anon' })).toMatchObject({ supabaseUrl: 'http://x', anonKey: 'anon' })
  })
})
