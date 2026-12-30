import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCurrentUser } from '@/features/auth/auth-context'
import { can } from '@/features/auth/permissions'
import { formatMonth } from '@/features/deals/schema'
import { toUserMessage } from '@/lib/errors'
import { formatVnd, todayVn } from '@/lib/format'
import {
  useMyRank,
  useProfileNames,
  useRevenueSummary,
  useSourcePerformance,
  type SourceDimension,
} from './api'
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

const num = (n: number) => n.toLocaleString('vi-VN')

function QueryState({ query, empty, children }: { query: { isPending: boolean; isError: boolean; error: unknown }; empty?: boolean; children: ReactNode }) {
  if (query.isPending) return <p className="text-sm text-muted-foreground">Đang tải…</p>
  if (query.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{toUserMessage(query.error)}</AlertDescription>
      </Alert>
    )
  }
  if (empty) return <p className="text-sm text-muted-foreground">Chưa có số liệu.</p>
  return children
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}

/** Doanh số và xếp hạng của chính mình (sale, leader). */
function MyRevenueCard({ month }: { month: string }) {
  const rank = useMyRank(month, true)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Của tôi — tháng {formatMonth(month)}</CardTitle>
        <CardDescription>Doanh số tính khi deal được duyệt Thắng, chưa gồm VAT.</CardDescription>
      </CardHeader>
      <CardContent>
        <QueryState query={rank}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Doanh số" value={formatVnd(rank.data?.revenue ?? 0)} />
            <Stat label="Deal thắng" value={num(rank.data?.deals_won ?? 0)} />
            <Stat
              label="Xếp hạng"
              value={rank.data ? `Thứ ${rank.data.rank_position}/${rank.data.total_people}` : '—'}
              hint="Cùng doanh số thì cùng hạng"
            />
          </div>
        </QueryState>
      </CardContent>
    </Card>
  )
}

/** Doanh số theo người trong tháng (leader: nhóm mình; director/admin: tất cả). */
function RevenueByPersonCard({ month }: { month: string }) {
  const user = useCurrentUser()
  const summary = useRevenueSummary(month, month)
  const rows = byPerson(summary.data ?? [], month)
  const names = useProfileNames(rows.map((r) => r.user_id))
  const total = rows.reduce((s, r) => s + r.revenue, 0)
  const deals = rows.reduce((s, r) => s + r.deals_won, 0)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Doanh số theo người — tháng {formatMonth(month)}</CardTitle>
        <CardDescription>
          {user.role === 'sale_leader' ? 'Bạn và thành viên nhóm.' : 'Toàn công ty.'} Người chưa có deal thắng trong
          tháng không hiện.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <QueryState query={summary} empty={rows.length === 0}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Người được ghi số</TableHead>
                <TableHead className="text-right">Deal thắng</TableHead>
                <TableHead className="text-right">Doanh số</TableHead>
                <TableHead className="text-right">Tỷ trọng</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.user_id}>
                  <TableCell>{names.data?.[r.user_id] ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.deals_won)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatVnd(r.revenue)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPercent(r.revenue, total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Tổng</TableCell>
                <TableCell className="text-right tabular-nums">{num(deals)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatVnd(total)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </QueryState>
      </CardContent>
    </Card>
  )
}

/** 6 tháng gần nhất (tính tới tháng đang xem). */
function RevenueTrendCard({ month }: { month: string }) {
  const user = useCurrentUser()
  const from = addMonths(month, -5)
  const summary = useRevenueSummary(from, month)
  const totals = totalsByMonth(summary.data ?? [], monthRange(from, month))
  const scope =
    user.role === 'sale' ? 'Của bạn' : user.role === 'sale_leader' ? 'Bạn và thành viên nhóm' : 'Toàn công ty'
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">6 tháng gần nhất</CardTitle>
        <CardDescription>{scope}. Tháng đã khóa sổ không thay đổi số liệu.</CardDescription>
      </CardHeader>
      <CardContent>
        <QueryState query={summary}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tháng</TableHead>
                <TableHead className="text-right">Deal thắng</TableHead>
                <TableHead className="text-right">Doanh số</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {totals.map((t) => (
                <TableRow key={t.month}>
                  <TableCell className="tabular-nums">{formatMonth(t.month)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(t.deals_won)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatVnd(t.revenue)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </QueryState>
      </CardContent>
    </Card>
  )
}

/** Số liệu ẩn danh theo nguồn / chiến dịch (marketing, leader, director, admin). */
function SourceCard({ from, to, dimension, onChange }: {
  from: string
  to: string
  dimension: SourceDimension
  onChange: (patch: Record<string, string>) => void
}) {
  const valid = from <= to && addMonths(from, 23) >= to
  const perf = useSourcePerformance(from, to, dimension, valid)
  const rows = sumBySource(perf.data ?? [])
  const total = rows.reduce(
    (s, r) => ({ leads: s.leads + r.leads, won: s.won + r.won_customers, revenue: s.revenue + r.revenue }),
    { leads: 0, won: 0, revenue: 0 },
  )
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Hiệu quả theo {dimension === 'source' ? 'nguồn' : 'chiến dịch'}</CardTitle>
        <CardDescription>
          Số lead tính theo tháng khách được tạo. Nhóm dưới 5 khách gộp vào “Khác”. Tỷ lệ chuyển đổi = khách có deal
          thắng ÷ số lead.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="src-from">Từ tháng</Label>
            <Input id="src-from" type="month" value={dateToMonthInput(from)} onChange={(e) => onChange({ tu: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="src-to">Đến tháng</Label>
            <Input id="src-to" type="month" value={dateToMonthInput(to)} onChange={(e) => onChange({ den: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="src-dim">Nhóm theo</Label>
            <NativeSelect id="src-dim" value={dimension} onChange={(e) => onChange({ nhom: e.target.value })}>
              <option value="source">Nguồn khách</option>
              <option value="campaign">Chiến dịch</option>
            </NativeSelect>
          </div>
        </div>
        {!valid ? (
          <p className="text-sm text-destructive">Chọn khoảng tháng hợp lệ, tối đa 24 tháng.</p>
        ) : (
          <QueryState query={perf} empty={rows.length === 0}>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{dimension === 'source' ? 'Nguồn' : 'Chiến dịch'}</TableHead>
                    <TableHead className="text-right">Số lead</TableHead>
                    <TableHead className="text-right">Khách có deal thắng</TableHead>
                    <TableHead className="text-right">Tỷ lệ chuyển đổi</TableHead>
                    <TableHead className="text-right">Doanh số</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.label}>
                      <TableCell>{r.label}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(r.leads)}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(r.won_customers)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(r.won_customers, r.leads)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatVnd(r.revenue)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell>Tổng</TableCell>
                    <TableCell className="text-right tabular-nums">{num(total.leads)}</TableCell>
                    <TableCell className="text-right tabular-nums">{num(total.won)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPercent(total.won, total.leads)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatVnd(total.revenue)}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          </QueryState>
        )}
      </CardContent>
    </Card>
  )
}

export function ReportsPage() {
  const user = useCurrentUser()
  const [params, setParams] = useSearchParams()
  const thisMonth = monthInputToDate(todayVn().slice(0, 7))
  const month = monthInputToDate(params.get('thang') ?? '') || thisMonth
  const srcTo = monthInputToDate(params.get('den') ?? '') || thisMonth
  const srcFrom = monthInputToDate(params.get('tu') ?? '') || addMonths(srcTo, -5)
  const dimension: SourceDimension = params.get('nhom') === 'campaign' ? 'campaign' : 'source'

  const update = (patch: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        return next
      },
      { replace: true },
    )

  const showRevenue = can.viewRevenue(user.role)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Báo cáo</h1>
          <p className="text-sm text-muted-foreground">
            {showRevenue
              ? 'Doanh số = giá trị deal Thắng sau chiết khấu, chưa gồm VAT, theo tháng ghi nhận.'
              : 'Số liệu tổng hợp, không có thông tin của từng khách.'}
          </p>
        </div>
        {showRevenue && (
          <div className="space-y-1.5">
            <Label htmlFor="report-month">Tháng</Label>
            <Input
              id="report-month"
              type="month"
              className="w-44"
              value={dateToMonthInput(month)}
              max={dateToMonthInput(thisMonth)}
              onChange={(e) => update({ thang: e.target.value })}
            />
          </div>
        )}
      </div>

      {can.viewMyRank(user.role) && <MyRevenueCard month={month} />}
      {showRevenue && (
        <div className="grid gap-4 lg:grid-cols-2">
          {can.viewRevenueByPerson(user.role) && <RevenueByPersonCard month={month} />}
          <RevenueTrendCard month={month} />
        </div>
      )}
      {can.viewSourceReport(user.role) && (
        <SourceCard from={srcFrom} to={srcTo} dimension={dimension} onChange={update} />
      )}
    </div>
  )
}
