import { LogOut, UserRound } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { can } from '@/features/auth/permissions'
import { useAuth, useCurrentUser } from '@/features/auth/auth-context'
import { ROLE_LABELS, type AppRole } from '@/lib/labels'
import { cn } from '@/lib/utils'

type NavItem = { to: string; label: string; visible: (role: AppRole | null) => boolean }

/** Menu theo vai trò. Thêm mục mới khi làm các màn hình deal, báo cáo, quản trị. */
const NAV_ITEMS: NavItem[] = [
  { to: '/khach-hang', label: 'Khách hàng', visible: can.viewCustomers },
  { to: '/deal', label: 'Deal', visible: can.viewDeals },
  { to: '/lead-facebook', label: 'Lead Facebook', visible: can.viewSocialLeads },
  { to: '/canh-bao-lead', label: 'Cảnh báo lead', visible: can.viewLeadAlerts },
  { to: '/bao-cao', label: 'Báo cáo', visible: can.viewReports },
  { to: '/nhap-xuat', label: 'Nhập / xuất', visible: can.viewDataTools },
  { to: '/quan-tri', label: 'Quản trị', visible: can.manageSystem },
]

export function AppShell() {
  const { signOut } = useAuth()
  const user = useCurrentUser()
  const items = NAV_ITEMS.filter((item) => item.visible(user.role))

  return (
    <div className="min-h-svh bg-muted/30">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <NavLink to="/" className="shrink-0 font-semibold">
            CRM NetViet
          </NavLink>
          <nav aria-label="Menu chính" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'rounded-md px-3 py-1.5 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground',
                    isActive && 'bg-muted font-medium text-foreground',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-2">
                <UserRound className="size-4" />
                <span className="hidden max-w-40 truncate sm:inline">{user.fullName}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="space-y-0.5">
                <div className="truncate">{user.fullName}</div>
                <div className="truncate text-xs font-normal text-muted-foreground">
                  {user.email}
                </div>
                <div className="text-xs font-normal text-muted-foreground">
                  {user.role ? ROLE_LABELS[user.role] : ''}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void signOut()}>
                <LogOut className="size-4" />
                Đăng xuất
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
