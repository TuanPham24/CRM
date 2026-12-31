import { MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ConfirmReasonDialog } from '@/features/admin/ConfirmReasonDialog'
import { useCurrentUser } from '@/features/auth/auth-context'
import { can } from '@/features/auth/permissions'
import { toUserMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { PAGE_SIZE, useIgnoreSocialContact, useSocialContacts, type SocialContact, type SocialStatus } from './api'
import { ConvertSocialDialog } from './ConvertSocialDialog'

const TABS: Array<{ value: SocialStatus; label: string }> = [
  { value: 'new', label: 'Chưa xử lý' },
  { value: 'converted', label: 'Đã có khách' },
  { value: 'ignored', label: 'Đã bỏ qua' },
]

/**
 * Người nhắn tin vào fanpage công ty. Tin nhắn có SĐT được hệ thống tự tạo khách trong kho;
 * lead chưa có SĐT nằm ở đây để leader hỏi thêm qua Messenger rồi tạo khách, hoặc bỏ qua.
 */
export function SocialLeadsPage() {
  const user = useCurrentUser()
  const canHandle = can.handleSocialLeads(user.role)
  const [status, setStatus] = useState<SocialStatus>('new')
  const [page, setPage] = useState(0)
  const [converting, setConverting] = useState<SocialContact | null>(null)
  const [ignoring, setIgnoring] = useState<SocialContact | null>(null)
  const list = useSocialContacts(status, page)
  const ignore = useIgnoreSocialContact()
  const total = list.data?.total ?? 0
  const rows = list.data?.rows ?? []

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Lead Facebook</h1>
        <p className="text-sm text-muted-foreground">
          Người nhắn tin vào fanpage công ty. Tin nhắn có SĐT được tự tạo khách trong kho. Lead chưa có SĐT: trả lời khách
          trên Meta Business Suite, hỏi được SĐT thì bấm “Tạo khách”.
        </p>
      </div>

      <div role="tablist" aria-label="Trạng thái lead" className="flex gap-1 border-b">
        {TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            type="button"
            aria-selected={status === t.value}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm',
              status === t.value ? 'border-primary font-medium' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              setStatus(t.value)
              setPage(0)
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {list.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(list.error)}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Người nhắn</TableHead>
              <TableHead>Tin nhắn đầu tiên</TableHead>
              <TableHead className="text-right">Số tin</TableHead>
              <TableHead>Tin gần nhất</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <MessageCircle className="size-4 text-muted-foreground" aria-hidden />
                    {c.display_name ?? 'Chưa lấy được tên'}
                  </span>
                </TableCell>
                <TableCell className="max-w-md text-sm text-muted-foreground">
                  <span className="line-clamp-2">{c.first_message_excerpt ?? '—'}</span>
                  {c.status === 'ignored' && c.handled_note && (
                    <span className="mt-1 block text-xs">Lý do bỏ qua: {c.handled_note}</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{c.message_count}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">{formatDateTime(c.last_message_at)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    {c.status === 'converted' && c.customer_id && (
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/khach-hang/${c.customer_id}`}>Xem khách</Link>
                      </Button>
                    )}
                    {c.status === 'new' && canHandle && (
                      <>
                        <Button size="sm" onClick={() => setConverting(c)}>
                          Tạo khách
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setIgnoring(c)}>
                          Bỏ qua
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {list.isPending && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Đang tải…
                </TableCell>
              </TableRow>
            )}
            {!list.isPending && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Không có lead nào.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-muted-foreground">
            {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} / {total}
          </span>
          <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            Trước
          </Button>
          <Button size="sm" variant="outline" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>
            Sau
          </Button>
        </div>
      )}

      {converting && <ConvertSocialDialog contact={converting} onClose={() => setConverting(null)} />}
      {ignoring && (
        <ConfirmReasonDialog
          open
          onOpenChange={(o) => !o && setIgnoring(null)}
          title="Bỏ qua lead"
          description={`${ignoring.display_name ?? 'Người này'} sẽ chuyển sang “Đã bỏ qua”. Tin nhắn sau của họ cũng không tự tạo khách.`}
          confirmLabel="Bỏ qua"
          successMessage="Đã bỏ qua lead"
          onConfirm={(note) => ignore.mutateAsync({ id: ignoring.id, note })}
        />
      )}
    </div>
  )
}
