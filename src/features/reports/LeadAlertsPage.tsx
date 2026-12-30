import { Link, useLocation, useSearchParams } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ConsultStatusBadge } from '@/features/customers/customer-cells'
import { toUserMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ALERT_LIMIT, useLeadAlerts, type LeadAlert } from './api'

const ALERT_LABELS: Record<LeadAlert['alert_type'], { label: string; rule: string }> = {
  chua_lien_he: { label: 'Chưa liên hệ', rule: 'Nhận lead quá 3 ngày làm việc mà chưa có hoạt động' },
  cham_soc_cham: { label: 'Lâu không chăm sóc', rule: 'Quá 7 ngày làm việc không có ghi chú/hoạt động mới' },
}

type Filter = LeadAlert['alert_type'] | ''

/**
 * Cảnh báo lead cho leader/admin. Hệ thống chỉ cảnh báo, không tự thu hồi:
 * leader mở khách và bấm "Chuyển khách" nếu cần giao cho người khác.
 */
export function LeadAlertsPage() {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const raw = params.get('loai')
  const filter: Filter = raw === 'chua_lien_he' || raw === 'cham_soc_cham' ? raw : ''
  const query = useLeadAlerts(true)
  const all = query.data ?? []
  const rows = filter ? all.filter((a) => a.alert_type === filter) : all
  const count = (t: LeadAlert['alert_type']) => all.filter((a) => a.alert_type === t).length

  const tabs: Array<{ value: Filter; label: string; n: number }> = [
    { value: '', label: 'Tất cả', n: all.length },
    { value: 'chua_lien_he', label: ALERT_LABELS.chua_lien_he.label, n: count('chua_lien_he') },
    { value: 'cham_soc_cham', label: ALERT_LABELS.cham_soc_cham.label, n: count('cham_soc_cham') },
  ]

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Cảnh báo lead</h1>
        <p className="text-sm text-muted-foreground">
          Đếm theo ngày làm việc (bỏ thứ 7, chủ nhật, ngày lễ). Hệ thống chỉ cảnh báo, không tự thu hồi khách: mở
          khách và bấm “Chuyển khách” nếu cần giao cho sale khác.
        </p>
      </div>

      <nav aria-label="Lọc cảnh báo" className="flex gap-1 overflow-x-auto border-b">
        {tabs.map((t) => (
          <button
            key={t.value || 'all'}
            type="button"
            aria-current={t.value === filter ? 'page' : undefined}
            onClick={() =>
              setParams(
                (prev) => {
                  const next = new URLSearchParams(prev)
                  if (t.value) next.set('loai', t.value)
                  else next.delete('loai')
                  return next
                },
                { replace: true },
              )
            }
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap',
              t.value === filter
                ? 'border-primary font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label} <span className="tabular-nums">({t.n})</span>
          </button>
        ))}
      </nav>

      {query.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(query.error)}</AlertDescription>
        </Alert>
      )}
      {all.length >= ALERT_LIMIT && (
        <Alert>
          <AlertDescription>
            Đang hiện {ALERT_LIMIT} cảnh báo lâu nhất. Xử lý bớt rồi tải lại để xem tiếp.
          </AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Khách hàng</TableHead>
              <TableHead>Cảnh báo</TableHead>
              <TableHead className="text-right">Số ngày làm việc</TableHead>
              <TableHead>Tính từ</TableHead>
              <TableHead>Người phụ trách</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((a) => (
              <TableRow key={a.customer_id}>
                <TableCell>
                  {a.customer ? (
                    <div className="space-y-1">
                      <Link
                        to={`/khach-hang/${a.customer_id}`}
                        state={{ from: location.pathname + location.search }}
                        className="font-medium hover:underline"
                      >
                        {a.customer.full_name}
                      </Link>
                      <div>
                        <ConsultStatusBadge status={a.customer.consult_status} />
                      </div>
                    </div>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    title={ALERT_LABELS[a.alert_type].rule}
                    className={a.alert_type === 'chua_lien_he' ? 'border-red-500 text-red-700' : 'border-amber-500 text-amber-700'}
                  >
                    {ALERT_LABELS[a.alert_type].label}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">{a.working_days}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">{formatDate(a.since)}</TableCell>
                <TableCell className="whitespace-nowrap">{a.owner_name ?? '—'}</TableCell>
              </TableRow>
            ))}
            {!query.isPending && rows.length === 0 && !query.isError && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Không có lead nào quá hạn. Tốt lắm!
                </TableCell>
              </TableRow>
            )}
            {query.isPending && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Đang tải…
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Chưa liên hệ: {ALERT_LABELS.chua_lien_he.rule.toLowerCase()}. Lâu không chăm sóc:{' '}
        {ALERT_LABELS.cham_soc_cham.rule.toLowerCase()}.
      </p>
    </div>
  )
}
