import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppRole } from '@/lib/labels'
import { ReportsPage } from './ReportsPage'

const state = vi.hoisted(() => ({ role: 'sale' as AppRole }))

vi.mock('@/features/auth/auth-context', () => ({
  useCurrentUser: () => ({ id: 'u1', email: 'x@crm.local', fullName: 'Người Thử', role: state.role }),
}))

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, error: null })

vi.mock('./api', () => ({
  useMyRank: () => ok({ rank_position: 2, total_people: 7, revenue: 45_000_000, deals_won: 3 }),
  useRevenueSummary: (from: string, to: string) =>
    ok([
      { period_month: to, user_id: 'u1', deals_won: 3, revenue: 45_000_000 },
      { period_month: to, user_id: 'u2', deals_won: 1, revenue: 15_000_000 },
      ...(from < to ? [{ period_month: from, user_id: 'u1', deals_won: 1, revenue: 5_000_000 }] : []),
    ]),
  useProfileNames: () => ok({ u1: 'Sale Một', u2: 'Sale Hai' }),
  useSourcePerformance: () =>
    ok([
      { period_month: '2026-01-01', label: 'Facebook', leads: 8, won_customers: 1, revenue: 20_000_000 },
      { period_month: '2026-01-01', label: 'Khác', leads: 6, won_customers: 0, revenue: 0 },
    ]),
}))

function renderAs(role: AppRole) {
  state.role = role
  return render(
    <MemoryRouter initialEntries={['/bao-cao?thang=2026-03&tu=2026-01&den=2026-03']}>
      <ReportsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  state.role = 'sale'
})

describe('ReportsPage theo vai trò', () => {
  it('sale: doanh số và xếp hạng của mình; không có bảng theo người, không có báo cáo nguồn', () => {
    renderAs('sale')
    expect(screen.getByText('Thứ 2/7')).toBeInTheDocument()
    expect(screen.getByText('Của tôi — tháng 03/2026')).toBeInTheDocument()
    expect(screen.getByText('6 tháng gần nhất')).toBeInTheDocument()
    expect(screen.queryByText(/Doanh số theo người/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Hiệu quả theo nguồn/)).not.toBeInTheDocument()
  })

  it('leader: thêm bảng doanh số theo người (có tên, tỷ trọng) và báo cáo nguồn', () => {
    renderAs('sale_leader')
    expect(screen.getByText('Thứ 2/7')).toBeInTheDocument()
    expect(screen.getByText('Doanh số theo người — tháng 03/2026')).toBeInTheDocument()
    expect(screen.getByText('Sale Hai')).toBeInTheDocument()
    expect(screen.getByText('75%')).toBeInTheDocument()
    expect(screen.getByText('Hiệu quả theo nguồn')).toBeInTheDocument()
  })

  it('director: không có xếp hạng cá nhân', () => {
    renderAs('director')
    expect(screen.queryByText(/Thứ 2\/7/)).not.toBeInTheDocument()
    expect(screen.getByText(/Toàn công ty\. Người chưa có/)).toBeInTheDocument()
  })

  it('marketing: chỉ báo cáo tổng hợp theo nguồn, tỷ lệ chuyển đổi, "Khác" ở cuối', () => {
    renderAs('marketing')
    expect(screen.queryByText(/Của tôi/)).not.toBeInTheDocument()
    expect(screen.queryByText('6 tháng gần nhất')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Tháng')).not.toBeInTheDocument()
    expect(screen.getByText('Hiệu quả theo nguồn')).toBeInTheDocument()
    expect(screen.getByText('12,5%')).toBeInTheDocument()
    const labels = screen.getAllByRole('row').map((r) => r.textContent ?? '')
    expect(labels.findIndex((t) => t.startsWith('Facebook'))).toBeLessThan(labels.findIndex((t) => t.startsWith('Khác')))
  })
})
