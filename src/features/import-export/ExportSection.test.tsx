import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ExportSection } from './ExportSection'

const mocks = vi.hoisted(() => ({ exportCustomers: vi.fn(), toastSuccess: vi.fn() }))

vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: vi.fn() } }))
vi.mock('@/features/customers/api', () => ({
  useAssignableUsers: () => ({ data: [{ id: 's1', full_name: 'Sale Một', email: 'sale1@crm.local' }] }),
}))
vi.mock('./api', () => ({
  useImportSources: () => ({ data: [{ id: 'src-fb', name: 'Facebook', code: 'facebook' }] }),
  useExportLogs: () => ({
    isPending: false,
    data: [{ id: 'l1', row_count: 12, filters: { owner: 'unassigned', source_id: 'src-fb' }, created_at: '2026-12-31T02:00:00Z', created_by: 'd1', created_by_name: 'Giám Đốc' }],
  }),
  exportCustomers: mocks.exportCustomers,
}))

beforeEach(() => {
  vi.clearAllMocks()
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})

function renderSection() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ExportSection />
    </QueryClientProvider>,
  )
}

describe('ExportSection', () => {
  it('gửi đúng bộ lọc, tải file và báo số dòng', async () => {
    mocks.exportCustomers.mockResolvedValue({ csv: 'Họ tên\r\n', rowCount: 3 })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderSection()
    fireEvent.change(screen.getByLabelText('Người phụ trách'), { target: { value: 'unassigned' } })
    fireEvent.change(screen.getByLabelText('Nguồn'), { target: { value: 'src-fb' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }))
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('Đã xuất 3 khách'))
    expect(mocks.exportCustomers).toHaveBeenCalledWith({ consult_status: '', source_id: 'src-fb', owner: 'unassigned', created_from: '', created_to: '' })
    expect(click).toHaveBeenCalled()
  })

  it('hiện nhật ký xuất với người xuất và bộ lọc dễ đọc', () => {
    renderSection()
    expect(screen.getByText('Giám Đốc')).toBeInTheDocument()
    expect(screen.getByText('Facebook, Kho')).toBeInTheDocument()
  })

  it('không có quyền thì báo lỗi', async () => {
    mocks.exportCustomers.mockRejectedValue({ code: '42501' })
    renderSection()
    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }))
    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument()
  })
})
