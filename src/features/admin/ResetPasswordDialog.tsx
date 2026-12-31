import { Copy } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toUserMessage } from '@/lib/errors'
import { useResetPassword, type AdminUser } from './api'

type Props = { user: AdminUser; onOpenChange: (open: boolean) => void }

/** Xác nhận rồi đặt lại mật khẩu tạm; mật khẩu tạm hiện đúng một lần. */
export function ResetPasswordDialog({ user, onOpenChange }: Props) {
  const reset = useResetPassword()
  const [tempPassword, setTempPassword] = useState<string | null>(null)
  const name = user.full_name || user.email

  async function onConfirm() {
    try {
      const res = await reset.mutateAsync(user.id)
      setTempPassword(res.temp_password)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Đã sao chép')
    } catch {
      toast.error('Không sao chép được, hãy chép tay')
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        {tempPassword ? (
          <>
            <DialogHeader>
              <DialogTitle>Đã đặt lại mật khẩu</DialogTitle>
              <DialogDescription>
                Gửi mật khẩu tạm cho {name} qua kênh riêng (gặp trực tiếp, Zalo cá nhân). Mật khẩu này chỉ hiện một lần.
                Khi đăng nhập, hệ thống bắt họ đặt mật khẩu mới.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Email đăng nhập</Label>
                <div className="flex gap-2">
                  <Input readOnly value={user.email} />
                  <Button type="button" variant="outline" size="icon" aria-label="Sao chép email" onClick={() => void copy(user.email)}>
                    <Copy className="size-4" />
                  </Button>
                </div>
              </div>
              <div className="space-y-1">
                <Label>Mật khẩu tạm</Label>
                <div className="flex gap-2">
                  <Input readOnly value={tempPassword} className="font-mono" />
                  <Button type="button" variant="outline" size="icon" aria-label="Sao chép mật khẩu tạm" onClick={() => void copy(tempPassword)}>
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
          <>
            <DialogHeader>
              <DialogTitle>Đặt lại mật khẩu</DialogTitle>
              <DialogDescription>
                {name} sẽ bị đăng xuất khỏi mọi thiết bị và chỉ đăng nhập được bằng mật khẩu tạm mới. Thao tác được ghi vào
                nhật ký.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={reset.isPending}>
                Hủy
              </Button>
              <Button onClick={() => void onConfirm()} disabled={reset.isPending}>
                {reset.isPending ? 'Đang đặt lại…' : 'Đặt lại mật khẩu'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
