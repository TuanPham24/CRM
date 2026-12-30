import { describe, expect, it } from 'vitest'
import {
  addMonths,
  byPerson,
  dateToMonthInput,
  formatPercent,
  monthInputToDate,
  monthRange,
  sumBySource,
  totalsByMonth,
} from './compute'

describe('tháng', () => {
  it('đổi qua lại với input type="month"', () => {
    expect(monthInputToDate('2026-02')).toBe('2026-02-01')
    expect(monthInputToDate('')).toBe('')
    expect(dateToMonthInput('2026-02-01')).toBe('2026-02')
  })
  it('cộng/trừ tháng qua năm', () => {
    expect(addMonths('2026-01-01', -1)).toBe('2025-12-01')
    expect(addMonths('2025-12-01', 1)).toBe('2026-01-01')
    expect(addMonths('2026-03-01', -5)).toBe('2025-10-01')
  })
  it('khoảng tháng bao gồm hai đầu, tối đa 24', () => {
    expect(monthRange('2025-11-01', '2026-02-01')).toEqual(['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01'])
    expect(monthRange('2020-01-01', '2026-01-01')).toHaveLength(24)
  })
})

it('formatPercent', () => {
  expect(formatPercent(1, 8)).toBe('12,5%')
  expect(formatPercent(0, 0)).toBe('—')
})

const rows = [
  { period_month: '2026-01-01', user_id: 'a', deals_won: 1, revenue: 10_000_000 },
  { period_month: '2026-01-01', user_id: 'b', deals_won: 2, revenue: 30_000_000 },
  { period_month: '2026-03-01', user_id: 'a', deals_won: 1, revenue: 5_000_000 },
]

it('totalsByMonth: tháng không có số vẫn hiện với 0', () => {
  expect(totalsByMonth(rows, ['2026-01-01', '2026-02-01', '2026-03-01'])).toEqual([
    { month: '2026-01-01', revenue: 40_000_000, deals_won: 3 },
    { month: '2026-02-01', revenue: 0, deals_won: 0 },
    { month: '2026-03-01', revenue: 5_000_000, deals_won: 1 },
  ])
})

it('byPerson: chỉ tháng đã chọn, cao xuống thấp', () => {
  expect(byPerson(rows, '2026-01-01').map((r) => r.user_id)).toEqual(['b', 'a'])
})

it('sumBySource: cộng các tháng theo nhãn, "Khác" ở cuối', () => {
  const out = sumBySource([
    { period_month: '2026-01-01', label: 'Khác', leads: 6, won_customers: 1, revenue: 1 },
    { period_month: '2026-01-01', label: 'Facebook', leads: 9, won_customers: 2, revenue: 100 },
    { period_month: '2026-02-01', label: 'Facebook', leads: 5, won_customers: 1, revenue: 50 },
    { period_month: '2026-02-01', label: 'Website', leads: 7, won_customers: 0, revenue: 0 },
  ])
  expect(out).toEqual([
    { label: 'Facebook', leads: 14, won_customers: 3, revenue: 150 },
    { label: 'Website', leads: 7, won_customers: 0, revenue: 0 },
    { label: 'Khác', leads: 6, won_customers: 1, revenue: 1 },
  ])
})
