import { strFromU8, unzipSync } from 'fflate'

/**
 * Đọc file bảng tính trong trình duyệt (không gửi file lên máy chủ).
 * - .xlsx: giải nén (fflate) rồi đọc XML của sheet đầu tiên.
 * - .csv: tự nhận dấu phân cách `,` hoặc `;`, hỗ trợ ô có ngoặc kép và BOM UTF-8.
 * Trả về mảng dòng, mỗi dòng là mảng chuỗi (ô trống = '').
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024

export class SheetReadError extends Error {}

/** Ký tự BOM UTF-8 (viết bằng mã số để không lẫn ký tự ẩn vào mã nguồn). */
export const BOM = String.fromCharCode(0xfeff)

export async function readSheetFile(file: File): Promise<string[][]> {
  if (file.size > MAX_FILE_BYTES) throw new SheetReadError('File quá lớn (tối đa 10 MB)')
  const name = file.name.toLowerCase()
  const buffer = new Uint8Array(await file.arrayBuffer())
  if (name.endsWith('.xlsx')) return readXlsx(buffer)
  if (name.endsWith('.csv')) return parseCsv(new TextDecoder('utf-8').decode(buffer))
  throw new SheetReadError('Chỉ hỗ trợ file .xlsx hoặc .csv (file .xls cũ: mở bằng Excel và lưu lại dạng .xlsx)')
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export function parseCsv(text: string): string[][] {
  const src = text.startsWith(BOM) ? text.slice(1) : text
  const firstLine = src.slice(0, src.search(/\r?\n|$/))
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','

  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return dropEmptyRows(rows)
}

// ---------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------

/** Số ngày serial của Excel (gốc 1899-12-30) sang ISO yyyy-MM-dd. */
export function excelSerialToIsoDate(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400 * 1000)
  return new Date(ms).toISOString().slice(0, 10)
}

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) throw new SheetReadError('File Excel bị lỗi, không đọc được')
  return doc
}

/** Lấy phần tử con theo localName (bỏ qua namespace). */
function children(el: Element | Document, name: string): Element[] {
  return Array.from(el.getElementsByTagNameNS('*', name))
}

function textOf(el: Element): string {
  // Chuỗi có định dạng (rich text) chia thành nhiều <t>.
  return children(el, 't')
    .map((t) => t.textContent ?? '')
    .join('')
}

/** "AB12" -> chỉ số cột 0-based (27). */
function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A'
  let n = 0
  for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64)
  return n - 1
}

// numFmtId dựng sẵn của Excel là ngày/giờ.
const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47])

function dateStyleIndexes(stylesXml: string | undefined): Set<number> {
  const result = new Set<number>()
  if (!stylesXml) return result
  const doc = parseXml(stylesXml)
  const customDate = new Set<number>()
  for (const f of children(doc, 'numFmt')) {
    const code = (f.getAttribute('formatCode') ?? '').toLowerCase().replace(/"[^"]*"|\[[^\]]*]/g, '')
    if (/[dmy]/.test(code) && !/^[#0.,%]+$/.test(code)) customDate.add(Number(f.getAttribute('numFmtId')))
  }
  const cellXfs = children(doc, 'cellXfs')[0]
  if (!cellXfs) return result
  children(cellXfs, 'xf').forEach((xf, i) => {
    const id = Number(xf.getAttribute('numFmtId') ?? 0)
    if (BUILTIN_DATE_FORMATS.has(id) || customDate.has(id)) result.add(i)
  })
  return result
}

function firstSheetPath(files: Record<string, Uint8Array>): string {
  const workbook = files['xl/workbook.xml']
  const rels = files['xl/_rels/workbook.xml.rels']
  if (workbook && rels) {
    const sheet = children(parseXml(strFromU8(workbook)), 'sheet')[0]
    const rid = sheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    const rel = children(parseXml(strFromU8(rels)), 'Relationship').find((r) => r.getAttribute('Id') === rid)
    const target = rel?.getAttribute('Target')
    if (target) return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
  }
  return 'xl/worksheets/sheet1.xml'
}

export function readXlsx(data: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(data, { filter: (f) => f.name.startsWith('xl/') && f.name.endsWith('.xml') || f.name.endsWith('.rels') })
  } catch {
    throw new SheetReadError('Không đọc được file Excel (file hỏng hoặc có mật khẩu)')
  }
  const sheetFile = files[firstSheetPath(files)]
  if (!sheetFile) throw new SheetReadError('File Excel không có sheet nào')

  const shared = files['xl/sharedStrings.xml']
  const sharedStrings = shared ? children(parseXml(strFromU8(shared)), 'si').map(textOf) : []
  const dateStyles = dateStyleIndexes(files['xl/styles.xml'] ? strFromU8(files['xl/styles.xml']) : undefined)

  const rows: string[][] = []
  for (const rowEl of children(parseXml(strFromU8(sheetFile)), 'row')) {
    const rowIndex = Number(rowEl.getAttribute('r') ?? rows.length + 1) - 1
    const row: string[] = []
    for (const c of children(rowEl, 'c')) {
      const col = columnIndex(c.getAttribute('r') ?? '')
      const type = c.getAttribute('t')
      const v = children(c, 'v')[0]?.textContent ?? ''
      let value: string
      if (type === 's') value = sharedStrings[Number(v)] ?? ''
      else if (type === 'inlineStr') value = textOf(c)
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE'
      else if (!type || type === 'n') {
        const style = Number(c.getAttribute('s') ?? -1)
        value = v !== '' && dateStyles.has(style) ? excelSerialToIsoDate(Number(v)) : v
      } else value = v
      row[col] = value
    }
    rows[rowIndex] = Array.from(row, (x) => x ?? '')
  }
  return dropEmptyRows(Array.from(rows, (r) => r ?? []))
}

function dropEmptyRows(rows: string[][]): string[][] {
  // Bỏ dòng trống ở cuối; giữ dòng trống ở giữa để số dòng khớp với file.
  let end = rows.length
  while (end > 0 && (rows[end - 1] ?? []).every((c) => c.trim() === '')) end--
  return rows.slice(0, end)
}
