import { zodResolver } from '@hookform/resolvers/zod'
import { Copy } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { toUserMessage } from '@/lib/errors'
import { ROLE_LABELS } from '@/lib/labels'
import { useCreateUser, useTeams, type CreatedUser } from './api'

const CREATABLE = ['sale', 'sale_leader', 'marketing', 'director'] as const

const createUserSchema = z.object({
  full_name: z.string().trim().min(1, 'Nhập họ tên').max(120, 'Tối đa 120 ký tự'),
  email: z.string().trim().min(1, 'Nhập email').pipe(z.email('Email không hợp lệ')),
  role: z.enum(CREATABLE),
  team_id: z.string(),
})
type Values = z.infer<typeof createUserSchema>

const empty: Values = { full_name: '', email: '', role: 'sale', team_id: '' }

/**
 * Admin tạo tài khoản mới; hiện mật khẩu tạm đúng một lần để admin gửi cho người dùng.
 * Component cha chỉ render khi mở, nên mỗi lần mở là một form mới (mật khẩu tạm không còn lại trong state).
 */
export function CreateUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const teams = useTeams()
  const createUser = useCreateUser()
  const [created, setCreated] = useState<CreatedUser | null>(null)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(createUserSchema), defaultValues: empty })

  const role = useWatch({ control: form.control, name: 'role' })
  const inTeam = role === 'sale' || role === 'sale_leader'

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null)
    try {
      const result = await createUser.mutateAsync({
        full_name: v.full_name,
        email: v.email,
        role: v.role,
        team_id: inTeam && v.team_id ? v.team_id : null,
      })
      setCreated(result)
    } catch (e) {
      setError(toUserMessage(e))
    }
  })

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Đã sao chép')
    } catch {
      toast.error('Không sao chép được, hãy chép tay')
    }
  }

  const { errors, isSubmitting } = form.formState

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Đã tạo tài khoản</DialogTitle>
              <DialogDescription>
                Gửi email và mật khẩu tạm cho người dùng qua kênh riêng (gặp trực tiếp, Zalo cá nhân). Mật khẩu này
                chỉ hiện một lần. Ở lần đăng nhập đầu, hệ thống bắt họ đặt mật khẩu mới.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Email đăng nhập</Label>
                <div className="flex gap-2">
                  <Input readOnly value={created.email} />
                  <Button type="button" variant="outline" size="icon" aria-label="Sao chép email" onClick={() => void copy(created.email)}>
                    <Copy className="size-4" />
                  </Button>
                </div>
              </div>
              <div className="space-y-1">
                <Label>Mật khẩu tạm</Label>
                <div className="flex gap-2">
                  <Input readOnly value={created.temp_password} className="font-mono" />
                  <Button type="button" variant="outline" size="icon" aria-label="Sao chép mật khẩu tạm" onClick={() => void copy(created.temp_password)}>
                    <Copy className="size-4" />
                  </Button>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>Xong</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>Tạo tài khoản</DialogTitle>
              <DialogDescription>
                Tài khoản dùng được ngay với mật khẩu tạm. Muốn tạo admin mới thì làm theo runbook, không tạo ở đây.
              </DialogDescription>
            </DialogHeader>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="cu-name">Họ tên</Label>
              <Input id="cu-name" aria-invalid={!!errors.full_name} {...form.register('full_name')} />
              {errors.full_name && <p className="text-sm text-destructive">{errors.full_name.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cu-email">Email công ty</Label>
              <Input id="cu-email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...form.register('email')} />
              {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cu-role">Vai trò</Label>
              <NativeSelect id="cu-role" {...form.register('role')}>
                {CREATABLE.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {inTeam && (
              <div className="space-y-1.5">
                <Label htmlFor="cu-team">Nhóm</Label>
                <NativeSelect id="cu-team" {...form.register('team_id')}>
                  <option value="">Mặc định (Sale chung)</option>
                  {(teams.data ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </NativeSelect>
                {role === 'sale_leader' && <p className="text-xs text-muted-foreground">Người này sẽ là leader của nhóm đã chọn.</p>}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Đang tạo…' : 'Tạo tài khoản'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
