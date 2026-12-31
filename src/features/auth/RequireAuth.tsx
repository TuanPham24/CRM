import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { useAuth } from './auth-context'
import { ChangePasswordPage } from './ChangePasswordPage'

export function FullPageMessage({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="max-w-md space-y-4 text-center">{children}</div>
    </main>
  )
}

/** Chặn trang khi chưa đăng nhập; báo rõ khi tài khoản bị khóa / chưa có vai trò. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const auth = useAuth()
  const location = useLocation()

  if (auth.status === 'loading') {
    return (
      <FullPageMessage>
        <p className="text-muted-foreground">Đang tải…</p>
      </FullPageMessage>
    )
  }

  if (auth.status === 'signed_out') {
    return <Navigate to="/dang-nhap" replace state={{ from: location.pathname }} />
  }

  if (auth.user.role == null) {
    return (
      <FullPageMessage>
        <h1 className="text-xl font-semibold">Tài khoản chưa thể sử dụng</h1>
        <p className="text-muted-foreground">
          Tài khoản <span className="font-medium text-foreground">{auth.user.email}</span> đã bị
          khóa hoặc chưa được cấp quyền. Vui lòng liên hệ quản trị hệ thống.
        </p>
        <Button variant="outline" onClick={() => void auth.signOut()}>
          Đăng xuất
        </Button>
      </FullPageMessage>
    )
  }

  if (auth.user.mustChangePassword) {
    return <ChangePasswordPage email={auth.user.email} />
  }

  return children
}
