import { useCurrentUser } from '@/features/auth/auth-context'
import { can } from '@/features/auth/permissions'
import { ExportSection } from './ExportSection'
import { ImportSection } from './ImportSection'

/** Nhập / xuất dữ liệu khách. Quyền thật do hàm trong DB / Edge Function kiểm tra. */
export function DataPage() {
  const user = useCurrentUser()
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Nhập / xuất dữ liệu</h1>
      {can.importCustomers(user.role) && (
        <section className="space-y-3" aria-labelledby="import-heading">
          <h2 id="import-heading" className="text-lg font-medium">
            Import khách từ Excel / CSV
          </h2>
          <ImportSection />
        </section>
      )}
      {can.exportCustomers(user.role) && (
        <section className="space-y-3" aria-labelledby="export-heading">
          <h2 id="export-heading" className="text-lg font-medium">
            Xuất danh sách khách
          </h2>
          <ExportSection />
        </section>
      )}
    </div>
  )
}
