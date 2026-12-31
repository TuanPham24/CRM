import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UsersSection } from './UsersSection'

const mocks = vi.hoisted(() => ({
  setRole: vi.fn(),
  setActive: vi.fn(),
  createUser: vi.fn(),
  resetPassword: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: mocks.toastError } }))
vi.mock('@/features/auth/auth-context', () => ({
  useCurrentUser: () => ({ id: 'admin1', email: 'admin@crm.local', fullName: 'Quản Trị', role: 'admin' }),
}))
const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, error: null })
vi.mock('./api', () => ({
  useAdminUsers: () =>
    ok([
      { id: 'admin1', email: 'admin@crm.local', full_name: 'Quản Trị', is_active: true, deactivated_at: null, created_at: '', role: 'admin', teams: [] },
      { id: 's1', email: 'sale1@crm.local', full_name: 'Nguyễn Sale', is_active: true, deactivated_at: null, created_at: '', role: 'sale', teams: [{ team_id: 't1', is_leader: false }] },
      { id: 'n1', email: 'moi@crm.local', full_name: 'Người Mới', is_active: true, deactivated_at: null, created_at: '', role: null, teams: [] },
      { id: 'x1', email: 'nghi@crm.local', full_name: 'Đã Nghỉ', is_active: false, deactivated_at: '2026-12-01T03:00:00Z', created_at: '', role: 'sale', teams: [] },
    ]),
  useTeams: () => ok([{ id: 't1', name: 'Sale chung' }]),
  useSetUserRole: () => ({ mutateAsync: mocks.setRole }),
  useSetUserActive: () => ({ mutateAsync: mocks.setActive }),
  useCreateUser: () => ({ mutateAsync: mocks.createUser }),
  useResetPassword: () => ({ mutateAsync: mocks.resetPassword, isPending: false }),
}))

const row = (name: string) => screen.getByText(name).closest('tr') as HTMLElement

beforeEach(() => vi.clearAllMocks())

describe('UsersSection', () => {
  it('hiện vai trò, nhóm, trạng thái; không có nút thao tác trên chính mình', () => {
    render(<UsersSection />)
    expect(within(row('Nguyễn Sale')).getByText('Sale chung')).toBeInTheDocument()
    expect(within(row('Người Mới')).getByText('Chưa có vai trò')).toBeInTheDocument()
    expect(within(row('Đã Nghỉ')).getByText(/Đã khóa/)).toBeInTheDocument()
    expect(within(row('Đã Nghỉ')).getByRole('button', { name: 'Mở khóa' })).toBeInTheDocument()
    expect(within(row('Quản Trị')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('tìm không dấu theo tên', () => {
    render(<UsersSection />)
    fireEvent.change(screen.getByLabelText('Tìm người dùng'), { target: { value: 'nguyen' } })
    expect(screen.getByText('Nguyễn Sale')).toBeInTheDocument()
    expect(screen.queryByText('Người Mới')).not.toBeInTheDocument()
  })

  it('gán vai trò cho người mới: bắt buộc lý do rồi gọi hàm DB', async () => {
    render(<UsersSection />)
    fireEvent.click(within(row('Người Mới')).getByRole('button', { name: 'Vai trò' }))
    fireEvent.change(screen.getByLabelText('Vai trò mới'), { target: { value: 'sale_leader' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đổi vai trò' }))
    expect(await screen.findByText('Cần ghi lý do')).toBeInTheDocument()
    expect(mocks.setRole).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Lên trưởng nhóm' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đổi vai trò' }))
    await waitFor(() =>
      expect(mocks.setRole).toHaveBeenCalledWith({ userId: 'n1', role: 'sale_leader', reason: 'Lên trưởng nhóm' }),
    )
  })

  it('khóa tài khoản: báo lỗi tiếng Việt từ DB (ví dụ admin cuối cùng)', async () => {
    mocks.setActive.mockRejectedValue({ code: 'P0001', message: 'Không thể khóa admin cuối cùng' })
    render(<UsersSection />)
    fireEvent.click(within(row('Nguyễn Sale')).getByRole('button', { name: 'Khóa' }))
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Nghỉ việc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Khóa tài khoản' }))
    await waitFor(() => expect(mocks.setActive).toHaveBeenCalledWith({ userId: 's1', active: false, reason: 'Nghỉ việc' }))
    expect(mocks.toastError).toHaveBeenCalledWith('Không thể khóa admin cuối cùng')
  })

  it('tạo tài khoản sale: gửi đúng dữ liệu và hiện mật khẩu tạm một lần', async () => {
    mocks.createUser.mockResolvedValue({ user_id: 'u9', email: 'sale9@crm.local', temp_password: 'TamThoi2345ab' })
    render(<UsersSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Họ tên'), { target: { value: 'Sale Chín' } })
    fireEvent.change(within(dialog).getByLabelText('Email công ty'), { target: { value: 'sale9@crm.local' } })
    fireEvent.change(within(dialog).getByLabelText('Nhóm'), { target: { value: 't1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }))
    await waitFor(() =>
      expect(mocks.createUser).toHaveBeenCalledWith({ full_name: 'Sale Chín', email: 'sale9@crm.local', role: 'sale', team_id: 't1' }),
    )
    expect(await screen.findByDisplayValue('TamThoi2345ab')).toBeInTheDocument()
  })

  it('tạo tài khoản: không có lựa chọn admin, marketing không có ô nhóm', async () => {
    render(<UsersSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))
    const dialog = await screen.findByRole('dialog')
    const roleSelect = within(dialog).getByLabelText('Vai trò')
    expect(within(roleSelect).queryByRole('option', { name: 'Quản trị' })).not.toBeInTheDocument()
    fireEvent.change(roleSelect, { target: { value: 'marketing' } })
    expect(within(dialog).queryByLabelText('Nhóm')).not.toBeInTheDocument()
  })

  it('tạo tài khoản: email đã tồn tại thì báo lỗi, không đóng hộp thoại', async () => {
    mocks.createUser.mockRejectedValue({ code: 'email_exists' })
    render(<UsersSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Họ tên'), { target: { value: 'Trùng' } })
    fireEvent.change(within(dialog).getByLabelText('Email công ty'), { target: { value: 'sale1@crm.local' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }))
    expect(await within(dialog).findByText('Email này đã có tài khoản')).toBeInTheDocument()
  })
  it('đặt lại mật khẩu: chỉ có cho tài khoản không phải admin, đang hoạt động; hiện mật khẩu tạm một lần', async () => {
    mocks.resetPassword.mockResolvedValue({ temp_password: 'MoiTam2345abcd' })
    render(<UsersSection />)
    expect(within(row('Đã Nghỉ')).queryByRole('button', { name: 'Đặt lại MK' })).not.toBeInTheDocument()
    fireEvent.click(within(row('Nguyễn Sale')).getByRole('button', { name: 'Đặt lại MK' }))
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }))
    await waitFor(() => expect(mocks.resetPassword).toHaveBeenCalledWith('s1'))
    expect(await screen.findByDisplayValue('MoiTam2345abcd')).toBeInTheDocument()
  })
})
