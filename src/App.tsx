import { lazy, Suspense, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { useCurrentUser } from '@/features/auth/auth-context'
import { can } from '@/features/auth/permissions'
import { HomePage } from '@/features/home/HomePage'

// Tách code theo trang: chỉ tải màn hình khi người dùng mở (giảm dung lượng tải lần đầu).
const AdminPage = lazy(() => import('@/features/admin/AdminPage').then((m) => ({ default: m.AdminPage })))
const CustomerDetailPage = lazy(() =>
  import('@/features/customers/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage })),
)
const CustomersPage = lazy(() => import('@/features/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })))
const DataPage = lazy(() => import('@/features/import-export/DataPage').then((m) => ({ default: m.DataPage })))
const DealsPage = lazy(() => import('@/features/deals/DealsPage').then((m) => ({ default: m.DealsPage })))
const LeadAlertsPage = lazy(() => import('@/features/reports/LeadAlertsPage').then((m) => ({ default: m.LeadAlertsPage })))
const SocialLeadsPage = lazy(() => import('@/features/social/SocialLeadsPage').then((m) => ({ default: m.SocialLeadsPage })))
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })))

function PageFallback() {
  return <p className="text-muted-foreground">Đang tải…</p>
}

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
    },
  })
}

/** Trang chủ: người xem được khách thì vào thẳng danh sách khách. */
function IndexRoute() {
  const user = useCurrentUser()
  return can.viewCustomers(user.role) ? <Navigate to="/khach-hang" replace /> : <HomePage />
}

/** Chặn vào trang khi vai trò không có quyền (dữ liệu vẫn do RLS bảo vệ). */
function RoleGate({ allowed, children }: { allowed: boolean; children: ReactNode }) {
  return allowed ? <Suspense fallback={<PageFallback />}>{children}</Suspense> : <Navigate to="/" replace />
}

function CustomersRoute({ detail = false }: { detail?: boolean }) {
  const user = useCurrentUser()
  return (
    <RoleGate allowed={can.viewCustomers(user.role)}>
      {detail ? <CustomerDetailPage /> : <CustomersPage />}
    </RoleGate>
  )
}

function DealsRoute() {
  const user = useCurrentUser()
  return (
    <RoleGate allowed={can.viewDeals(user.role)}>
      <DealsPage />
    </RoleGate>
  )
}

function ReportsRoute() {
  const user = useCurrentUser()
  return (
    <RoleGate allowed={can.viewReports(user.role)}>
      <ReportsPage />
    </RoleGate>
  )
}

function LeadAlertsRoute() {
  const user = useCurrentUser()
  return (
    <RoleGate allowed={can.viewLeadAlerts(user.role)}>
      <LeadAlertsPage />
    </RoleGate>
  )
}

function SocialLeadsRoute() {
  const user = useCurrentUser()
  return (
    <RoleGate allowed={can.viewSocialLeads(user.role)}>
      <SocialLeadsPage />
    </RoleGate>
  )
}

function DataRoute() {
  const user = useCurrentUser()
  return (
    <RoleGate allowed={can.viewDataTools(user.role)}>
      <DataPage />
    </RoleGate>
  )
}

function AdminRoute() {
  const user = useCurrentUser()
  return (
    <RoleGate allowed={can.manageSystem(user.role)}>
      <AdminPage />
    </RoleGate>
  )
}

function NotFoundPage() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <p className="text-muted-foreground">Không tìm thấy trang.</p>
    </div>
  )
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/dang-nhap" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<IndexRoute />} />
        <Route path="khach-hang" element={<CustomersRoute />} />
        <Route path="khach-hang/:id" element={<CustomersRoute detail />} />
        <Route path="deal" element={<DealsRoute />} />
        <Route path="bao-cao" element={<ReportsRoute />} />
        <Route path="canh-bao-lead" element={<LeadAlertsRoute />} />
        <Route path="lead-facebook" element={<SocialLeadsRoute />} />
        <Route path="nhap-xuat" element={<DataRoute />} />
        <Route path="quan-tri" element={<AdminRoute />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default function App({ queryClient = createQueryClient() }: { queryClient?: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
      <Toaster position="top-right" richColors />
    </QueryClientProvider>
  )
}
