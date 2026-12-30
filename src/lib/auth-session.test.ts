import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetForTests,
  getAccessToken,
  getSession,
  login,
  logout,
  onSessionChange,
  refreshSession,
} from './auth-session'

const apiSession = (token: string, expiresIn = 3600) => ({
  access_token: token,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  user: { id: 'u1', email: 'sale1@crm.local' },
})

const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  __resetForTests()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('auth-session', () => {
  it('đăng nhập: gửi header chống CSRF, giữ access token trong bộ nhớ, không ghi localStorage', async () => {
    fetchMock.mockResolvedValue(respond(200, apiSession('a1')))
    await login('sale1@crm.local', 'x')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/auth/login')
    expect(init.headers['X-CRM-Request']).toBe('1')
    expect(init.credentials).toBe('same-origin')
    expect(getSession()?.accessToken).toBe('a1')
    expect(await getAccessToken()).toBe('a1')
    expect(JSON.stringify({ ...localStorage })).not.toContain('a1')
  })

  it('sai mật khẩu: ném lỗi có mã, không có phiên', async () => {
    fetchMock.mockResolvedValue(respond(401, { error: 'invalid_credentials' }))
    await expect(login('a@b.c', 'sai')).rejects.toEqual({ code: 'invalid_credentials', status: 401 })
    expect(getSession()).toBeNull()
  })

  it('nhiều lời gọi làm mới cùng lúc chỉ gọi API một lần', async () => {
    fetchMock.mockResolvedValue(respond(200, apiSession('a2')))
    const [s1, s2, s3] = await Promise.all([refreshSession(), refreshSession(), refreshSession()])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(s1?.accessToken).toBe('a2')
    expect(s2).toBe(s1)
    expect(s3).toBe(s1)
  })

  it('token sắp hết hạn thì tự làm mới trước khi trả về', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, apiSession('cu', 30)))
    await login('a@b.c', 'x')
    fetchMock.mockResolvedValueOnce(respond(200, apiSession('moi')))
    expect(await getAccessToken()).toBe('moi')
    expect(fetchMock.mock.calls[1]![0]).toBe('/api/auth/refresh')
  })

  it('chưa đăng nhập thì không gọi API, trả null', async () => {
    expect(await getAccessToken()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('phiên hết (401 khi làm mới) thì báo đăng xuất cho người nghe', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, apiSession('a1')))
    await login('a@b.c', 'x')
    const seen: Array<string | null> = []
    onSessionChange((s) => seen.push(s?.accessToken ?? null))
    fetchMock.mockResolvedValueOnce(respond(401, { error: 'unauthorized' }))
    expect(await refreshSession()).toBeNull()
    expect(seen).toEqual([null])
  })

  it('tự hẹn giờ làm mới trước khi hết hạn', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(respond(200, apiSession('a1', 3600)))
    await login('a@b.c', 'x')
    fetchMock.mockResolvedValueOnce(respond(200, apiSession('a2', 3600)))
    await vi.advanceTimersByTimeAsync((3600 - 120) * 1000 + 10)
    expect(getSession()?.accessToken).toBe('a2')
  })

  it('đăng xuất: gọi API và xóa phiên kể cả khi API lỗi', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, apiSession('a1')))
    await login('a@b.c', 'x')
    fetchMock.mockRejectedValueOnce(new Error('Failed to fetch'))
    await expect(logout()).rejects.toThrow()
    expect(getSession()).toBeNull()
  })
})
