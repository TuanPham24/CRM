import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SocialLeadsPage } from './SocialLeadsPage'

const state = vi.hoisted(() => ({ role: 'sale_leader' }))
const mocks = vi.hoisted(() => ({ convert: vi.fn(), ignore: vi.fn() }))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/auth/auth-context', () => ({
  useCurrentUser: () => ({ id: 'l1', email: 'leader@crm.local', fullName: 'Leader', role: state.role, mustChangePassword: false }),
}))
vi.mock('@/features/customers/api', () => ({
  useAssignableUsers: () => ({ data: [{ id: 's1', full_name: 'Sale Một', email: 'sale1@crm.local' }] }),
}))
vi.mock('./api', () => ({
  PAGE_SIZE: 50,
  useSocialContacts: () => ({
    isPending: false,
    isError: false,
    data: {
      total: 1,
      rows: [{ id: 'c1', display_name: 'Khách Messenger', first_message_excerpt: 'Cho hỏi giá', first_message_at: '2026-12-31T01:00:00Z', last_message_at: '2026-12-31T02:00:00Z', message_count: 3, status: 'new', customer_id: null, handled_at: null, handled_note: null }],
    },
  }),
  useConvertSocialContact: () => ({ mutateAsync: mocks.convert }),
  useIgnoreSocialContact: () => ({ mutateAsync: mocks.ignore }),
}))

const renderPage = () => render(<MemoryRouter><SocialLeadsPage /></MemoryRouter>)

beforeEach(() => {
  vi.clearAllMocks()
  state.role = 'sale_leader'
})

describe('SocialLeadsPage', () => {
  it('leader tạo khách: bắt buộc SĐT/email, gửi đúng dữ liệu và người được giao', async () => {
    mocks.convert.mockResolvedValue('cust-1')
    renderPage()
    expect(screen.getByText('Cho hỏi giá')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tạo khách' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('Họ tên')).toHaveValue('Khách Messenger')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo khách' }))
    expect(await within(dialog).findByText('Cần SĐT hoặc email')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('Số điện thoại'), { target: { value: '0900 000 001' } })
    fireEvent.change(within(dialog).getByLabelText('Giao cho'), { target: { value: 's1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo khách' }))
    await waitFor(() =>
      expect(mocks.convert).toHaveBeenCalledWith({ id: 'c1', values: { full_name: 'Khách Messenger', phone: '0900 000 001', email: '', owner_id: 's1' } }),
    )
  })

  it('ban giám đốc chỉ xem, không có nút xử lý', () => {
    state.role = 'director'
    renderPage()
    expect(screen.getByText('Khách Messenger')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tạo khách' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bỏ qua' })).not.toBeInTheDocument()
  })
})
