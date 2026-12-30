import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, type ReactNode } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { toUserMessage } from '@/lib/errors'

const schema = z.object({
  reason: z.string().trim().min(1, 'Cần ghi lý do').max(500, 'Tối đa 500 ký tự'),
})

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  confirmLabel: string
  destructive?: boolean
  /** Nội dung thêm phía trên ô lý do (ví dụ ô chọn vai trò). */
  children?: ReactNode
  successMessage: string
  onConfirm: (reason: string) => Promise<void>
}

/** Hộp xác nhận thao tác quản trị, bắt buộc ghi lý do (lưu vào nhật ký). */
export function ConfirmReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  children,
  successMessage,
  onConfirm,
}: Props) {
  const form = useForm<{ reason: string }>({ resolver: zodResolver(schema), defaultValues: { reason: '' } })
  useEffect(() => {
    if (open) form.reset({ reason: '' })
  }, [open, form])

  const onSubmit = form.handleSubmit(async ({ reason }) => {
    try {
      await onConfirm(reason)
      toast.success(successMessage)
      onOpenChange(false)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  const { errors, isSubmitting } = form.formState
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form id="confirm-reason-form" onSubmit={onSubmit} noValidate className="space-y-4">
          {children}
          <div className="space-y-1.5">
            <Label htmlFor="admin-reason">
              Lý do<span className="text-destructive">*</span>
            </Label>
            <Textarea id="admin-reason" rows={3} aria-invalid={!!errors.reason} {...form.register('reason')} />
            {errors.reason && <p className="text-sm text-destructive">{errors.reason.message}</p>}
          </div>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button
            type="submit"
            form="confirm-reason-form"
            variant={destructive ? 'destructive' : 'default'}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Đang xử lý…' : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
