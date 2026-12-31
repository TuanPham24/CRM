import { describe, expect, it } from 'vitest'
import { csvCell, customersToCsv, formatVnDateTime, type ExportRow } from './csv.ts'

describe('csvCell', () => {
  it('ngoặc kép khi có dấu phẩy, ngoặc kép, xuống dòng', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('nói "chào"')).toBe('"nói ""chào"""')
    expect(csvCell('a\nb')).toBe('"a\nb"')
    expect(csvCell(null)).toBe('')
  })

  it.each(['=HYPERLINK("http://x")', '+1+2', '-2+3', '@SUM(A1)', '\t=1'])('chặn công thức Excel: %s', (v) => {
    expect(csvCell(v).replace(/^"/, '').startsWith("'")).toBe(true)
  })

  it('SĐT dạng +84 cũng được thêm dấu nháy (Excel không đổi thành số)', () => {
    expect(csvCell('+84912345678')).toBe("'+84912345678")
  })
})

describe('formatVnDateTime', () => {
  it('đổi sang giờ Việt Nam', () => {
    expect(formatVnDateTime('2026-12-31T17:30:00Z')).toBe('01/01/2027 00:30')
    expect(formatVnDateTime(null)).toBe('')
  })
})

describe('customersToCsv', () => {
  it('có BOM, tiêu đề tiếng Việt, nhãn trạng thái, khách chưa giao ghi "Kho"', () => {
    const row: ExportRow = {
      full_name: 'Khách Giả', phone: '0900000000', email: null, company_name: null, job_title: null, province: null,
      need_summary: null, source_name: 'Facebook', campaign: null, consult_status: 'dang_tu_van', potential_level: 'cao',
      owner_name: null, collected_at: '2026-12-31T01:00:00Z', marketing_consent: true, unsubscribed_at: null,
      created_at: '2026-12-31T01:00:00Z',
    }
    const csv = customersToCsv([row])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const lines = csv.slice(1).trim().split('\r\n')
    expect(lines[0]?.startsWith('Họ tên,SĐT,Email')).toBe(true)
    expect(lines[1]).toBe('Khách Giả,0900000000,,,,,,Facebook,,Đang tư vấn,Cao,Kho (chưa giao),31/12/2026 08:00,Có,,31/12/2026 08:00')
  })
})
