import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { useAssignableUsers } from '@/features/customers/api'
import { toUserMessage } from '@/lib/errors'
import { isValidPhone } from '@/lib/phone'
import { useConvertSocialContact, type SocialContact } from './api'

const schema = z
  .object({
    full_name: z.string().trim().min(1, 'Nhập họ tên').max(120, 'Tối đa 120 ký tự'),
    phone: z.string().trim().refine((v) => v === '' || isValidPhone(v), 'Số điện thoại không hợp lệ'),
    email: z.string().trim().refine((v) => v === '' || z.email().safeParse(v).success, 'Email không hợp lệ'),
    owner_id: z.string(),
  })
  .refine((v) => v.phone !== '' || v.email !== '', { path: ['phone'], message: 'Cần SĐT hoặc email' })

type Values = z.infer<typeof schema>

/** Tạo khách từ lead Facebook khi đã hỏi được SĐT/email. Trùng khách đã có thì DB nối vào khách đó. */
export function ConvertSocialDialog({ contact, onClose }: { contact: SocialContact; onClose: () => void }) {
  const convert = useConvertSocialContact()
  const owners = useAssignableUsers(true)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: contact.display_name ?? '', phone: '', email: '', owner_id: '' },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await convert.mutateAsync({ id: contact.id, values })
      toast.success('Đã tạo khách từ lead Facebook')
      onClose()
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Tạo khách từ lead Facebook</DialogTitle>
            <DialogDescription>
              Nhập SĐT hoặc email đã hỏi được qua Messenger. Nếu trùng khách đã có, lead được nối vào khách đó (không
              đổi người phụ trách).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="sc-name">Họ tên</Label>
            <Input id="sc-name" aria-invalid={!!errors.full_name} {...form.register('full_name')} />
            {errors.full_name && <p className="text-sm text-destructive">{errors.full_name.message}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sc-phone">Số điện thoại</Label>
              <Input id="sc-phone" inputMode="tel" aria-invalid={!!errors.phone} {...form.register('phone')} />
              {errors.phone && <p className="text-sm text-destructive">{errors.phone.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sc-email">Email</Label>
              <Input id="sc-email" type="email" aria-invalid={!!errors.email} {...form.register('email')} />
              {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-owner">Giao cho</Label>
            <NativeSelect id="sc-owner" {...form.register('owner_id')}>
              <option value="">Để trong kho</option>
              {(owners.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name || u.email}
                </option>
              ))}
            </NativeSelect>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Đang lưu…' : 'Tạo khách'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
