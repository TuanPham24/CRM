import { describe, expect, it } from 'vitest'
import { buildRows, guessMapping, isImportable, parseDate, resolveSource, templateCsv, toRpcRow } from './import-rows'
import { parseCsv } from './sheet-reader'

const sources = [
  { id: 'src-fb', name: 'Facebook', code: 'facebook' },
  { id: 'src-zl', name: 'Zalo', code: 'zalo' },
  { id: 'src-gt', name: 'Giới thiệu', code: 'gioi_thieu' },
  { id: 'src-sk', name: 'Sự kiện', code: 'su_kien' },
  { id: 'src-web', name: 'Website / Landing page', code: 'website' },
]

describe('guessMapping', () => {
  it('nhận tiêu đề có dấu / không dấu / tiếng Anh', () => {
    const m = guessMapping(['STT', 'Ho va ten', 'Số ĐT', 'E-mail', 'Nguồn khách', 'Chiến dịch', 'Ghi chú'])
    expect(m.full_name).toBe(1)
    expect(m.phone).toBe(2)
    expect(m.email).toBe(3)
    expect(m.source).toBe(4)
    expect(m.campaign).toBe(5)
    expect(m.need_summary).toBe(6)
    expect(m.company_name).toBe(-1)
  })

  it('không tự ghép "Nguồn" khi tiêu đề chỉ chứa chữ nguồn (câu hỏi khảo sát)', () => {
    const m = guessMapping(['Họ tên', 'Bạn biết workshop qua nguồn nào?', 'Kênh liên hệ ưu tiên', 'SĐT'])
    expect(m.source).toBe(-1)
    expect(m.full_name).toBe(0)
    expect(m.phone).toBe(3)
  })

  it('file mẫu tự ghép đủ mọi cột', () => {
    const header = parseCsv(templateCsv())[0] ?? []
    expect(Object.values(guessMapping(header))).toEqual(header.map((_, i) => i))
  })
})

describe('parseDate', () => {
  it.each([
    ['31/12/2026', '2026-12-31'],
    ['1/2/2027', '2027-02-01'],
    ['2026-12-31', '2026-12-31'],
    ['2026-12-31 08:30', '2026-12-31'],
  ])('%s -> %s', (raw, iso) => expect(parseDate(raw)).toBe(iso))

  it.each(['31/02/2026', 'hôm qua', '12/31/2026'])('từ chối %s', (raw) => expect(parseDate(raw)).toBeNull())
})

describe('buildRows', () => {
  const header = ['Họ tên', 'SĐT', 'Email', 'Nguồn', 'Ngày thu thập', 'Đồng ý nhận quảng cáo']
  const mapping = guessMapping(header)

  it('báo lỗi theo dòng, đánh dấu trùng trong file và trùng khách đã có', () => {
    const rows = [
      header,
      ['Khách A', '0912 345 678', '', 'facebook', '31/12/2026', 'Có'],
      ['Khách B', '', 'B@Example.com', 'Zalo', '', ''],
      ['Trùng A', '+84912345678', '', '', '', ''],
      ['', '0900000001', '', '', '', ''],
      ['Không liên hệ', '', '', '', '', ''],
      ['Sai', '123', 'sai-email', 'TikTok lạ', '32/1/2026', ''],
      ['', '', '', '', '', ''],
      ['Đã có', '0988000001', '', '', '', ''],
    ]
    const parsed = buildRows(rows, mapping, sources, { phones: new Set(['0988000001']), emails: new Set() })

    expect(parsed.map((r) => r.row_number)).toEqual([2, 3, 4, 5, 6, 7, 9])
    expect(parsed[0]).toMatchObject({ source_id: 'src-fb', collected_at: '2026-12-31', marketing_consent: true, errors: [], duplicate: null })
    expect(parsed[1]).toMatchObject({ source_id: 'src-zl', email_normalized: 'b@example.com', errors: [] })
    expect(parsed[2]?.duplicate).toBe('file')
    expect(parsed[3]?.errors).toEqual(['missing_name'])
    expect(parsed[4]?.errors).toEqual(['missing_contact'])
    expect(parsed[5]?.errors).toEqual(['invalid_phone', 'invalid_email', 'invalid_date'])
    expect(parsed[5]?.source_unrecognized).toBe('TikTok lạ')
    expect(parsed[6]?.duplicate).toBe('existing')
    expect(parsed.filter(isImportable).map((r) => r.row_number)).toEqual([2, 3])
  })

  it('nguồn lạ không làm dòng lỗi: dùng nguồn mặc định (source_id rỗng) và đánh dấu để báo', () => {
    const [row] = buildRows([header, ['A', '0912345678', '', 'KOC / KOL / TikToker', '', '']], mapping, sources)
    expect(row).toMatchObject({ errors: [], source_id: '', source_unrecognized: 'KOC / KOL / TikToker' })
    expect(isImportable(row!)).toBe(true)
  })

  it('dữ liệu gửi lên không có trường nội bộ', () => {
    const [row] = buildRows([header, ['A', '0912345678', '', '', '', '']], mapping, sources)
    expect(Object.keys(toRpcRow(row!))).not.toContain('errors')
    expect(Object.keys(toRpcRow(row!))).not.toContain('phone_normalized')
  })
})

describe('resolveSource', () => {
  it.each([
    ['Facebook', 'src-fb'],
    ['fb', 'src-fb'],
    ['Fanpage NetViet', 'src-fb'],
    ['ZALO', 'src-zl'],
    ['Bạn bè giới thiệu', 'src-gt'],
    ['Người quen', 'src-gt'],
    ['Workshop tháng 12', 'src-sk'],
    ['Landing page', 'src-web'],
    ['website / landing page', 'src-web'],
  ])('%s -> %s', (raw, id) => expect(resolveSource(raw, sources)).toBe(id))

  it.each(['', 'KOC / KOL / TikToker', 'Không rõ', 'tt'])('không nhận ra %j (hoặc nguồn không có trong danh sách)', (raw) =>
    expect(resolveSource(raw, sources)).toBe(''),
  )
})
