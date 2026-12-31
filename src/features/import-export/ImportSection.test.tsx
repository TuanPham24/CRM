import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ImportSection } from './ImportSection'

const mocks = vi.hoisted(() => ({ checkDuplicates: vi.fn(), runImport: vi.fn() }))

vi.mock('@/features/auth/auth-context', () => ({
  useCurrentUser: () => ({ id: 'l1', email: 'leader@crm.local', fullName: 'Leader', role: 'sale_leader', mustChangePassword: false }),
}))
vi.mock('@/features/customers/api', () => ({
  useAssignableUsers: () => ({ data: [{ id: 's1', full_name: 'Sale Một', email: 'sale1@crm.local' }] }),
}))
vi.mock('./api', () => ({
  MAX_IMPORT_ROWS: 5000,
  useImportSources: () => ({ data: [{ id: 'src-fb', name: 'Facebook', code: 'facebook' }] }),
  checkDuplicates: mocks.checkDuplicates,
  runImport: mocks.runImport,
}))

function renderSection() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ImportSection />
    </QueryClientProvider>,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('ImportSection', () => {
  it('đọc CSV, xem trước lỗi/trùng, chỉ gửi dòng hợp lệ và giao đúng người', async () => {
    mocks.checkDuplicates.mockResolvedValue({ phones: new Set(['0988000001']), emails: new Set() })
    mocks.runImport.mockImplementation(async (_p, onProgress: (n: number) => void) => {
      onProgress(1)
      return { inserted: 1, duplicate: 0, errors: [] }
    })
    renderSection()

    fireEvent.change(screen.getByLabelText('Nguồn mặc định'), { target: { value: 'src-fb' } })
    fireEvent.change(screen.getByLabelText('Giao cho'), { target: { value: 's1' } })
    const csv = 'Họ tên,SĐT\nKhách Mới,0912345678\nĐã Có,0988000001\nSai,123\n'
    fireEvent.change(screen.getByLabelText('File Excel (.xlsx) hoặc CSV'), {
      target: { files: [new File([csv], 'khach.csv', { type: 'text/csv' })] },
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Xem trước' }))
    expect(await screen.findByText('1 dòng hợp lệ sẽ được nhập')).toBeInTheDocument()
    expect(screen.getByText('Trùng khách đã có, bỏ qua')).toBeInTheDocument()
    expect(screen.getByText('SĐT không hợp lệ')).toBeInTheDocument()
    expect(mocks.checkDuplicates).toHaveBeenCalledWith(['0912345678', '0988000001'], [])

    fireEvent.click(screen.getByRole('button', { name: 'Nhập 1 khách' }))
    await waitFor(() => expect(screen.getByText('Đã import xong')).toBeInTheDocument())
    const [params] = mocks.runImport.mock.calls[0] as [{ fileName: string; rows: Array<{ row_number: number }>; defaultSourceId: string; ownerId: string | null }]
    expect(params.fileName).toBe('khach.csv')
    expect(params.defaultSourceId).toBe('src-fb')
    expect(params.ownerId).toBe('s1')
    expect(params.rows.map((r) => r.row_number)).toEqual([2])
  })

  it('chưa chọn nguồn thì chưa cho chọn file; file sai định dạng thì báo lỗi', async () => {
    renderSection()
    expect(screen.getByLabelText('File Excel (.xlsx) hoặc CSV')).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Nguồn mặc định'), { target: { value: 'src-fb' } })
    fireEvent.change(screen.getByLabelText('File Excel (.xlsx) hoặc CSV'), {
      target: { files: [new File(['x'], 'khach.xls')] },
    })
    expect(await screen.findByText(/Chỉ hỗ trợ file .xlsx hoặc .csv/)).toBeInTheDocument()
  })
})
