import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { toUserMessage } from '@/lib/errors'
import { useAssignableUsers, useTransferCustomersBulk } from './api'

const schema = z.object({
  new_owner_id: z.string(),
  reason: z.string().trim().min(1, 'Cần ghi lý do').max(500, 'Tối đa 500 ký tự'),
})
type Values = z.infer<typeof schema>

type Props = { ids: string[]; onOpenChange: (open: boolean) => void; onDone: () => void }

/** Giao nhiều khách đã chọn cho 1 người (hoặc thu hồi về kho). Chỉ render khi mở. */
export function BulkTransferDialog({ ids, onOpenChange, onDone }: Props) {
  const users = useAssignableUsers(true)
  const bulk = useTransferCustomersBulk()
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { new_owner_id: '', reason: '' } })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const res = await bulk.mutateAsync({ ids, newOwnerId: values.new_owner_id || null, reason: values.reason })
      const target = values.new_owner_id ? 'Đã giao' : 'Đã thu hồi về kho'
      toast.success(
        `${target} ${res.transferred} khách` + (res.skipped > 0 ? ` (${res.skipped} khách đã thuộc người này, bỏ qua)` : ''),
      )
      onDone()
      onOpenChange(false)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Giao {ids.length} khách đã chọn</DialogTitle>
          <DialogDescription>
            Mỗi khách được ghi vào lịch sử chuyển khách. Nếu có khách không giao được, cả lô giữ nguyên. Doanh số các deal
            đã thắng không thay đổi.
          </DialogDescription>
        </DialogHeader>
        <form id="bulk-transfer-form" onSubmit={onSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="bulk_owner">Người nhận</Label>
            <NativeSelect id="bulk_owner" {...form.register('new_owner_id')}>
              <option value="">Thu hồi về kho (chưa giao)</option>
              {users.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name || u.email}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bulk_reason">
              Lý do<span className="text-destructive">*</span>
            </Label>
            <Textarea id="bulk_reason" rows={3} aria-invalid={!!errors.reason} {...form.register('reason')} />
            {errors.reason && <p className="text-sm text-destructive">{errors.reason.message}</p>}
          </div>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" form="bulk-transfer-form" disabled={isSubmitting}>
            {isSubmitting ? 'Đang giao…' : 'Xác nhận'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
