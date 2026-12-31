import { KeyRound, Lock, LockOpen, UserCog, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCurrentUser } from '@/features/auth/auth-context'
import { toUserMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { options, ROLE_LABELS, type AppRole } from '@/lib/labels'
import { useAdminUsers, useSetUserActive, useSetUserRole, useTeams, type AdminUser } from './api'
import { ConfirmReasonDialog } from './ConfirmReasonDialog'
import { CreateUserDialog } from './CreateUserDialog'
import { ResetPasswordDialog } from './ResetPasswordDialog'

type Action = { kind: 'role' | 'lock' | 'unlock' | 'reset'; user: AdminUser } | null

function normalize(s: string) {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/gi, 'd').toLowerCase()
}

export function UsersSection() {
  const me = useCurrentUser()
  const users = useAdminUsers()
  const teams = useTeams()
  const setRole = useSetUserRole()
  const setActive = useSetUserActive()
  const [action, setAction] = useState<Action>(null)
  const [newRole, setNewRole] = useState<AppRole>('sale')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)

  const teamName = new Map((teams.data ?? []).map((t) => [t.id, t.name]))
  const q = normalize(search.trim())
  const rows = (users.data ?? []).filter(
    (u) => !q || normalize(u.full_name).includes(q) || u.email.toLowerCase().includes(q),
  )
  const close = (open: boolean) => !open && setAction(null)

  return (
    <div className="space-y-4">
      <Alert>
        <AlertDescription>
          Bấm “Tạo tài khoản” để tạo sale, leader, marketing hoặc ban giám đốc: hệ thống cấp mật khẩu tạm và bắt
          người dùng đổi ở lần đăng nhập đầu. Khi nhân viên nghỉ việc: khóa tài khoản (không xóa), rồi leader chuyển
          khách của họ cho sale khác.
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="w-full max-w-sm">
          <Input
            type="search"
            aria-label="Tìm người dùng"
            placeholder="Tìm theo tên hoặc email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button onClick={() => setCreating(true)}>
          <UserPlus className="size-4" />
          Tạo tài khoản
        </Button>
      </div>

      {users.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(users.error)}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Người dùng</TableHead>
              <TableHead>Vai trò</TableHead>
              <TableHead>Nhóm</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((u) => {
              const self = u.id === me.id
              return (
                <TableRow key={u.id} className={u.is_active ? undefined : 'text-muted-foreground'}>
                  <TableCell>
                    <div className="font-medium">
                      {u.full_name || '—'}
                      {self && <span className="ml-1 text-xs font-normal text-muted-foreground">(bạn)</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {u.role ? ROLE_LABELS[u.role] : <Badge variant="outline">Chưa có vai trò</Badge>}
                  </TableCell>
                  <TableCell className="text-sm">
                    {u.teams.length === 0
                      ? '—'
                      : u.teams.map((t) => `${teamName.get(t.team_id) ?? '?'}${t.is_leader ? ' (leader)' : ''}`).join(', ')}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {u.is_active ? (
                      <Badge variant="secondary">Đang hoạt động</Badge>
                    ) : (
                      <Badge variant="destructive">Đã khóa {formatDate(u.deactivated_at)}</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {!self && (
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setNewRole(u.role ?? 'sale')
                            setAction({ kind: 'role', user: u })
                          }}
                        >
                          <UserCog className="size-4" />
                          Vai trò
                        </Button>
                        {u.is_active && u.role !== 'admin' && (
                          <Button size="sm" variant="outline" onClick={() => setAction({ kind: 'reset', user: u })}>
                            <KeyRound className="size-4" />
                            Đặt lại MK
                          </Button>
                        )}
                        {u.is_active ? (
                          <Button size="sm" variant="outline" onClick={() => setAction({ kind: 'lock', user: u })}>
                            <Lock className="size-4" />
                            Khóa
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setAction({ kind: 'unlock', user: u })}>
                            <LockOpen className="size-4" />
                            Mở khóa
                          </Button>
                        )}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
            {users.isPending && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Đang tải…
                </TableCell>
              </TableRow>
            )}
            {!users.isPending && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Không có người dùng nào khớp.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {creating && <CreateUserDialog open onOpenChange={setCreating} />}
      {action?.kind === 'reset' && <ResetPasswordDialog user={action.user} onOpenChange={close} />}

      {action?.kind === 'role' && (
        <ConfirmReasonDialog
          open
          onOpenChange={close}
          title="Đổi vai trò"
          description={`${action.user.full_name || action.user.email}: hiện là ${
            action.user.role ? ROLE_LABELS[action.user.role] : 'chưa có vai trò'
          }. Đổi vai trò có hiệu lực ngay và được ghi vào nhật ký.`}
          confirmLabel="Đổi vai trò"
          successMessage="Đã đổi vai trò"
          onConfirm={(reason) => setRole.mutateAsync({ userId: action.user.id, role: newRole, reason })}
        >
          <div className="space-y-1.5">
            <Label htmlFor="new-role">Vai trò mới</Label>
            <NativeSelect id="new-role" value={newRole} onChange={(e) => setNewRole(e.target.value as AppRole)}>
              {options(ROLE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
            {newRole === 'admin' && (
              <p className="text-xs text-destructive">Admin có toàn quyền với dữ liệu và tài khoản. Chỉ cấp khi thật cần.</p>
            )}
          </div>
        </ConfirmReasonDialog>
      )}
      {action?.kind === 'lock' && (
        <ConfirmReasonDialog
          open
          onOpenChange={close}
          title="Khóa tài khoản"
          description={`${action.user.full_name || action.user.email} sẽ không xem hay sửa được dữ liệu nữa. Khách đang phụ trách vẫn giữ nguyên: leader cần chuyển cho sale khác. Doanh số đã ghi không thay đổi.`}
          confirmLabel="Khóa tài khoản"
          destructive
          successMessage="Đã khóa tài khoản"
          onConfirm={(reason) => setActive.mutateAsync({ userId: action.user.id, active: false, reason })}
        />
      )}
      {action?.kind === 'unlock' && (
        <ConfirmReasonDialog
          open
          onOpenChange={close}
          title="Mở khóa tài khoản"
          description={`${action.user.full_name || action.user.email} sẽ dùng lại được hệ thống với vai trò hiện tại.`}
          confirmLabel="Mở khóa"
          successMessage="Đã mở khóa tài khoản"
          onConfirm={(reason) => setActive.mutateAsync({ userId: action.user.id, active: true, reason })}
        />
      )}
    </div>
  )
}
