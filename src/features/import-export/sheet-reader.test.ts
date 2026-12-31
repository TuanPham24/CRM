import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { BOM, excelSerialToIsoDate, parseCsv, readXlsx } from './sheet-reader'

describe('parseCsv', () => {
  it('đọc dấu phẩy, ngoặc kép, xuống dòng trong ô, BOM', () => {
    const text = BOM + 'Họ tên,Ghi chú\r\n"Nguyễn, Văn A","nói ""chào""\nxong"\r\nB,\r\n\r\n'
    expect(parseCsv(text)).toEqual([
      ['Họ tên', 'Ghi chú'],
      ['Nguyễn, Văn A', 'nói "chào"\nxong'],
      ['B', ''],
    ])
  })

  it('tự nhận dấu chấm phẩy (Excel tiếng Việt)', () => {
    expect(parseCsv('Họ tên;SĐT\nA;0900000000')).toEqual([
      ['Họ tên', 'SĐT'],
      ['A', '0900000000'],
    ])
  })
})

describe('readXlsx', () => {
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
  function buildXlsx() {
    return zipSync({
      'xl/workbook.xml': strToU8(
        `<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="KH" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      'xl/sharedStrings.xml': strToU8(`<sst ${ns}><si><t>Họ tên</t></si><si><t>SĐT</t></si><si><t>Ngày</t></si><si><r><t>Nguyễn </t></r><r><t>Văn A</t></r></si></sst>`),
      'xl/styles.xml': strToU8(`<styleSheet ${ns}><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`),
      'xl/worksheets/sheet1.xml': strToU8(
        `<worksheet ${ns}><sheetData>` +
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
          '<row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3"><v>912345678</v></c><c r="C3" s="1"><v>46387</v></c></row>' +
          '<row r="4"><c r="A4" t="inlineStr"><is><t>B</t></is></c><c r="C4"><v>5</v></c></row>' +
          '</sheetData></worksheet>',
      ),
    })
  }

  it('đọc chuỗi dùng chung, rich text, inline, số, ngày; giữ đúng số dòng', () => {
    expect(readXlsx(buildXlsx())).toEqual([
      ['Họ tên', 'SĐT', 'Ngày'],
      [],
      ['Nguyễn Văn A', '912345678', '2026-12-31'],
      ['B', '', '5'],
    ])
  })

  it('file không phải zip thì báo lỗi dễ hiểu', () => {
    expect(() => readXlsx(strToU8('không phải excel'))).toThrow(/Không đọc được file Excel/)
  })

  it('đổi số serial ngày của Excel', () => {
    expect(excelSerialToIsoDate(46387)).toBe('2026-12-31')
  })
})
