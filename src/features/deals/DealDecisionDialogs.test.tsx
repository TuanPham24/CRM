import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Deal } from './api'
import { DealLostDialog, DealWonDialog } from './DealDecisionDialogs'

const mocks = vi.hoisted(() => ({
  submit: vi.fn(),
  approve: vi.fn(),
  lost: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('./api', () => ({
  // Giả lập: tháng 01/2026 đã khóa sổ → ghi sang 02/2026.
  useRevenueMonthFor: (date: string) => ({
    data: date.startsWith('2026-01') ? '2026-02-01' : `${date.slice(0, 7)}-01`,
  }),
  useSubmitDealWon: () => ({ mutateAsync: mocks.submit }),
  useApproveDeal: () => ({ mutateAsync: mocks.approve }),
  useRejectDeal: () => ({ mutateAsync: vi.fn() }),
  useMarkDealLost: () => ({ mutateAsync: mocks.lost }),
}))

const deal = {
  id: 'd1',
  title: 'Gói TVC AI',
  amount: 45_000_000,
  contract_signed_date: '2026-01-28',
  customer: { full_name: 'Khách Giả' },
  owner: { full_name: 'Sale Một', email: 'sale1@crm.local' },
} as Deal

beforeEach(() => vi.clearAllMocks())

describe('DealWonDialog', () => {
  it('báo trước khi ngày ký thuộc tháng đã khóa sổ, rồi gửi báo thắng', async () => {
    render(<DealWonDialog mode="submit" deal={deal} open onOpenChange={() => {}} />)
    fireEvent.change(screen.getByLabelText(/Ngày ký hợp đồng/), { target: { value: '2026-01-28' } })
    expect(await screen.findByText(/Tháng 01\/2026 đã khóa sổ doanh số/)).toBeInTheDocument()
    expect(screen.getByText('02/2026')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Báo thắng' }))
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledWith({ id: 'd1', signedDate: '2026-01-28' }))
  })

  it('tháng chưa khóa: chỉ ghi chú tháng ghi số', async () => {
    render(<DealWonDialog mode="submit" deal={deal} open onOpenChange={() => {}} />)
    fireEvent.change(screen.getByLabelText(/Ngày ký hợp đồng/), { target: { value: '2025-12-15' } })
    expect(await screen.findByText('Doanh số ghi vào tháng 12/2025.')).toBeInTheDocument()
  })

  it('chặn ngày ký ở tương lai', async () => {
    render(<DealWonDialog mode="submit" deal={deal} open onOpenChange={() => {}} />)
    fireEvent.change(screen.getByLabelText(/Ngày ký hợp đồng/), { target: { value: '2999-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Báo thắng' }))
    expect(await screen.findByText('Ngày ký hợp đồng không được ở tương lai')).toBeInTheDocument()
    expect(mocks.submit).not.toHaveBeenCalled()
  })

  it('duyệt: điền sẵn ngày ký sale đã nhập', async () => {
    render(<DealWonDialog mode="approve" deal={deal} open onOpenChange={() => {}} />)
    expect(screen.getByLabelText(/Ngày ký hợp đồng/)).toHaveValue('2026-01-28')
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt' }))
    await waitFor(() => expect(mocks.approve).toHaveBeenCalledWith({ id: 'd1', signedDate: '2026-01-28' }))
  })
})

describe('DealLostDialog', () => {
  it('bắt buộc lý do; "Khác" cần ghi chú', async () => {
    render(<DealLostDialog deal={deal} open onOpenChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Báo thua' }))
    expect(await screen.findByText('Chọn lý do thua')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Lý do thua/), { target: { value: 'khac' } })
    fireEvent.click(screen.getByRole('button', { name: 'Báo thua' }))
    expect(await screen.findByText('Lý do "Khác" cần ghi chú')).toBeInTheDocument()
    expect(mocks.lost).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Ghi chú'), { target: { value: 'Khách hoãn dự án' } })
    fireEvent.click(screen.getByRole('button', { name: 'Báo thua' }))
    await waitFor(() =>
      expect(mocks.lost).toHaveBeenCalledWith({ id: 'd1', reason: 'khac', note: 'Khách hoãn dự án' }),
    )
  })
})
