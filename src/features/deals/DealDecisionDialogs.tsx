import { zodResolver } from '@hookform/resolvers/zod'
import { personName } from '@/lib/format'
import { useEffect, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { toUserMessage } from '@/lib/errors'
import { formatVnd, todayVn } from '@/lib/format'
import { DEAL_LOST_REASON_LABELS, options } from '@/lib/labels'
import {
  useApproveDeal,
  useMarkDealLost,
  useRejectDeal,
  useRevenueMonthFor,
  useSubmitDealWon,
  type Deal,
} from './api'
import { Field } from './DealFormDialog'
import { formatMonth, lostFormSchema, signedDateSchema, type LostFormValues } from './schema'

type BaseProps = { open: boolean; onOpenChange: (open: boolean) => void; deal: Deal }

function DecisionDialog({
  open,
  onOpenChange,
  title,
  description,
  formId,
  submitLabel,
  submitVariant,
  submitting,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  formId: string
  submitLabel: string
  submitVariant?: 'default' | 'destructive'
  submitting: boolean
  children: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" form={formId} variant={submitVariant} disabled={submitting}>
            {submitting ? 'Đang xử lý…' : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DealSummary({ deal }: { deal: Deal }) {
  return (
    <span>
      {deal.title}
      {deal.customer ? ` — ${deal.customer.full_name}` : ''}. Doanh số {formatVnd(deal.amount)} (chưa VAT).
    </span>
  )
}

/** Báo trước tháng ghi doanh số; nhấn mạnh khi tháng ký đã khóa sổ (cách B). */
function RevenueMonthHint({ signedDate }: { signedDate: string }) {
  const month = useRevenueMonthFor(signedDate)
  if (!month.data) return null
  const signedMonth = `${signedDate.slice(0, 7)}-01`
  if (month.data === signedMonth) {
    return <p className="text-xs text-muted-foreground">Doanh số ghi vào tháng {formatMonth(month.data)}.</p>
  }
  return (
    <Alert>
      <AlertDescription>
        Tháng {formatMonth(signedMonth)} đã khóa sổ doanh số. Ngày ký vẫn giữ nguyên, doanh số sẽ ghi vào
        tháng <strong>{formatMonth(month.data)}</strong>.
      </AlertDescription>
    </Alert>
  )
}

/**
 * mode 'submit': sale báo Thắng (chuyển sang Chờ duyệt).
 * mode 'approve': leader/admin duyệt, xác nhận hoặc sửa ngày ký.
 */
export function DealWonDialog({ open, onOpenChange, deal, mode }: BaseProps & { mode: 'submit' | 'approve' }) {
  const submit = useSubmitDealWon()
  const approve = useApproveDeal()
  const today = todayVn()
  const initial = { signed_date: mode === 'approve' ? (deal.contract_signed_date ?? '') : today }
  const form = useForm<{ signed_date: string }>({
    resolver: zodResolver(signedDateSchema(today)),
    defaultValues: initial,
  })
  useEffect(() => {
    if (open) form.reset(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const signedDate = useWatch({ control: form.control, name: 'signed_date' })

  const onSubmit = form.handleSubmit(async ({ signed_date }) => {
    try {
      if (mode === 'submit') {
        await submit.mutateAsync({ id: deal.id, signedDate: signed_date })
        toast.success('Đã báo thắng, chờ leader duyệt')
      } else {
        await approve.mutateAsync({ id: deal.id, signedDate: signed_date })
        toast.success('Đã duyệt deal thắng')
      }
      onOpenChange(false)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  const { errors, isSubmitting } = form.formState
  return (
    <DecisionDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === 'submit' ? 'Báo thắng deal' : 'Duyệt deal thắng'}
      description={
        <>
          <DealSummary deal={deal} />{' '}
          {mode === 'submit'
            ? 'Sau khi báo, deal chờ leader duyệt và không sửa được nữa.'
            : `Doanh số ghi cho ${personName(deal.owner, 'người phụ trách')}. Khách chuyển sang trạng thái Chốt.`}
        </>
      }
      formId="deal-won-form"
      submitLabel={mode === 'submit' ? 'Báo thắng' : 'Duyệt'}
      submitting={isSubmitting}
    >
      <form id="deal-won-form" onSubmit={onSubmit} noValidate className="space-y-3">
        <Field id="signed_date" label="Ngày ký hợp đồng" required error={errors.signed_date?.message}>
          <Input id="signed_date" type="date" max={today} aria-invalid={!!errors.signed_date} {...form.register('signed_date')} />
        </Field>
        {/^\d{4}-\d{2}-\d{2}$/.test(signedDate) && signedDate <= today && <RevenueMonthHint signedDate={signedDate} />}
      </form>
    </DecisionDialog>
  )
}

const rejectSchema = z.object({
  reason: z.string().trim().min(1, 'Cần ghi lý do').max(500, 'Tối đa 500 ký tự'),
})

/** Leader/admin từ chối: deal về Đàm phán, bắt buộc lý do. */
export function DealRejectDialog({ open, onOpenChange, deal }: BaseProps) {
  const reject = useRejectDeal()
  const form = useForm<{ reason: string }>({ resolver: zodResolver(rejectSchema), defaultValues: { reason: '' } })
  useEffect(() => {
    if (open) form.reset({ reason: '' })
  }, [open, form])

  const onSubmit = form.handleSubmit(async ({ reason }) => {
    try {
      await reject.mutateAsync({ id: deal.id, reason })
      toast.success('Đã từ chối, deal về giai đoạn Đàm phán')
      onOpenChange(false)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  const { errors, isSubmitting } = form.formState
  return (
    <DecisionDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Từ chối duyệt"
      description={
        <>
          <DealSummary deal={deal} /> Deal quay về giai đoạn Đàm phán để sale bổ sung.
        </>
      }
      formId="deal-reject-form"
      submitLabel="Từ chối"
      submitVariant="destructive"
      submitting={isSubmitting}
    >
      <form id="deal-reject-form" onSubmit={onSubmit} noValidate>
        <Field id="reject_reason" label="Lý do" required error={errors.reason?.message}>
          <Textarea id="reject_reason" rows={3} aria-invalid={!!errors.reason} {...form.register('reason')} />
        </Field>
      </form>
    </DecisionDialog>
  )
}

/** Báo Thua: chọn lý do; "Khác" bắt buộc ghi chú. */
export function DealLostDialog({ open, onOpenChange, deal }: BaseProps) {
  const markLost = useMarkDealLost()
  const empty = { reason: '', note: '' } as unknown as LostFormValues
  const form = useForm<LostFormValues>({ resolver: zodResolver(lostFormSchema), defaultValues: empty })
  useEffect(() => {
    if (open) form.reset(empty)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onSubmit = form.handleSubmit(async ({ reason, note }) => {
    try {
      await markLost.mutateAsync({ id: deal.id, reason, note })
      toast.success('Đã báo thua deal')
      onOpenChange(false)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  const { errors, isSubmitting } = form.formState
  return (
    <DecisionDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Báo thua deal"
      description={
        <>
          <DealSummary deal={deal} /> Sau khi báo thua, deal không mở lại được.
        </>
      }
      formId="deal-lost-form"
      submitLabel="Báo thua"
      submitVariant="destructive"
      submitting={isSubmitting}
    >
      <form id="deal-lost-form" onSubmit={onSubmit} noValidate className="space-y-3">
        <Field id="lost_reason" label="Lý do thua" required error={errors.reason?.message}>
          <NativeSelect id="lost_reason" aria-invalid={!!errors.reason} {...form.register('reason')}>
            <option value="">Chọn lý do</option>
            {options(DEAL_LOST_REASON_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="lost_note" label="Ghi chú" error={errors.note?.message}>
          <Textarea id="lost_note" rows={3} aria-invalid={!!errors.note} {...form.register('note')} />
        </Field>
      </form>
    </DecisionDialog>
  )
}
