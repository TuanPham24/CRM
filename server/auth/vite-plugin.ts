import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { configFromEnv, handleAuthRequest } from './handler.js'

const MAX_BODY = 16 * 1024

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new Error('body too large')
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

/**
 * Chạy API /api/auth/* ngay trong dev server của Vite (local),
 * dùng chung handler với Vercel Function ở production.
 */
export function authDevPlugin(env: Record<string, string | undefined>): Plugin {
  return {
    name: 'crm-auth-dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/auth', (req: IncomingMessage, res: ServerResponse, next) => {
        void (async () => {
          try {
            const action = (req.url ?? '').split('?')[0]!.replace(/^\//, '')
            const host = req.headers.host ?? '127.0.0.1'
            const headers = new Headers()
            for (const [k, v] of Object.entries(req.headers)) {
              if (typeof v === 'string') headers.set(k, v)
              else if (Array.isArray(v)) headers.set(k, v.join(', '))
            }
            const method = req.method ?? 'GET'
            const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req)
            const request = new Request(`http://${host}/api/auth/${action}`, { method, headers, body })
            const response = await handleAuthRequest(request, action, configFromEnv(env))
            res.statusCode = response.status
            response.headers.forEach((value, key) => {
              if (key !== 'set-cookie') res.setHeader(key, value)
            })
            const cookies = response.headers.getSetCookie()
            if (cookies.length) res.setHeader('Set-Cookie', cookies)
            res.end(Buffer.from(await response.arrayBuffer()))
          } catch (e) {
            next(e)
          }
        })()
      })
    },
  }
}
