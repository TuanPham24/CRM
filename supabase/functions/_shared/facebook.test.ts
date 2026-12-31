import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { extractPhone, mapLeadFields, parsePageTokens, parseWebhook, RateLimiter, verifySignature } from './facebook.ts'

const SECRET = 'app-secret-gia-chi-dung-trong-test'
const sign = (body: string, secret = SECRET) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

describe('verifySignature', () => {
  const body = '{"object":"page","entry":[]}'
  it('chữ ký đúng', async () => {
    expect(await verifySignature(body, sign(body), SECRET)).toBe(true)
  })
  it.each([
    ['thiếu header', null],
    ['sai secret', sign(body, 'secret-khac')],
    ['sai định dạng', 'sha1=abc'],
    ['body bị sửa', sign(`${body} `)],
  ])('từ chối: %s', async (_, header) => {
    expect(await verifySignature(body, header, SECRET)).toBe(false)
  })
  it('không có app secret thì luôn từ chối', async () => {
    expect(await verifySignature(body, sign(body, ''), '')).toBe(false)
  })
})

describe('extractPhone', () => {
  it.each([
    ['sđt em 0912 345 678 nhé', '0912345678'],
    ['zalo: 0912.345.678', '0912345678'],
    ['+84 912 345 678', '0912345678'],
    ['84912345678', '0912345678'],
    ['gọi 0388-123-456', '0388123456'],
  ])('%s', (text, phone) => expect(extractPhone(text)).toBe(phone))

  it.each(['mã đơn 12345678901', 'giá 2.500.000đ', 'số 0212345678 bàn', 'stk 0912345678901', ''])('không nhận nhầm: %s', (text) => {
    expect(extractPhone(text)).toBeNull()
  })
})

describe('parseWebhook', () => {
  it('lấy tin nhắn của khách, bỏ echo của page, đọc Lead Ads', () => {
    const payload = {
      object: 'page',
      entry: [
        {
          id: 'PAGE1',
          messaging: [
            { sender: { id: 'PSID1' }, recipient: { id: 'PAGE1' }, timestamp: 1798700000000, message: { text: 'xin chào' } },
            { sender: { id: 'PAGE1' }, recipient: { id: 'PSID1' }, message: { text: 'chào bạn', is_echo: true } },
            { sender: { id: 'PSID2' }, recipient: { id: 'PAGE1' }, message: { attachments: [{ type: 'image' }] } },
            { sender: { id: 'PSID3' }, recipient: { id: 'PAGE1' }, read: { watermark: 1 } },
          ],
          changes: [{ field: 'leadgen', value: { leadgen_id: 'LG1', page_id: 'PAGE1', form_id: 'F1' } }, { field: 'feed', value: {} }],
        },
      ],
    }
    const { messages, leads } = parseWebhook(payload)
    expect(messages).toEqual([
      { pageId: 'PAGE1', psid: 'PSID1', text: 'xin chào', sentAt: new Date(1798700000000).toISOString() },
      expect.objectContaining({ psid: 'PSID2', text: '[Tệp đính kèm]' }),
    ])
    expect(leads).toEqual([{ pageId: 'PAGE1', leadgenId: 'LG1', formId: 'F1' }])
  })

  it('payload lạ hoặc không phải page: không có sự kiện', () => {
    expect(parseWebhook({ object: 'user', entry: [] })).toEqual({ messages: [], leads: [] })
    expect(parseWebhook('rác')).toEqual({ messages: [], leads: [] })
    expect(parseWebhook({ object: 'page', entry: [null, { messaging: 'x' }] })).toEqual({ messages: [], leads: [] })
  })
})

describe('mapLeadFields', () => {
  it('trường chuẩn của Facebook', () => {
    expect(
      mapLeadFields([
        { name: 'full_name', values: ['Khách Lead Ads'] },
        { name: 'phone_number', values: ['+84912345678'] },
        { name: 'email', values: ['lead@example.com'] },
      ]),
    ).toEqual({ fullName: 'Khách Lead Ads', phone: '+84912345678', email: 'lead@example.com' })
  })
  it('ghép họ + tên khi không có full_name', () => {
    expect(mapLeadFields([{ name: 'first_name', values: ['An'] }, { name: 'last_name', values: ['Nguyễn'] }]).fullName).toBe('Nguyễn An')
  })
})

describe('parsePageTokens', () => {
  it('đọc JSON, bỏ giá trị sai', () => {
    expect([...parsePageTokens('{"P1":"tok-gia","P2":5}')]).toEqual([['P1', 'tok-gia']])
    expect(parsePageTokens('không phải json').size).toBe(0)
    expect(parsePageTokens(undefined).size).toBe(0)
  })
})

describe('RateLimiter', () => {
  it('chặn khi vượt giới hạn trong cửa sổ, mở lại khi hết cửa sổ', () => {
    const rl = new RateLimiter(2, 1000)
    expect([rl.allow(0), rl.allow(10), rl.allow(20)]).toEqual([true, true, false])
    expect(rl.allow(1500)).toBe(true)
  })
})
