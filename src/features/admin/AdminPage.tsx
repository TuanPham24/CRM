import { useSearchParams } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toUserMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { ROLE_LABELS, type AppRole } from '@/lib/labels'
import { cn } from '@/lib/utils'
import { useAdminUsers, useRoleHistory, type RoleChange } from './api'
import { HolidaysSection } from './HolidaysSection'
import { LeadFormsSection } from './LeadFormsSection'
import { PeriodLocksSection } from './PeriodLocksSection'
import { TeamsSection } from './TeamsSection'
import { UsersSection } from './UsersSection'

const ACTION_LABELS: Record<RoleChange['action'], string> = {
  set_role: 'Đổi vai trò',
  deactivate: 'Khóa tài khoản',
  reactivate: 'Mở khóa tài khoản',
  add_to_team: 'Thêm vào nhóm',
  remove_from_team: 'Bỏ khỏi nhóm',
  create_team: 'Tạo nhóm',
  reset_password: 'Đặt lại mật khẩu',
}

function roleText(v: string | null) {
  if (!v) return ''
  return v in ROLE_LABELS ? ROLE_LABELS[v as AppRole] : v
}

function describe(c: RoleChange) {
  switch (c.action) {
    case 'set_role':
      return `${roleText(c.old_value) || 'Chưa có'} → ${roleText(c.new_value)}`
    case 'add_to_team':
    case 'create_team':
      return c.new_value ?? ''
    case 'remove_from_team':
      return c.old_value ?? ''
    default:
      return ''
  }
}

/** Nhật ký đổi quyền, khóa tài khoản, xếp nhóm (chỉ được thêm, không sửa/xóa). */
function HistorySection() {
  const history = useRoleHistory()
  const users = useAdminUsers()
  const name = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email]))
  if (history.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{toUserMessage(history.error)}</AlertDescription>
      </Alert>
    )
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">100 thay đổi gần nhất. Nhật ký không sửa hay xóa được.</p>
      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Lúc</TableHead>
              <TableHead>Thao tác</TableHead>
              <TableHead>Người dùng</TableHead>
              <TableHead>Chi tiết</TableHead>
              <TableHead>Lý do</TableHead>
              <TableHead>Người thực hiện</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(history.data ?? []).map((c) => (
              <TableRow key={c.id}>
                <TableCell className="whitespace-nowrap tabular-nums">{formatDateTime(c.created_at)}</TableCell>
                <TableCell className="whitespace-nowrap">{ACTION_LABELS[c.action]}</TableCell>
                <TableCell>{c.action === 'create_team' ? '—' : (name.get(c.user_id) ?? '—')}</TableCell>
                <TableCell>{describe(c)}</TableCell>
                <TableCell className="max-w-64 text-sm break-words">{c.reason}</TableCell>
                <TableCell>{name.get(c.created_by) ?? '—'}</TableCell>
              </TableRow>
            ))}
            {history.isPending && (
              <TableRow>
                <TableCell colSpan={6} className="h-20 text-center text-muted-foreground">
                  Đang tải…
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

const TABS = [
  { value: 'nguoi-dung', label: 'Người dùng', render: () => <UsersSection /> },
  { value: 'nhom', label: 'Nhóm sale', render: () => <TeamsSection /> },
  { value: 'khoa-so', label: 'Khóa sổ tháng', render: () => <PeriodLocksSection /> },
  { value: 'ngay-nghi', label: 'Ngày nghỉ lễ', render: () => <HolidaysSection /> },
  { value: 'form-website', label: 'Form website', render: () => <LeadFormsSection /> },
  { value: 'nhat-ky', label: 'Nhật ký', render: () => <HistorySection /> },
] as const

/** Quản trị (chỉ admin; mọi thao tác do hàm DB kiểm tra quyền và ghi nhật ký). */
export function AdminPage() {
  const [params, setParams] = useSearchParams()
  const current = TABS.find((t) => t.value === params.get('muc')) ?? TABS[0]
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Quản trị</h1>
      <nav aria-label="Mục quản trị" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            aria-current={t.value === current.value ? 'page' : undefined}
            onClick={() => setParams({ muc: t.value }, { replace: true })}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap',
              t.value === current.value
                ? 'border-primary font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {current.render()}
    </div>
  )
}
