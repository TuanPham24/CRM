import { QueryClient } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const mocks = vi.hoisted(() => {
  type S = { accessToken: string; expiresAt: number; user: { id: string; email: string } } | null
  const listeners = new Set<(s: S) => void>()
  let current: S = null
  const set = (s: S) => {
    current = s
    listeners.forEach((fn) => fn(s))
  }
  return {
    set,
    /** Phiên mà cookie refresh (giả lập) sẽ khôi phục được khi mở trang. */
    restorable: null as S,
    rpc: vi.fn(),
    profile: vi.fn(),
    authSession: {
      getSession: () => current,
      onSessionChange: (fn: (s: S) => void) => {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
      refreshSession: vi.fn(async () => {
        set(mocks.restorable)
        return mocks.restorable
      }),
      login: vi.fn(),
      logout: vi.fn(async () => set(null)),
      getAccessToken: async () => current?.accessToken ?? null,
      reset: () => {
        current = null
        listeners.clear()
      },
    },
  }
})

vi.mock('@/lib/auth-session', () => mocks.authSession)

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }),
    }),
  },
}))

function renderApp() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<App queryClient={queryClient} />)
}

const session = { accessToken: 'a1', expiresAt: 2_000_000_000, user: { id: 'u1', email: 'sale1@crm.local' } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authSession.reset()
  mocks.restorable = null
  window.history.pushState({}, '', '/')
})

describe('App', () => {
  it('chưa đăng nhập thì chuyển tới trang đăng nhập', async () => {
    renderApp()
    expect(await screen.findByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/dang-nhap')
  })

  it('báo lỗi tiếng Việt khi sai mật khẩu và kiểm tra dữ liệu nhập', async () => {
    mocks.authSession.login.mockRejectedValue({ code: 'invalid_credentials', status: 401 })
    renderApp()

    fireEvent.click(await screen.findByRole('button', { name: 'Đăng nhập' }))
    expect(await screen.findByText('Nhập email')).toBeInTheDocument()
    expect(mocks.authSession.login).not.toHaveBeenCalled()

    fireEvent.input(screen.getByLabelText('Email'), { target: { value: 'sale1@crm.local' } })
    fireEvent.input(screen.getByLabelText('Mật khẩu'), { target: { value: 'sai-mat-khau' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))
    expect(await screen.findByText('Email hoặc mật khẩu không đúng')).toBeInTheDocument()
  })

  it('marketing đăng nhập: thấy lời chào, không có menu và trang khách hàng', async () => {
    mocks.restorable = session
    mocks.rpc.mockResolvedValue({ data: 'marketing', error: null })
    mocks.profile.mockResolvedValue({ data: { full_name: 'Marketing Test' }, error: null })
    window.history.pushState({}, '', '/khach-hang')
    renderApp()
    expect(await screen.findByRole('heading', { name: 'Xin chào, Marketing Test' })).toBeInTheDocument()
    expect(screen.getByText(/vai trò Marketing/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Khách hàng' })).not.toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('tài khoản bị khóa (không có vai trò) thì không vào được hệ thống', async () => {
    mocks.restorable = session
    mocks.rpc.mockResolvedValue({ data: null, error: null })
    mocks.profile.mockResolvedValue({ data: null, error: null })
    renderApp()
    expect(await screen.findByRole('heading', { name: 'Tài khoản chưa thể sử dụng' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})
