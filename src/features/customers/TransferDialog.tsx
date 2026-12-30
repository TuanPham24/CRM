import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { toUserMessage } from '@/lib/errors'
import { useAssignableUsers, useTransferCustomer } from './api'

/** "" = đưa về kho chưa giao. Lý do bắt buộc, tối đa 500 ký tự (khớp hàm DB). */
const transferSchema = z.object({
  new_owner_id: z.string(),
  reason: z.string().trim().min(1, 'Cần ghi lý do').max(500, 'Tối đa 500 ký tự'),
})
type TransferValues = z.infer<typeof transferSchema>

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  customerId: string
  customerName: string
  currentOwnerId: string | null
  /** 'transfer': leader/admin chọn người nhận; 'return': sale trả khách về kho. */
  mode: 'transfer' | 'return'
  onDone?: () => void
}

export function TransferDialog({ open, onOpenChange, customerId, customerName, currentOwnerId, mode, onDone }: Props) {
  const users = useAssignableUsers(open && mode === 'transfer')
  const transfer = useTransferCustomer(customerId)
  const form = useForm<TransferValues>({
    resolver: zodResolver(transferSchema),
    defaultValues: { new_owner_id: '', reason: '' },
  })

  useEffect(() => {
    if (open) form.reset({ new_owner_id: '', reason: '' })
  }, [open, form])

  const onSubmit = form.handleSubmit(async (values) => {
    const newOwnerId = mode === 'return' ? null : values.new_owner_id || null
    if (newOwnerId === currentOwnerId) {
      form.setError('new_owner_id', { message: 'Khách đang thuộc người này' })
      return
    }
    try {
      await transfer.mutateAsync({ newOwnerId, reason: values.reason })
      toast.success(
        newOwnerId == null
          ? mode === 'return'
            ? 'Đã trả khách về kho'
            : 'Đã thu hồi khách về kho'
          : 'Đã chuyển người phụ trách',
      )
      onOpenChange(false)
      onDone?.()
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  const { errors, isSubmitting } = form.formState
  const candidates = (users.data ?? []).filter((u) => u.id !== currentOwnerId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'return' ? 'Trả khách về kho' : 'Giao / chuyển / thu hồi khách'}</DialogTitle>
          <DialogDescription>
            {customerName}. Thao tác được ghi vào lịch sử chuyển khách và không xóa được. Doanh số
            của các deal đã thắng không thay đổi.
          </DialogDescription>
        </DialogHeader>
        <form id="transfer-form" onSubmit={onSubmit} noValidate className="space-y-4">
          {mode === 'transfer' && (
            <div className="space-y-1.5">
              <Label htmlFor="new_owner_id">Người nhận</Label>
              <NativeSelect id="new_owner_id" aria-invalid={!!errors.new_owner_id} {...form.register('new_owner_id')}>
                <option value="">Thu hồi về kho (chưa giao)</option>
                {candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name || u.email}
                  </option>
                ))}
              </NativeSelect>
              {errors.new_owner_id && <p className="text-sm text-destructive">{errors.new_owner_id.message}</p>}
            </div>
          )}
          {mode === 'return' && (
            <p className="text-sm text-muted-foreground">
              Sau khi trả, bạn sẽ không xem được khách này nữa. Các deal đang mở sẽ chuyển theo khách.
            </p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="reason">
              Lý do<span className="text-destructive">*</span>
            </Label>
            <Textarea id="reason" rows={3} aria-invalid={!!errors.reason} {...form.register('reason')} />
            {errors.reason && <p className="text-sm text-destructive">{errors.reason.message}</p>}
          </div>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" form="transfer-form" disabled={isSubmitting}>
            {isSubmitting ? 'Đang xử lý…' : 'Xác nhận'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
