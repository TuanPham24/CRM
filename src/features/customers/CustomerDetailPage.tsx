import { ArrowLeft, Pencil, Plus, UserRoundCog } from 'lucide-react'
import { personName } from '@/lib/format'
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ActivityTimeline } from '@/features/activities/ActivityTimeline'
import { can } from '@/features/auth/permissions'
import { useCurrentUser } from '@/features/auth/auth-context'
import { useCustomerDeals } from '@/features/deals/api'
import { DealActions, DealStageBadge } from '@/features/deals/DealActions'
import { DealFormDialog } from '@/features/deals/DealFormDialog'
import { formatMonth } from '@/features/deals/schema'
import { toUserMessage } from '@/lib/errors'
import { formatDate, formatDateTime, formatVnd } from '@/lib/format'
import { POTENTIAL_LEVEL_LABELS } from '@/lib/labels'
import { formatPhone } from '@/lib/phone'
import { useCustomer, type CustomerDetail } from './api'
import { ConsultStatusBadge } from './customer-cells'
import { CustomerFormDialog } from './CustomerFormDialog'
import type { CustomerFormValues } from './schema'
import { TransferDialog } from './TransferDialog'

function toFormValues(c: CustomerDetail): CustomerFormValues {
  return {
    full_name: c.full_name,
    phone: c.phone ?? '',
    email: c.email ?? '',
    company_name: c.company_name ?? '',
    job_title: c.job_title ?? '',
    province: c.province ?? '',
    need_summary: c.need_summary ?? '',
    source_id: c.source_id ?? '',
    campaign: c.campaign ?? '',
    consult_status: c.consult_status,
    potential_level: c.potential_level ?? '',
    expected_close_date: c.expected_close_date ?? '',
    marketing_consent: c.marketing_consent,
    owner_id: c.owner_id ?? '',
  }
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  )
}

function CustomerDeals({ customerId }: { customerId: string }) {
  const deals = useCustomerDeals(customerId)
  if (deals.isPending) return <p className="text-sm text-muted-foreground">Đang tải…</p>
  if (deals.isError) return <p className="text-sm text-destructive">{toUserMessage(deals.error)}</p>
  if (deals.data.length === 0) return <p className="text-sm text-muted-foreground">Chưa có deal nào.</p>
  return (
    <ul className="divide-y">
      {deals.data.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <div className="min-w-0">
            <div className="truncate font-medium">{d.title}</div>
            <div className="text-xs text-muted-foreground">
              {d.contract_signed_date
                ? `Ký ngày ${formatDate(d.contract_signed_date)}${
                    d.revenue_month && d.revenue_month !== `${d.contract_signed_date.slice(0, 7)}-01`
                      ? ` · ghi số tháng ${formatMonth(d.revenue_month)}`
                      : ''
                  }`
                : `Cập nhật ${formatDate(d.updated_at)}`}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="tabular-nums">{formatVnd(d.amount)}</span>
            <DealStageBadge stage={d.stage} />
            <DealActions deal={d} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function CustomerDetailPage() {
  const { id = '' } = useParams()
  const user = useCurrentUser()
  const navigate = useNavigate()
  const location = useLocation()
  const backTo = (location.state as { from?: string } | null)?.from ?? '/khach-hang'
  const query = useCustomer(id)
  const [editOpen, setEditOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [dealOpen, setDealOpen] = useState(false)

  const back = (
    <Button variant="ghost" size="sm" asChild className="-ml-2">
      <Link to={backTo}>
        <ArrowLeft className="size-4" />
        Danh sách khách
      </Link>
    </Button>
  )

  if (query.isPending) return <div className="space-y-4">{back}<p className="text-muted-foreground">Đang tải…</p></div>
  if (query.isError || !query.data) {
    return (
      <div className="space-y-4">
        {back}
        <Alert variant={query.isError ? 'destructive' : 'default'}>
          <AlertDescription>
            {query.isError ? toUserMessage(query.error) : 'Không tìm thấy khách hoặc bạn không có quyền xem khách này.'}
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  const c = query.data
  const canEdit = can.editCustomers(user.role)
  // Deal chỉ tạo được cho khách đã có người phụ trách (DB kiểm tra lại).
  const canCreateDeal =
    can.editDeals(user.role) && c.owner_id != null && (user.role !== 'sale' || c.owner_id === user.id)
  const transferMode = can.transferCustomer(user.role)
    ? 'transfer'
    : can.returnCustomer(user.role) && c.owner_id === user.id
      ? 'return'
      : null

  return (
    <div className="space-y-4">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{c.full_name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <ConsultStatusBadge status={c.consult_status} />
            {c.potential_level && <Badge variant="outline">Tiềm năng {POTENTIAL_LEVEL_LABELS[c.potential_level].toLowerCase()}</Badge>}
            <span>
              Phụ trách: {c.owner_id ? personName(c.owner) : 'Chưa giao (trong kho)'}
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          {transferMode && (
            <Button variant="outline" onClick={() => setTransferOpen(true)}>
              <UserRoundCog className="size-4" />
              {transferMode === 'return' ? 'Trả về kho' : 'Chuyển khách'}
            </Button>
          )}
          {canEdit && (
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil className="size-4" />
              Sửa
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Thông tin liên hệ</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Info label="Số điện thoại">
                  {c.phone && <a className="tabular-nums hover:underline" href={`tel:${c.phone}`}>{formatPhone(c.phone)}</a>}
                </Info>
                <Info label="Email">{c.email && <a className="hover:underline" href={`mailto:${c.email}`}>{c.email}</a>}</Info>
                <Info label="Công ty">{c.company_name}</Info>
                <Info label="Chức vụ">{c.job_title}</Info>
                <Info label="Tỉnh/thành">{c.province}</Info>
                <Info label="Dự kiến chốt">{formatDate(c.expected_close_date)}</Info>
                <div className="sm:col-span-2">
                  <Info label="Nhu cầu">{c.need_summary && <span className="whitespace-pre-wrap">{c.need_summary}</span>}</Info>
                </div>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Nguồn & đồng ý</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Info label="Nguồn">{c.source?.name}</Info>
                <Info label="Chiến dịch">{c.campaign}</Info>
                <Info label="Thu thập lúc">{formatDateTime(c.collected_at)}</Info>
                <Info label="Căn cứ xử lý">{c.legal_basis === 'consent' ? 'Khách đồng ý' : 'Thực hiện hợp đồng'}</Info>
                <Info label="Nhận quảng cáo">
                  {c.marketing_consent
                    ? `Đồng ý${c.consent_at ? ` từ ${formatDate(c.consent_at)}` : ''}`
                    : c.unsubscribed_at
                      ? `Đã hủy ngày ${formatDate(c.unsubscribed_at)}`
                      : 'Không'}
                </Info>
                <Info label="Liên hệ gần nhất">{formatDateTime(c.last_activity_at)}</Info>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">Deal</CardTitle>
              {canCreateDeal && (
                <Button size="sm" variant="outline" onClick={() => setDealOpen(true)}>
                  <Plus className="size-4" />
                  Tạo deal
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <CustomerDeals customerId={c.id} />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lịch sử chăm sóc</CardTitle>
          </CardHeader>
          <CardContent>
            <ActivityTimeline customerId={c.id} canAdd={can.addActivity(user.role)} />
          </CardContent>
        </Card>
      </div>

      {canEdit && (
        <CustomerFormDialog
          mode="edit"
          open={editOpen}
          onOpenChange={setEditOpen}
          customerId={c.id}
          initialValues={toFormValues(c)}
        />
      )}
      {canCreateDeal && (
        <DealFormDialog mode="create" customerId={c.id} open={dealOpen} onOpenChange={setDealOpen} />
      )}
      {transferMode && (
        <TransferDialog
          open={transferOpen}
          onOpenChange={setTransferOpen}
          customerId={c.id}
          customerName={c.full_name}
          currentOwnerId={c.owner_id}
          mode={transferMode}
          // Sale trả khách thì không còn quyền xem, quay về danh sách.
          onDone={transferMode === 'return' ? () => navigate('/khach-hang', { replace: true }) : undefined}
        />
      )}
    </div>
  )
}
