/**
 * Phiên đăng nhập phía trình duyệt.
 *
 * - Access token (JWT ngắn hạn) CHỈ giữ trong bộ nhớ (biến module), không ghi localStorage/cookie.
 * - Refresh token nằm trong cookie HttpOnly do /api/auth đặt; JavaScript không đọc được.
 * - Tự làm mới trước khi hết hạn; nhiều lời gọi cùng lúc chỉ làm mới một lần.
 * - Đăng xuất ở một tab thì các tab khác cũng đăng xuất (BroadcastChannel).
 */

export type SessionUser = { id: string; email: string }
export type Session = { accessToken: string; expiresAt: number; user: SessionUser }
export type AuthApiError = { code: string; status: number }

const API = '/api/auth'
/** Làm mới khi còn dưới 2 phút. */
const REFRESH_MARGIN_S = 120

let current: Session | null = null
let inflight: Promise<Session | null> | null = null
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(s: Session | null) => void>()

const channel: BroadcastChannel | null =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('crm-auth') : null
channel?.addEventListener('message', (e: MessageEvent<string>) => {
  if (e.data === 'logout') setSession(null)
  if (e.data === 'login' && !current) void refreshSession()
})

const nowS = () => Math.floor(Date.now() / 1000)

function setSession(next: Session | null) {
  current = next
  if (timer) clearTimeout(timer)
  timer = null
  if (next) {
    const delay = Math.max(5, next.expiresAt - nowS() - REFRESH_MARGIN_S) * 1000
    timer = setTimeout(() => void refreshSession(), delay)
  }
  for (const fn of listeners) fn(next)
}

async function post(action: string, body?: unknown): Promise<Response> {
  return fetch(`${API}/${action}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CRM-Request': '1' },
    body: JSON.stringify(body ?? {}),
  })
}

async function toError(res: Response): Promise<AuthApiError> {
  let code = 'server_error'
  try {
    code = ((await res.json()) as { error?: string }).error ?? code
  } catch {
    // giữ server_error
  }
  return { code, status: res.status }
}

type ApiSession = { access_token: string; expires_at: number; user: SessionUser }
const fromApi = (d: ApiSession): Session => ({ accessToken: d.access_token, expiresAt: d.expires_at, user: d.user })

export function getSession(): Session | null {
  return current
}

export function onSessionChange(fn: (s: Session | null) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export async function login(email: string, password: string): Promise<Session> {
  const res = await post('login', { email, password })
  if (!res.ok) throw await toError(res)
  const session = fromApi((await res.json()) as ApiSession)
  setSession(session)
  channel?.postMessage('login')
  return session
}

/** Lấy access token mới bằng cookie refresh. null = chưa đăng nhập / phiên đã hết. */
export function refreshSession(): Promise<Session | null> {
  inflight ??= (async () => {
    try {
      const res = await post('refresh')
      if (res.status === 401) {
        setSession(null)
        return null
      }
      if (!res.ok) throw await toError(res)
      const session = fromApi((await res.json()) as ApiSession)
      setSession(session)
      return session
    } finally {
      inflight = null
    }
  })()
  return inflight
}

/** Dùng cho supabase-js (tùy chọn accessToken). Trả null khi chưa đăng nhập. */
export async function getAccessToken(): Promise<string | null> {
  if (current && current.expiresAt - nowS() > 60) return current.accessToken
  if (!current && !inflight) return null
  try {
    return (await refreshSession())?.accessToken ?? null
  } catch {
    return null
  }
}

export async function logout(): Promise<void> {
  try {
    await post('logout')
  } finally {
    setSession(null)
    channel?.postMessage('logout')
  }
}

/** Chỉ dùng trong test. */
export function __resetForTests() {
  if (timer) clearTimeout(timer)
  current = null
  inflight = null
  timer = null
  listeners.clear()
}
