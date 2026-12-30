import { useCurrentUser } from '@/features/auth/auth-context'
import { ROLE_LABELS } from '@/lib/labels'

/** Trang chủ tạm thời; các màn hình nghiệp vụ được thêm dần vào menu. */
export function HomePage() {
  const user = useCurrentUser()
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">Xin chào, {user.fullName}</h1>
      <p className="text-muted-foreground">
        Bạn đang đăng nhập với vai trò {user.role ? ROLE_LABELS[user.role] : ''}.
      </p>
      {user.role === 'marketing' && (
        <p className="text-muted-foreground">
          Báo cáo số liệu theo nguồn và chiến dịch sẽ có ở bản cập nhật tiếp theo.
        </p>
      )}
    </div>
  )
}
