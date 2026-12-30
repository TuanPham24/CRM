import { QueryClient } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  rpc: vi.fn(),
  profile: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithPassword: mocks.signInWithPassword,
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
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

const session = { user: { id: 'u1', email: 'sale1@crm.local' } }

beforeEach(() => {
  vi.clearAllMocks()
  window.history.pushState({}, '', '/')
})

describe('App', () => {
  it('chưa đăng nhập thì chuyển tới trang đăng nhập', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } })
    renderApp()
    expect(await screen.findByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/dang-nhap')
  })

  it('báo lỗi tiếng Việt khi sai mật khẩu và kiểm tra dữ liệu nhập', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } })
    mocks.signInWithPassword.mockResolvedValue({
      error: { message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' },
    })
    renderApp()

    fireEvent.click(await screen.findByRole('button', { name: 'Đăng nhập' }))
    expect(await screen.findByText('Nhập email')).toBeInTheDocument()
    expect(mocks.signInWithPassword).not.toHaveBeenCalled()

    fireEvent.input(screen.getByLabelText('Email'), { target: { value: 'sale1@crm.local' } })
    fireEvent.input(screen.getByLabelText('Mật khẩu'), { target: { value: 'sai-mat-khau' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))
    expect(await screen.findByText('Email hoặc mật khẩu không đúng')).toBeInTheDocument()
  })

  it('marketing đăng nhập: thấy lời chào, không có menu và trang khách hàng', async () => {
    mocks.getSession.mockResolvedValue({ data: { session } })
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
    mocks.getSession.mockResolvedValue({ data: { session } })
    mocks.rpc.mockResolvedValue({ data: null, error: null })
    mocks.profile.mockResolvedValue({ data: null, error: null })
    renderApp()
    expect(await screen.findByRole('heading', { name: 'Tài khoản chưa thể sử dụng' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})
