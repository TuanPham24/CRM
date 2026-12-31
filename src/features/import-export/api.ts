import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toRpcRow, type ParsedRow } from './import-rows'

/** Kích thước lô gửi lên (khớp giới hạn 500 dòng/lô của import_customers_batch). */
export const BATCH_SIZE = 500
export const MAX_IMPORT_ROWS = 5000

export type LeadSourceWithCode = { id: string; name: string; code: string }

/** Nguồn khách kèm mã để khớp cột "Nguồn" trong file (ví dụ "facebook" hoặc "Facebook"). */
export function useImportSources() {
  return useQuery({
    queryKey: ['lead-sources', 'with-code'],
    queryFn: async (): Promise<LeadSourceWithCode[]> => {
      const { data, error } = await supabase
        .from('lead_sources')
        .select('id, name, code')
        .eq('is_active', true)
        .order('sort_order')
      if (error) throw error
      return data
    },
    staleTime: 10 * 60_000,
  })
}

/** SĐT/email (đã chuẩn hóa) đã có khách trong hệ thống. */
export async function checkDuplicates(phones: string[], emails: string[]) {
  const { data, error } = await supabase.rpc('import_check_duplicates', { p_phones: phones, p_emails: emails })
  if (error) throw error
  return {
    phones: new Set(data.filter((d) => d.kind === 'phone').map((d) => d.value)),
    emails: new Set(data.filter((d) => d.kind === 'email').map((d) => d.value)),
  }
}

export type ImportResult = {
  inserted: number
  duplicate: number
  errors: Array<{ row_number: number; code: string }>
}

/**
 * Ghi các dòng hợp lệ theo lô. Mỗi lô là một transaction ở DB; lô lỗi giữa chừng thì các lô trước
 * vẫn đã ghi (nhật ký import_jobs cho biết đã nhận bao nhiêu dòng).
 */
export async function runImport(
  params: { fileName: string; rows: ParsedRow[]; defaultSourceId: string; ownerId: string | null },
  onProgress: (done: number) => void,
): Promise<ImportResult> {
  const { data: jobId, error: startErr } = await supabase.rpc('import_start', {
    p_file_name: params.fileName,
    p_total_rows: params.rows.length,
    p_default_source_id: params.defaultSourceId,
    p_owner_id: params.ownerId ?? undefined,
  })
  if (startErr) throw startErr

  const result: ImportResult = { inserted: 0, duplicate: 0, errors: [] }
  for (let i = 0; i < params.rows.length; i += BATCH_SIZE) {
    const batch = params.rows.slice(i, i + BATCH_SIZE).map(toRpcRow)
    const { data, error } = await supabase.rpc('import_customers_batch', { p_job_id: jobId, p_rows: batch })
    if (error) throw error
    for (const r of data) {
      if (r.status === 'inserted') result.inserted++
      else if (r.status === 'duplicate') result.duplicate++
      else result.errors.push({ row_number: r.row_number, code: r.error_code ?? 'unknown' })
    }
    onProgress(Math.min(i + BATCH_SIZE, params.rows.length))
  }

  const { error: finishErr } = await supabase.rpc('import_finish', { p_job_id: jobId })
  if (finishErr) throw finishErr
  return result
}

export type ExportFilters = {
  consult_status: string
  source_id: string
  /** '' = tất cả, 'unassigned' = kho, hoặc id người phụ trách. */
  owner: string
  created_from: string
  created_to: string
}

/**
 * Xuất CSV qua Edge Function export-customers. DB kiểm tra quyền (admin, ban giám đốc) và ghi nhật ký
 * cùng lúc đọc dữ liệu. Trả về nội dung CSV để trình duyệt tải về, không lưu vào cache.
 */
export async function exportCustomers(filters: ExportFilters): Promise<{ csv: string; rowCount: number }> {
  const body = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''))
  const { data, error, response } = await supabase.functions.invoke<string>('export-customers', { body })
  if (error) {
    const ctx = (error as { context?: unknown }).context
    const parsed = ctx instanceof Response ? ((await ctx.json().catch(() => ({}))) as { error?: string }) : {}
    // 403 từ function = không có quyền (khác mã 'forbidden' của /api/auth).
    throw { code: parsed.error === 'forbidden' ? '42501' : (parsed.error ?? 'unknown') }
  }
  return { csv: data ?? '', rowCount: Number(response?.headers.get('X-Row-Count') ?? 0) }
}

export type ExportLog = {
  id: string
  row_count: number
  filters: Record<string, string>
  created_at: string
  created_by: string
  created_by_name: string
}

/** 20 lần xuất gần nhất (chỉ admin, ban giám đốc xem được qua RLS). */
export function useExportLogs(enabled: boolean) {
  return useQuery({
    queryKey: ['export-logs'],
    enabled,
    queryFn: async (): Promise<ExportLog[]> => {
      const { data, error } = await supabase
        .from('export_logs')
        .select('id, row_count, filters, created_at, created_by')
        .order('created_at', { ascending: false })
        .range(0, 19)
      if (error) throw error
      const ids = [...new Set(data.map((l) => l.created_by))]
      const names = new Map<string, string>()
      if (ids.length > 0) {
        const res = await supabase.from('profiles').select('id, full_name, email').in('id', ids)
        if (res.error) throw res.error
        for (const p of res.data) names.set(p.id, p.full_name || p.email)
      }
      return data.map((l) => ({
        ...l,
        filters: (l.filters ?? {}) as Record<string, string>,
        created_by_name: names.get(l.created_by) ?? '—',
      }))
    },
  })
}
