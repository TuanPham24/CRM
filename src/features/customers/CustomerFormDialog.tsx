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
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/features/auth/auth-context'
import { toUserMessage } from '@/lib/errors'
import { CONSULT_STATUS_LABELS, options, POTENTIAL_LEVEL_LABELS } from '@/lib/labels'
import { useAssignableUsers, useCreateCustomer, useLeadSources, useUpdateCustomer } from './api'
import { customerFormSchema, emptyCustomerForm, type CustomerFormValues } from './schema'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
} & ({ mode: 'create' } | { mode: 'edit'; customerId: string; initialValues: CustomerFormValues })

function Field({
  id,
  label,
  error,
  required,
  className,
  children,
}: {
  id: string
  label: string
  error?: string
  required?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className ?? 'space-y-1.5'}>
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

export function CustomerFormDialog(props: Props) {
  const { open, onOpenChange } = props
  const user = useCurrentUser()
  const isEdit = props.mode === 'edit'
  // Sale thêm khách: DB tự quyết người phụ trách theo nguồn. Leader/admin chọn người phụ trách.
  const chooseOwner = !isEdit && (user.role === 'admin' || user.role === 'sale_leader')

  const sources = useLeadSources()
  const assignable = useAssignableUsers(open && chooseOwner)
  const createMutation = useCreateCustomer()
  const updateMutation = useUpdateCustomer(isEdit ? props.customerId : '')

  const defaults = isEdit
    ? props.initialValues
    : { ...emptyCustomerForm, owner_id: chooseOwner ? user.id : '' }

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: defaults,
  })

  // Mở lại hộp thoại thì nạp lại giá trị ban đầu.
  useEffect(() => {
    if (open) form.reset(defaults)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const sourceId = useWatch({ control: form.control, name: 'source_id' })
  const selectedSource = sources.data?.find((s) => s.id === sourceId)
  const goesToPool = user.role === 'sale' && !isEdit && selectedSource && !selectedSource.is_self_sourced

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (isEdit) {
        await updateMutation.mutateAsync(values)
        toast.success('Đã lưu thông tin khách')
      } else {
        await createMutation.mutateAsync({ values, includeOwner: chooseOwner })
        toast.success(
          goesToPool
            ? 'Đã thêm khách vào kho lead chung. Trưởng nhóm sẽ phân bổ.'
            : 'Đã thêm khách',
        )
      }
      onOpenChange(false)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  const { errors, isSubmitting } = form.formState
  const r = form.register

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Sửa thông tin khách' : 'Thêm khách hàng'}</DialogTitle>
          <DialogDescription>
            Cần ít nhất số điện thoại hoặc email. Hệ thống tự phát hiện khách trùng.
          </DialogDescription>
        </DialogHeader>

        <form id="customer-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field id="full_name" label="Họ tên" required error={errors.full_name?.message} className="space-y-1.5 sm:col-span-2">
            <Input id="full_name" aria-invalid={!!errors.full_name} {...r('full_name')} />
          </Field>
          <Field id="phone" label="Số điện thoại" error={errors.phone?.message}>
            <Input id="phone" type="tel" inputMode="tel" aria-invalid={!!errors.phone} {...r('phone')} />
          </Field>
          <Field id="email" label="Email" error={errors.email?.message}>
            <Input id="email" type="email" aria-invalid={!!errors.email} {...r('email')} />
          </Field>
          <Field id="company_name" label="Công ty" error={errors.company_name?.message}>
            <Input id="company_name" {...r('company_name')} />
          </Field>
          <Field id="job_title" label="Chức vụ" error={errors.job_title?.message}>
            <Input id="job_title" {...r('job_title')} />
          </Field>
          <Field id="province" label="Tỉnh/thành" error={errors.province?.message}>
            <Input id="province" {...r('province')} />
          </Field>
          <Field id="source_id" label="Nguồn khách" required error={errors.source_id?.message}>
            <NativeSelect id="source_id" aria-invalid={!!errors.source_id} {...r('source_id')}>
              <option value="">Chọn nguồn…</option>
              {sources.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {goesToPool && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:col-span-2">
              Khách từ nguồn công ty sẽ vào <strong>kho lead chung</strong> để trưởng nhóm phân bổ.
              Sau khi lưu, bạn sẽ không thấy khách này cho tới khi được giao.
            </p>
          )}
          <Field id="campaign" label="Chiến dịch" error={errors.campaign?.message}>
            <Input id="campaign" {...r('campaign')} />
          </Field>
          {chooseOwner && (
            <Field id="owner_id" label="Người phụ trách">
              <NativeSelect id="owner_id" {...r('owner_id')}>
                <option value="">Chưa giao (vào kho)</option>
                {assignable.data?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name || u.email}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field id="consult_status" label="Trạng thái tư vấn">
            <NativeSelect id="consult_status" {...r('consult_status')}>
              {options(CONSULT_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="potential_level" label="Mức tiềm năng">
            <NativeSelect id="potential_level" {...r('potential_level')}>
              <option value="">Chưa đánh giá</option>
              {options(POTENTIAL_LEVEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="expected_close_date" label="Dự kiến chốt" error={errors.expected_close_date?.message}>
            <Input id="expected_close_date" type="date" {...r('expected_close_date')} />
          </Field>
          <Field id="need_summary" label="Nhu cầu" error={errors.need_summary?.message} className="space-y-1.5 sm:col-span-2">
            <Textarea id="need_summary" rows={3} {...r('need_summary')} />
          </Field>
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-0.5 size-4" {...r('marketing_consent')} />
            <span>
              Khách <strong>đồng ý nhận thông tin quảng cáo</strong>. Chỉ đánh dấu khi khách đã
              đồng ý rõ ràng.
            </span>
          </label>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" form="customer-form" disabled={isSubmitting}>
            {isSubmitting ? 'Đang lưu…' : isEdit ? 'Lưu' : 'Thêm khách'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
