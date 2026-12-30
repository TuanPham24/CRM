import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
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
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { toUserMessage } from '@/lib/errors'
import { formatVnd } from '@/lib/format'
import { DEAL_STAGE_LABELS, OPEN_DEAL_STAGES } from '@/lib/labels'
import { useCreateDeal, useDealServices, useUpdateDeal, type Deal } from './api'
import {
  computeDealAmounts,
  dealFormSchema,
  emptyDealForm,
  parseVnd,
  VAT_RATES,
  type DealFormValues,
} from './schema'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
} & ({ mode: 'create'; customerId: string } | { mode: 'edit'; deal: Deal })

export function Field({
  id,
  label,
  error,
  required,
  hint,
  children,
}: {
  id: string
  label: string
  error?: string
  required?: boolean
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

const groupDigits = (n: number) => (n ? n.toLocaleString('vi-VN') : '')

function toFormValues(d: Deal): DealFormValues {
  return {
    title: d.title,
    service_id: d.service_id ?? '',
    stage: OPEN_DEAL_STAGES.find((s) => s === d.stage) ?? 'moi',
    expected_close_date: d.expected_close_date ?? '',
    list_amount: groupDigits(d.list_amount),
    discount_amount: groupDigits(d.discount_amount),
    vat_rate_percent: String(d.vat_rate_percent) as DealFormValues['vat_rate_percent'],
  }
}

/** Tạo deal cho khách, hoặc sửa deal đang mở. */
export function DealFormDialog(props: Props) {
  const { open, onOpenChange } = props
  const isEdit = props.mode === 'edit'
  const services = useDealServices()
  const create = useCreateDeal(props.mode === 'create' ? props.customerId : '')
  const update = useUpdateDeal(props.mode === 'edit' ? props.deal.id : '')
  const initial = props.mode === 'edit' ? toFormValues(props.deal) : emptyDealForm

  const form = useForm<DealFormValues>({ resolver: zodResolver(dealFormSchema), defaultValues: initial })

  useEffect(() => {
    if (open) form.reset(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const [list, discount, vat] = useWatch({
    control: form.control,
    name: ['list_amount', 'discount_amount', 'vat_rate_percent'],
  })
  const l = parseVnd(list)
  const d = parseVnd(discount)
  const preview = Number.isNaN(l) || Number.isNaN(d) || d > l ? null : computeDealAmounts(l, d, Number(vat))

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (isEdit) await update.mutateAsync(values)
      else await create.mutateAsync(values)
      toast.success(isEdit ? 'Đã lưu deal' : 'Đã tạo deal')
      onOpenChange(false)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  const { errors, isSubmitting } = form.formState
  // Hiển thị lại số có dấu chấm khi rời ô.
  const formatOnBlur = (name: 'list_amount' | 'discount_amount') => () => {
    const n = parseVnd(form.getValues(name))
    if (!Number.isNaN(n)) form.setValue(name, groupDigits(n))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Sửa deal' : 'Tạo deal'}</DialogTitle>
          <DialogDescription>
            Doanh số = giá niêm yết − chiết khấu (chưa gồm VAT). Báo Thắng / Thua bằng nút riêng.
          </DialogDescription>
        </DialogHeader>
        <form id="deal-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="title" label="Tên deal" required error={errors.title?.message}>
              <Input id="title" aria-invalid={!!errors.title} {...form.register('title')} />
            </Field>
          </div>
          <Field id="service_id" label="Dịch vụ">
            <NativeSelect id="service_id" {...form.register('service_id')}>
              <option value="">Chưa chọn</option>
              {(services.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="stage" label="Giai đoạn">
            <NativeSelect id="stage" {...form.register('stage')}>
              {OPEN_DEAL_STAGES.map((s) => (
                <option key={s} value={s}>
                  {DEAL_STAGE_LABELS[s]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="list_amount" label="Giá niêm yết (₫)" error={errors.list_amount?.message}>
            <Input
              id="list_amount"
              inputMode="numeric"
              placeholder="0"
              aria-invalid={!!errors.list_amount}
              {...form.register('list_amount', { onBlur: formatOnBlur('list_amount') })}
            />
          </Field>
          <Field id="discount_amount" label="Chiết khấu (₫)" error={errors.discount_amount?.message}>
            <Input
              id="discount_amount"
              inputMode="numeric"
              placeholder="0"
              aria-invalid={!!errors.discount_amount}
              {...form.register('discount_amount', { onBlur: formatOnBlur('discount_amount') })}
            />
          </Field>
          <Field id="vat_rate_percent" label="Thuế VAT">
            <NativeSelect id="vat_rate_percent" {...form.register('vat_rate_percent')}>
              {VAT_RATES.map((r) => (
                <option key={r} value={String(r)}>
                  {r}%
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="expected_close_date" label="Dự kiến chốt" error={errors.expected_close_date?.message}>
            <Input id="expected_close_date" type="date" {...form.register('expected_close_date')} />
          </Field>
          <dl className="grid grid-cols-3 gap-2 rounded-md border bg-muted/40 p-3 text-sm sm:col-span-2">
            <div>
              <dt className="text-xs text-muted-foreground">Doanh số</dt>
              <dd className="font-medium tabular-nums">{preview ? formatVnd(preview.amount) : '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">VAT</dt>
              <dd className="tabular-nums">{preview ? formatVnd(preview.vat) : '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Khách thanh toán</dt>
              <dd className="tabular-nums">{preview ? formatVnd(preview.total) : '—'}</dd>
            </div>
          </dl>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" form="deal-form" disabled={isSubmitting}>
            {isSubmitting ? 'Đang lưu…' : isEdit ? 'Lưu' : 'Tạo deal'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
