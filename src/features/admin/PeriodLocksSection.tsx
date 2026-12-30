import { Lock, LockOpen } from 'lucide-react'
import { useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatMonth } from '@/features/deals/schema'
import { addMonths, dateToMonthInput, monthInputToDate } from '@/features/reports/compute'
import { toUserMessage } from '@/lib/errors'
import { formatDateTime, todayVn } from '@/lib/format'
import { usePeriodLocks, useLockPeriod } from './api'
import { ConfirmReasonDialog } from './ConfirmReasonDialog'

/** Khóa / mở khóa sổ doanh số theo tháng (sau khi chốt lương). */
export function PeriodLocksSection() {
  const locks = usePeriodLocks()
  const mutate = useLockPeriod()
  const thisMonth = monthInputToDate(todayVn().slice(0, 7))
  const [month, setMonth] = useState(dateToMonthInput(addMonths(thisMonth, -1)))
  const [pending, setPending] = useState<{ month: string; lock: boolean } | null>(null)
  const monthDate = monthInputToDate(month)

  return (
    <div className="space-y-4">
      <Alert>
        <AlertDescription>
          Khóa tháng sau khi chốt lương thưởng. Tháng đã khóa: không ai sửa hay xóa được deal thắng ghi số vào tháng đó.
          Deal ký trong tháng đã khóa mà báo thắng muộn sẽ ghi doanh số vào tháng đầu tiên còn mở. Mở khóa chỉ khi thật
          cần điều chỉnh (phải ghi lý do; bảng lương tháng đó có thể phải tính lại).
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="lock-month">Tháng</Label>
          <Input
            id="lock-month"
            type="month"
            className="w-44"
            value={month}
            max={dateToMonthInput(thisMonth)}
            onChange={(e) => setMonth(e.target.value)}
          />
        </div>
        <Button
          onClick={() => setPending({ month: monthDate, lock: true })}
          disabled={!monthDate || monthDate > thisMonth}
        >
          <Lock className="size-4" />
          Khóa tháng
        </Button>
      </div>

      {locks.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(locks.error)}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tháng</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Khóa lúc</TableHead>
              <TableHead>Mở khóa lúc</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(locks.data ?? []).map((l) => (
              <TableRow key={l.id}>
                <TableCell className="font-medium tabular-nums">{formatMonth(l.period_month)}</TableCell>
                <TableCell>
                  {l.is_locked ? <Badge>Đã khóa</Badge> : <Badge variant="outline">Đang mở</Badge>}
                </TableCell>
                <TableCell className="tabular-nums">{formatDateTime(l.locked_at)}</TableCell>
                <TableCell className="tabular-nums">{formatDateTime(l.unlocked_at)}</TableCell>
                <TableCell className="text-right">
                  {l.is_locked ? (
                    <Button size="sm" variant="outline" onClick={() => setPending({ month: l.period_month, lock: false })}>
                      <LockOpen className="size-4" />
                      Mở khóa
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setPending({ month: l.period_month, lock: true })}>
                      <Lock className="size-4" />
                      Khóa lại
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!locks.isPending && (locks.data ?? []).length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-20 text-center text-muted-foreground">
                  Chưa khóa tháng nào.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {pending && (
        <ConfirmReasonDialog
          open
          onOpenChange={(open) => !open && setPending(null)}
          title={pending.lock ? `Khóa sổ tháng ${formatMonth(pending.month)}` : `Mở khóa tháng ${formatMonth(pending.month)}`}
          description={
            pending.lock
              ? 'Sau khi khóa, doanh số và xếp hạng tháng này không thay đổi nữa.'
              : 'Mở khóa cho phép sửa/xóa deal thắng của tháng này. Số liệu lương đã chốt có thể bị lệch.'
          }
          confirmLabel={pending.lock ? 'Khóa tháng' : 'Mở khóa'}
          destructive={!pending.lock}
          successMessage={pending.lock ? 'Đã khóa tháng' : 'Đã mở khóa tháng'}
          onConfirm={(reason) => mutate.mutateAsync({ month: pending.month, reason, lock: pending.lock })}
        />
      )}
    </div>
  )
}
