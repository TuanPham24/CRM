import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table'
import { personName } from '@/lib/format'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useCurrentUser } from '@/features/auth/auth-context'
import { can } from '@/features/auth/permissions'
import { toUserMessage } from '@/lib/errors'
import { formatDate, formatVnd } from '@/lib/format'
import { DEAL_STAGE_LABELS, type DealStage } from '@/lib/labels'
import { cn } from '@/lib/utils'
import { DEALS_PAGE_SIZE, useDeals, usePendingApprovalCount, type Deal, type DealStageFilter } from './api'
import { DealActions, DealStageBadge } from './DealActions'
import { formatMonth } from './schema'

function CustomerCell({ deal }: { deal: Deal }) {
  const location = useLocation()
  if (!deal.customer) return <span className="text-muted-foreground">Khách đã chuyển người khác</span>
  return (
    <Link
      to={`/khach-hang/${deal.customer_id}`}
      state={{ from: location.pathname + location.search }}
      className="hover:underline"
    >
      {deal.customer.full_name}
    </Link>
  )
}

function DateCell({ deal }: { deal: Deal }) {
  if (deal.contract_signed_date) {
    const shifted = deal.revenue_month && deal.revenue_month !== `${deal.contract_signed_date.slice(0, 7)}-01`
    return (
      <div className="whitespace-nowrap tabular-nums">
        Ký {formatDate(deal.contract_signed_date)}
        {shifted && (
          <div className="text-xs text-muted-foreground">Ghi số tháng {formatMonth(deal.revenue_month)}</div>
        )}
      </div>
    )
  }
  if (deal.expected_close_date) {
    return <span className="whitespace-nowrap text-muted-foreground tabular-nums">Dự kiến {formatDate(deal.expected_close_date)}</span>
  }
  return null
}

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, Deal>()
const columns = helper.columns([
  helper.accessor('title', {
    header: 'Deal',
    cell: (info) => (
      <div className="min-w-40">
        <div className="font-medium">{info.getValue()}</div>
        {info.row.original.service && (
          <div className="text-xs text-muted-foreground">{info.row.original.service.name}</div>
        )}
      </div>
    ),
  }),
  helper.display({ id: 'customer', header: 'Khách hàng', cell: (info) => <CustomerCell deal={info.row.original} /> }),
  helper.accessor('amount', {
    header: () => <div className="text-right">Doanh số</div>,
    cell: (info) => <div className="text-right whitespace-nowrap tabular-nums">{formatVnd(info.getValue())}</div>,
  }),
  helper.accessor('stage', { header: 'Giai đoạn', cell: (info) => <DealStageBadge stage={info.getValue()} /> }),
  helper.display({ id: 'date', header: 'Ngày', cell: (info) => <DateCell deal={info.row.original} /> }),
  helper.accessor((row) => personName(row.owner, ''), {
    id: 'owner',
    header: 'Người phụ trách',
    cell: (info) => <span className="whitespace-nowrap">{info.getValue() || '—'}</span>,
  }),
  helper.display({ id: 'actions', header: '', cell: (info) => <DealActions deal={info.row.original} /> }),
])

const EMPTY: Deal[] = []

const TABS: Array<{ value: DealStageFilter; label: string }> = [
  { value: '', label: 'Tất cả' },
  { value: 'dang_mo', label: 'Đang mở' },
  { value: 'cho_duyet', label: 'Chờ duyệt' },
  { value: 'thang', label: 'Thắng' },
  { value: 'thua', label: 'Thua' },
]

function readStage(v: string | null): DealStageFilter {
  if (v === 'dang_mo') return v
  return v && v in DEAL_STAGE_LABELS ? (v as DealStage) : ''
}

export function DealsPage() {
  const user = useCurrentUser()
  const [params, setParams] = useSearchParams()
  const stage = readStage(params.get('giai-doan'))
  const pageParam = Math.max(0, Number(params.get('trang') ?? '1') - 1 || 0)
  const query = useDeals({ stage, page: pageParam })
  const pending = usePendingApprovalCount(
    can.approveDeals(user.role),
    user.role === 'sale_leader' ? user.id : undefined,
  )
  const data = query.data?.rows ?? EMPTY
  const table = useTable({ features, columns, data })
  const total = query.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / DEALS_PAGE_SIZE))
  const page = Math.min(pageParam, pageCount - 1)

  const go = (patch: { 'giai-doan'?: string; trang?: string }) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        if (!('trang' in patch)) next.delete('trang')
        return next
      },
      { replace: true },
    )

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Deal</h1>
        <p className="text-sm text-muted-foreground">
          {query.isPending ? 'Đang tải…' : `${total.toLocaleString('vi-VN')} deal`}
          {user.role === 'sale' && ' của bạn'}. Tạo deal mới từ trang chi tiết khách hàng.
        </p>
      </div>

      <nav aria-label="Lọc theo giai đoạn" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((tab) => {
          const active = tab.value === stage
          const count = tab.value === 'cho_duyet' && pending.data ? pending.data : null
          return (
            <button
              key={tab.value || 'all'}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => go({ 'giai-doan': tab.value })}
              className={cn(
                '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm whitespace-nowrap',
                active
                  ? 'border-primary font-medium text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
              {count != null && (
                <span className="rounded-full bg-amber-500 px-1.5 text-xs font-medium text-white tabular-nums">
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {query.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(query.error)}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id} className="whitespace-nowrap">
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className={query.isFetching && !query.isPending ? 'opacity-60' : undefined}>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {!query.isPending && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  {stage === 'cho_duyet' ? 'Không có deal nào chờ duyệt.' : 'Chưa có deal nào.'}
                </TableCell>
              </TableRow>
            )}
            {query.isPending && (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  Đang tải…
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-sm text-muted-foreground">
            Trang {page + 1}/{pageCount}
          </span>
          <Button variant="outline" size="icon" aria-label="Trang trước" disabled={page === 0} onClick={() => go({ trang: String(page) })}>
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Trang sau"
            disabled={page + 1 >= pageCount}
            onClick={() => go({ trang: String(page + 2) })}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}
    </div>
  )
}
