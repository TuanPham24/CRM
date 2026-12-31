import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table'
import { personName } from '@/lib/format'
import { ChevronLeft, ChevronRight, Plus, Search, UserRoundCog } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { can } from '@/features/auth/permissions'
import { useCurrentUser } from '@/features/auth/auth-context'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { toUserMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import {
  CONSULT_STATUS_LABELS,
  options,
  POTENTIAL_LEVEL_LABELS,
  type ConsultStatus,
  type PotentialLevel,
} from '@/lib/labels'
import { formatPhone } from '@/lib/phone'
import {
  BULK_TRANSFER_MAX,
  PAGE_SIZE,
  SEARCH_LIMIT,
  useAssignableUsers,
  useCustomers,
  type CustomerFilters,
  type CustomerListItem,
} from './api'
import { BulkTransferDialog } from './BulkTransferDialog'
import { CustomerFormDialog } from './CustomerFormDialog'
import { CustomerNameCell, ConsultStatusBadge } from './customer-cells'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, CustomerListItem>()
const columns = helper.columns([
  helper.accessor('full_name', {
    header: 'Khách hàng',
    cell: (info) => <CustomerNameCell customer={info.row.original} />,
  }),
  helper.accessor('phone', {
    header: 'Số điện thoại',
    cell: (info) => <span className="whitespace-nowrap tabular-nums">{formatPhone(info.getValue())}</span>,
  }),
  helper.accessor('consult_status', {
    header: 'Trạng thái',
    cell: (info) => <ConsultStatusBadge status={info.getValue()} />,
  }),
  helper.accessor('potential_level', {
    header: 'Tiềm năng',
    cell: (info) => {
      const v = info.getValue()
      return v ? <Badge variant="outline">{POTENTIAL_LEVEL_LABELS[v]}</Badge> : null
    },
  }),
  helper.accessor((row) => personName(row.owner, ''), {
    id: 'owner',
    header: 'Người phụ trách',
    cell: (info) =>
      info.row.original.owner_id ? (
        <span className="whitespace-nowrap">{info.getValue() || '—'}</span>
      ) : (
        <span className="text-muted-foreground">Chưa giao</span>
      ),
  }),
  helper.accessor('updated_at', {
    header: 'Cập nhật',
    cell: (info) => <span className="whitespace-nowrap tabular-nums">{formatDate(info.getValue())}</span>,
  }),
])

const EMPTY: CustomerListItem[] = []

function readFilters(params: URLSearchParams): CustomerFilters {
  const status = params.get('trang-thai') ?? ''
  const potential = params.get('tiem-nang') ?? ''
  return {
    search: params.get('q') ?? '',
    status: status in CONSULT_STATUS_LABELS ? (status as ConsultStatus) : '',
    potential: potential in POTENTIAL_LEVEL_LABELS ? (potential as PotentialLevel) : '',
    owner: params.get('phu-trach') ?? '',
    page: Math.max(0, Number(params.get('trang') ?? '1') - 1 || 0),
  }
}

export function CustomersPage() {
  const user = useCurrentUser()
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const [searchInput, setSearchInput] = useState(filters.search)
  const debouncedSearch = useDebouncedValue(searchInput)
  const [createOpen, setCreateOpen] = useState(false)
  // Giao hàng loạt: chỉ leader/admin. Chọn giữ nguyên khi đổi trang, tối đa BULK_TRANSFER_MAX.
  const canBulk = user.role === 'admin' || user.role === 'sale_leader'
  const assignable = useAssignableUsers(canBulk)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [bulkOpen, setBulkOpen] = useState(false)
  const toggle = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on && next.size >= BULK_TRANSFER_MAX) break
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })

  // Bộ lọc nằm trên URL để quay lại từ trang chi tiết vẫn giữ nguyên.
  const update = (patch: Record<string, string>) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        if (!('trang' in patch)) next.delete('trang')
        return next
      },
      { replace: true },
    )
  }

  useEffect(() => {
    if (debouncedSearch.trim() !== filters.search) update({ q: debouncedSearch.trim() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch])

  const query = useCustomers(filters)
  const data = query.data?.rows ?? EMPTY
  const table = useTable({ features, columns, data })
  const total = query.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const page = Math.min(filters.page, pageCount - 1)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Khách hàng</h1>
          <p className="text-sm text-muted-foreground">
            {query.isPending ? 'Đang tải…' : `${total.toLocaleString('vi-VN')} khách`}
            {user.role === 'sale' && ' do bạn phụ trách'}
          </p>
        </div>
        {can.editCustomers(user.role) && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            Thêm khách
          </Button>
        )}
      </div>

      <div className={`grid gap-2 ${canBulk ? 'sm:grid-cols-[1fr_200px_180px_200px]' : 'sm:grid-cols-[1fr_200px_180px]'}`}>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Tìm khách"
            placeholder="Tìm theo tên (không cần dấu), SĐT hoặc email"
            className="pl-8"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <NativeSelect
          aria-label="Lọc theo trạng thái"
          value={filters.status}
          onChange={(e) => update({ 'trang-thai': e.target.value })}
        >
          <option value="">Tất cả trạng thái</option>
          {options(CONSULT_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Lọc theo tiềm năng"
          value={filters.potential}
          onChange={(e) => update({ 'tiem-nang': e.target.value })}
        >
          <option value="">Mọi mức tiềm năng</option>
          {options(POTENTIAL_LEVEL_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        {canBulk && (
          <NativeSelect
            aria-label="Lọc theo người phụ trách"
            value={filters.owner}
            onChange={(e) => update({ 'phu-trach': e.target.value })}
          >
            <option value="">Mọi người phụ trách</option>
            <option value="kho">Chưa giao (kho)</option>
            {assignable.data?.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name || u.email}
              </option>
            ))}
          </NativeSelect>
        )}
      </div>

      {canBulk && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <span>
            Đã chọn <strong>{selected.size}</strong> khách
            {selected.size >= BULK_TRANSFER_MAX && ` (tối đa ${BULK_TRANSFER_MAX} mỗi lần)`}
          </span>
          <Button size="sm" onClick={() => setBulkOpen(true)}>
            <UserRoundCog className="size-4" />
            Giao khách đã chọn
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Bỏ chọn
          </Button>
        </div>
      )}

      {query.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(query.error)}</AlertDescription>
        </Alert>
      )}
      {query.data?.truncated && (
        <Alert>
          <AlertDescription>
            Chỉ hiển thị {SEARCH_LIMIT} kết quả khớp nhất. Hãy nhập cụ thể hơn để thu hẹp kết quả.
          </AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {canBulk && (
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả khách trên trang này"
                      className="size-4 align-middle"
                      checked={data.length > 0 && data.every((c) => selected.has(c.id))}
                      onChange={(e) => toggle(data.map((c) => c.id), e.target.checked)}
                    />
                  </TableHead>
                )}
                {group.headers.map((header) => (
                  <TableHead key={header.id} className="whitespace-nowrap">
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className={query.isFetching && !query.isPending ? 'opacity-60' : undefined}>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} data-state={selected.has(row.original.id) ? 'selected' : undefined}>
                {canBulk && (
                  <TableCell className="w-10">
                    <input
                      type="checkbox"
                      aria-label={`Chọn ${row.original.full_name}`}
                      className="size-4 align-middle"
                      checked={selected.has(row.original.id)}
                      onChange={(e) => toggle([row.original.id], e.target.checked)}
                    />
                  </TableCell>
                )}
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {!query.isPending && data.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length + (canBulk ? 1 : 0)} className="h-24 text-center text-muted-foreground">
                  {filters.search || filters.status || filters.potential || filters.owner
                    ? 'Không có khách nào khớp bộ lọc.'
                    : 'Chưa có khách nào.'}
                </TableCell>
              </TableRow>
            )}
            {query.isPending && (
              <TableRow>
                <TableCell colSpan={columns.length + (canBulk ? 1 : 0)} className="h-24 text-center text-muted-foreground">
                  Đang tải…
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-sm text-muted-foreground">
            Trang {page + 1}/{pageCount}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Trang trước"
            disabled={page === 0}
            onClick={() => update({ trang: String(page) })}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Trang sau"
            disabled={page + 1 >= pageCount}
            onClick={() => update({ trang: String(page + 2) })}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}

      <CustomerFormDialog mode="create" open={createOpen} onOpenChange={setCreateOpen} />
      {bulkOpen && (
        <BulkTransferDialog ids={[...selected]} onOpenChange={setBulkOpen} onDone={() => setSelected(new Set())} />
      )}
    </div>
  )
}
