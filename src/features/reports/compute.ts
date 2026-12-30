/**
 * Xử lý hiển thị cho báo cáo. KHÔNG tính lại doanh số: số liệu do hàm DB trả về
 * (revenue_summary, source_performance); ở đây chỉ gộp dòng, sắp xếp và tính tỷ lệ để hiển thị.
 */

/** "2026-02" (input type="month") → "2026-02-01". */
export function monthInputToDate(value: string): string {
  return /^\d{4}-\d{2}$/.test(value) ? `${value}-01` : ''
}

/** "2026-02-01" → "2026-02". */
export function dateToMonthInput(date: string): string {
  return date.slice(0, 7)
}

/** Cộng/trừ tháng trên chuỗi "yyyy-MM-01". */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const idx = y! * 12 + (m! - 1) + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}-01`
}

/** Danh sách tháng từ `from` tới `to` (bao gồm hai đầu), dạng "yyyy-MM-01". */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = from; m <= to && out.length < 24; m = addMonths(m, 1)) out.push(m)
  return out
}

/** Tỷ lệ phần trăm 1 chữ số thập phân ("12,5%"); mẫu số 0 → "—". */
export function formatPercent(part: number, whole: number): string {
  if (!whole) return '—'
  return `${((part / whole) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`
}

export type RevenueRow = { period_month: string; user_id: string; deals_won: number; revenue: number }

/** Tổng doanh số theo tháng (đủ mọi tháng trong khoảng, tháng không có số = 0). */
export function totalsByMonth(rows: RevenueRow[], months: string[]) {
  return months.map((month) => {
    const inMonth = rows.filter((r) => r.period_month === month)
    return {
      month,
      revenue: inMonth.reduce((s, r) => s + r.revenue, 0),
      deals_won: inMonth.reduce((s, r) => s + r.deals_won, 0),
    }
  })
}

/** Doanh số theo người trong 1 tháng, cao xuống thấp. */
export function byPerson(rows: RevenueRow[], month: string) {
  return rows
    .filter((r) => r.period_month === month)
    .sort((a, b) => b.revenue - a.revenue || a.user_id.localeCompare(b.user_id))
}

export type SourceRow = {
  period_month: string
  label: string
  leads: number
  won_customers: number
  revenue: number
}

/**
 * Gộp số liệu nguồn/chiến dịch của nhiều tháng theo nhãn. "Khác" (nhóm nhỏ đã gộp trong DB) luôn ở cuối.
 */
export function sumBySource(rows: SourceRow[]) {
  const map = new Map<string, { label: string; leads: number; won_customers: number; revenue: number }>()
  for (const r of rows) {
    const cur = map.get(r.label) ?? { label: r.label, leads: 0, won_customers: 0, revenue: 0 }
    cur.leads += r.leads
    cur.won_customers += r.won_customers
    cur.revenue += r.revenue
    map.set(r.label, cur)
  }
  return [...map.values()].sort((a, b) => {
    if (a.label === 'Khác') return 1
    if (b.label === 'Khác') return -1
    return b.leads - a.leads || a.label.localeCompare(b.label, 'vi')
  })
}
