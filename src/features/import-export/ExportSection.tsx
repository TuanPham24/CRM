import { useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAssignableUsers } from '@/features/customers/api'
import { toUserMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { CONSULT_STATUS_LABELS, options } from '@/lib/labels'
import { exportCustomers, useExportLogs, useImportSources, type ExportFilters } from './api'
import { BOM } from './sheet-reader'

const empty: ExportFilters = { consult_status: '', source_id: '', owner: '', created_from: '', created_to: '' }

function saveCsv(csv: string) {
  // fetch().text() bỏ BOM; thêm lại để Excel đọc đúng tiếng Việt.
  const content = csv.startsWith(BOM) ? csv : BOM + csv
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `khach-hang-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

/** Xuất danh sách khách (admin, ban giám đốc). Mỗi lần xuất được ghi nhật ký. */
export function ExportSection() {
  const queryClient = useQueryClient()
  const sources = useImportSources()
  const owners = useAssignableUsers(true)
  const logs = useExportLogs(true)
  const [filters, setFilters] = useState<ExportFilters>(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (k: keyof ExportFilters) => (e: { target: { value: string } }) => setFilters({ ...filters, [k]: e.target.value })
  const ownerName = new Map((owners.data ?? []).map((u) => [u.id, u.full_name || u.email]))
  const sourceName = new Map((sources.data ?? []).map((s) => [s.id, s.name]))

  const describeFilters = (f: Record<string, string>) => {
    const parts: string[] = []
    if (f.consult_status) parts.push(CONSULT_STATUS_LABELS[f.consult_status as keyof typeof CONSULT_STATUS_LABELS] ?? f.consult_status)
    if (f.source_id) parts.push(sourceName.get(f.source_id) ?? 'Nguồn khác')
    if (f.owner) parts.push(f.owner === 'unassigned' ? 'Kho' : (ownerName.get(f.owner) ?? 'Một sale'))
    if (f.created_from || f.created_to) parts.push(`${f.created_from ?? '…'} → ${f.created_to ?? '…'}`)
    return parts.join(', ') || 'Tất cả'
  }

  const onExport = async () => {
    setBusy(true)
    setError(null)
    try {
      const { csv, rowCount } = await exportCustomers(filters)
      saveCsv(csv)
      toast.success(`Đã xuất ${rowCount} khách`)
      void queryClient.invalidateQueries({ queryKey: ['export-logs'] })
    } catch (e) {
      setError(toUserMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-lg border bg-background p-4">
        <p className="text-sm text-muted-foreground">
          File CSV mở được bằng Excel, tối đa 10.000 khách mỗi lần. Mỗi lần xuất được ghi lại (ai, lúc nào, bao nhiêu
          dòng, bộ lọc). File chứa dữ liệu cá nhân của khách: không gửi ra ngoài công ty, xóa khi dùng xong.
        </p>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label htmlFor="exp-status">Trạng thái</Label>
            <NativeSelect id="exp-status" value={filters.consult_status} onChange={set('consult_status')}>
              <option value="">Tất cả</option>
              {options(CONSULT_STATUS_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="exp-source">Nguồn</Label>
            <NativeSelect id="exp-source" value={filters.source_id} onChange={set('source_id')}>
              <option value="">Tất cả</option>
              {(sources.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="exp-owner">Người phụ trách</Label>
            <NativeSelect id="exp-owner" value={filters.owner} onChange={set('owner')}>
              <option value="">Tất cả</option>
              <option value="unassigned">Kho (chưa giao)</option>
              {(owners.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name || u.email}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="exp-from">Tạo từ ngày</Label>
            <Input id="exp-from" type="date" value={filters.created_from} onChange={set('created_from')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="exp-to">Đến ngày</Label>
            <Input id="exp-to" type="date" value={filters.created_to} onChange={set('created_to')} />
          </div>
        </div>
        <Button type="button" disabled={busy} onClick={() => void onExport()}>
          <Download className="size-4" />
          {busy ? 'Đang xuất…' : 'Xuất CSV'}
        </Button>
      </div>

      <div className="space-y-2">
        <h3 className="font-medium">Nhật ký xuất gần đây</h3>
        <div className="overflow-x-auto rounded-lg border bg-background">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Thời gian</TableHead>
                <TableHead>Người xuất</TableHead>
                <TableHead className="text-right">Số dòng</TableHead>
                <TableHead>Bộ lọc</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(logs.data ?? []).map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="whitespace-nowrap">{formatDateTime(l.created_at)}</TableCell>
                  <TableCell>{l.created_by_name}</TableCell>
                  <TableCell className="text-right tabular-nums">{l.row_count}</TableCell>
                  <TableCell className="text-sm">{describeFilters(l.filters)}</TableCell>
                </TableRow>
              ))}
              {!logs.isPending && (logs.data ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="h-16 text-center text-muted-foreground">
                    Chưa có lần xuất nào.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}
