import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toUserMessage } from '@/lib/errors'
import { changeOwnPassword } from './api'
import { useAuth } from './auth-context'
import { newPasswordSchema } from './password-schema'

type Values = z.infer<typeof newPasswordSchema>

/** Bắt buộc đổi mật khẩu tạm do admin cấp trước khi vào hệ thống. */
export function ChangePasswordPage({ email }: { email: string }) {
  const auth = useAuth()
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(newPasswordSchema), defaultValues: { password: '', confirm: '' } })

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null)
    try {
      await changeOwnPassword(v.password)
      toast.success('Đã đổi mật khẩu')
      await queryClient.invalidateQueries({ queryKey: ['current-user'] })
    } catch (e) {
      setError(toUserMessage(e))
    }
  })
  const { errors, isSubmitting } = form.formState

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Đặt mật khẩu mới</CardTitle>
          <CardDescription>
            Tài khoản <span className="font-medium text-foreground">{email}</span> đang dùng mật khẩu tạm do quản trị
            cấp. Hãy đặt mật khẩu của riêng bạn để tiếp tục.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <div className="space-y-2">
              <Label htmlFor="new-password">Mật khẩu mới</Label>
              <Input id="new-password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...form.register('password')} />
              {errors.password ? (
                <p className="text-sm text-destructive">{errors.password.message}</p>
              ) : (
                <p className="text-xs text-muted-foreground">Tối thiểu 10 ký tự, có cả chữ và số.</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Nhập lại mật khẩu mới</Label>
              <Input id="confirm-password" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...form.register('confirm')} />
              {errors.confirm && <p className="text-sm text-destructive">{errors.confirm.message}</p>}
            </div>
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Đang lưu…' : 'Lưu mật khẩu'}
            </Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => void auth.signOut()}>
              Đăng xuất
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
