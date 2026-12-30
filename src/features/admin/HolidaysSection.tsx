import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toUserMessage } from '@/lib/errors'
import { formatDate, todayVn } from '@/lib/format'
import { useAddHoliday, useDeleteHoliday, useHolidays } from './api'

const WEEKDAYS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']

/** Ngày nghỉ lễ / Tết: dùng để đếm ngày làm việc cho cảnh báo lead. */
export function HolidaysSection() {
  const currentYear = Number(todayVn().slice(0, 4))
  const [year, setYear] = useState(currentYear)
  const holidays = useHolidays(year)
  const add = useAddHoliday()
  const del = useDeleteHoliday()
  const [date, setDate] = useState('')
  const [name, setName] = useState('')

  const submit = async () => {
    const n = name.trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast.error('Chọn ngày nghỉ')
    if (!n || n.length > 100) return toast.error('Nhập tên ngày nghỉ (tối đa 100 ký tự)')
    try {
      await add.mutateAsync({ date, name: n })
      toast.success('Đã thêm ngày nghỉ')
      setDate('')
      setName('')
      const y = Number(date.slice(0, 4))
      if (y !== year) setYear(y)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  const remove = async (id: string) => {
    try {
      await del.mutateAsync({ id })
      toast.success('Đã xóa ngày nghỉ')
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  return (
    <div className="space-y-4">
      <Alert>
        <AlertDescription>
          Nhập ngày nghỉ lễ, Tết hằng năm (kể cả ngày nghỉ bù). Hệ thống bỏ các ngày này cùng thứ 7, chủ nhật khi đếm 3 và
          7 ngày làm việc cho cảnh báo lead.
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="holiday-date">Ngày nghỉ</Label>
          <Input id="holiday-date" type="date" className="w-44" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="min-w-56 flex-1 space-y-1.5 sm:max-w-sm">
          <Label htmlFor="holiday-name">Tên</Label>
          <Input
            id="holiday-name"
            value={name}
            maxLength={100}
            placeholder="Ví dụ: Tết Nguyên đán"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Button onClick={submit} disabled={add.isPending}>
          <Plus className="size-4" />
          Thêm
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Label htmlFor="holiday-year">Năm</Label>
        <NativeSelect id="holiday-year" className="w-28" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </NativeSelect>
      </div>

      {holidays.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(holidays.error)}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ngày</TableHead>
              <TableHead>Thứ</TableHead>
              <TableHead>Tên</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(holidays.data ?? []).map((h) => (
              <TableRow key={h.id}>
                <TableCell className="tabular-nums">{formatDate(h.holiday_date)}</TableCell>
                <TableCell>{WEEKDAYS[new Date(`${h.holiday_date}T00:00:00`).getDay()]}</TableCell>
                <TableCell>{h.name}</TableCell>
                <TableCell className="text-right">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Xóa ngày nghỉ ${formatDate(h.holiday_date)}`}
                    onClick={() => remove(h.id)}
                    disabled={del.isPending}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {!holidays.isPending && (holidays.data ?? []).length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="h-20 text-center text-muted-foreground">
                  Chưa nhập ngày nghỉ nào cho năm {year}.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
