import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BulkTransferDialog } from './BulkTransferDialog'

const mocks = vi.hoisted(() => ({ bulk: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }))

vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock('./api', () => ({
  useAssignableUsers: () => ({ data: [{ id: 's1', full_name: '', email: 'sale1@crm.local' }] }),
  useTransferCustomersBulk: () => ({ mutateAsync: mocks.bulk }),
}))

beforeEach(() => vi.clearAllMocks())

describe('BulkTransferDialog', () => {
  it('bắt buộc lý do; giao cho sale gửi đúng danh sách và báo số khách bỏ qua', async () => {
    mocks.bulk.mockResolvedValue({ transferred: 2, skipped: 1 })
    const onDone = vi.fn()
    render(<BulkTransferDialog ids={['c1', 'c2', 'c3']} onOpenChange={vi.fn()} onDone={onDone} />)
    expect(screen.getByText('Giao 3 khách đã chọn')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }))
    expect(await screen.findByText('Cần ghi lý do')).toBeInTheDocument()
    expect(mocks.bulk).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Người nhận'), { target: { value: 's1' } })
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Phân bổ lead workshop' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }))
    await waitFor(() =>
      expect(mocks.bulk).toHaveBeenCalledWith({ ids: ['c1', 'c2', 'c3'], newOwnerId: 's1', reason: 'Phân bổ lead workshop' }),
    )
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Đã giao 2 khách (1 khách đã thuộc người này, bỏ qua)')
    expect(onDone).toHaveBeenCalled()
  })

  it('để trống người nhận = thu hồi về kho; lỗi DB hiện tiếng Việt', async () => {
    mocks.bulk.mockRejectedValue({ code: 'P0001', message: 'Khách thứ 2 trong danh sách: Không tìm thấy khách' })
    render(<BulkTransferDialog ids={['c1', 'c2']} onOpenChange={vi.fn()} onDone={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'Thu hồi' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }))
    await waitFor(() => expect(mocks.bulk).toHaveBeenCalledWith({ ids: ['c1', 'c2'], newOwnerId: null, reason: 'Thu hồi' }))
    expect(mocks.toastError).toHaveBeenCalledWith('Khách thứ 2 trong danh sách: Không tìm thấy khách')
  })
})
