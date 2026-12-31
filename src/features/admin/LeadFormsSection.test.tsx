import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LeadFormsSection } from './LeadFormsSection'

const mocks = vi.hoisted(() => ({ create: vi.fn(), setActive: vi.fn(), rotate: vi.fn(), toastError: vi.fn() }))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: mocks.toastError } }))
vi.mock('@/lib/supabase', () => ({ WEBSITE_LEAD_URL: 'http://127.0.0.1:54321/functions/v1/website-lead' }))
vi.mock('@/features/customers/api', () => ({
  useLeadSources: () => ({ data: [{ id: 'src-web', name: 'Website / Landing page', is_self_sourced: false }, { id: 'src-sk', name: 'Sự kiện', is_self_sourced: false }] }),
}))
const form = {
  id: 'f1', name: 'Đăng ký workshop', source_id: 'src-sk', campaign: 'WS 01/2027', require_consent: true,
  consent_text_version: 'v1', key_hint: 'ab12', is_active: true, received_count: 12, last_received_at: null,
  created_at: '', source: { name: 'Sự kiện' },
}
vi.mock('./api', () => ({
  useLeadForms: () => ({ data: [form], isPending: false, isError: false, error: null }),
  useCreateLeadForm: () => ({ mutateAsync: mocks.create }),
  useSetLeadFormActive: () => ({ mutateAsync: mocks.setActive, isPending: false }),
  useRotateLeadFormKey: () => ({ mutateAsync: mocks.rotate, isPending: false }),
}))

const KEY = 'lf_' + 'c'.repeat(64)
beforeEach(() => vi.clearAllMocks())

describe('LeadFormsSection', () => {
  it('liệt kê form, chỉ hiện 4 ký tự cuối mã khóa', () => {
    render(<LeadFormsSection />)
    const row = screen.getByText('Đăng ký workshop').closest('tr') as HTMLElement
    expect(within(row).getByText(/…ab12/)).toBeInTheDocument()
    expect(within(row).getByText('Đang nhận')).toBeInTheDocument()
  })

  it('tạo form: gửi đúng dữ liệu, hiện mã khóa và địa chỉ nhận lead một lần', async () => {
    mocks.create.mockResolvedValue({ id: 'f2', key: KEY })
    render(<LeadFormsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Thêm form' }))
    fireEvent.change(screen.getByLabelText(/Tên form/), { target: { value: 'Form tư vấn' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo form' }))
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith({
        name: 'Form tư vấn', source_id: 'src-web', campaign: '', require_consent: true, consent_text_version: '',
      }),
    )
    expect(await screen.findByDisplayValue(KEY)).toBeInTheDocument()
    expect(screen.getByDisplayValue('http://127.0.0.1:54321/functions/v1/website-lead')).toBeInTheDocument()
  })

  it('đổi mã khóa và tắt form', async () => {
    mocks.rotate.mockResolvedValue(KEY)
    render(<LeadFormsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Tắt' }))
    await waitFor(() => expect(mocks.setActive).toHaveBeenCalledWith({ form, active: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mã khóa' }))
    await waitFor(() => expect(mocks.rotate).toHaveBeenCalledWith('f1'))
    expect(await screen.findByDisplayValue(KEY)).toBeInTheDocument()
  })
})
