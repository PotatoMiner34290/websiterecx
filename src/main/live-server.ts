import fs from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import type { Address } from '../shared/types'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
}

type Interfaces = ReturnType<typeof os.networkInterfaces>

/** IPv4 addresses a friend could reach, most likely first (real links before VPNs and VMs). */
export function lanAddresses(interfaces: Interfaces = os.networkInterfaces()): Omit<Address, 'url'>[] {
  const found: Omit<Address, 'url'>[] = []
  for (const [iface, nets] of Object.entries(interfaces)) {
    for (const net of nets ?? []) {
      if (net.family !== 'IPv4' || net.internal || net.address.startsWith('169.254.')) continue
      found.push({ ip: net.address, iface })
    }
  }
  const score = ({ ip, iface }: Omit<Address, 'url'>) => {
    if (/^(utun|tun|tap|wg|tailscale|docker|br-|veth|vmnet|bridge|vEthernet)/i.test(iface)) return 4
    if (/^(wi-?fi|wl|en0$)/i.test(iface)) return 0
    if (/^(ethernet|en|eth)/i.test(iface)) return 1
    if (/^(192\.168\.|10\.)/.test(ip)) return 2
    return 3
  }
  return found.sort((a, b) => score(a) - score(b))
}

/** Serves the viewer page that friends open. */
export class LiveServer {
  private server: http.Server | null = null
  private code = ''

  constructor(private readonly viewerDir: string) {}

  get port(): number {
    return (this.server?.address() as AddressInfo | null)?.port ?? 0
  }

  async start(code: string): Promise<{ addresses: Address[]; local: string }> {
    this.code = code
    if (!this.server) {
      const server = http.createServer((req, res) => void this.handle(req, res))
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '0.0.0.0', resolve)
      })
      this.server = server
    }
    const url = (ip: string) => `http://${ip}:${this.port}/w/${code}`
    return {
      addresses: lanAddresses().map((entry) => ({ ...entry, url: url(entry.ip) })),
      local: url('127.0.0.1')
    }
  }

  stop(): void {
    this.server?.close()
    this.server?.closeAllConnections()
    this.server = null
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    try {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost')
      // Only the current room has a page. The code is never revealed to someone who lacks it.
      const isRoom = pathname === `/w/${this.code}`
      const file = isRoom ? 'index.html' : pathname.startsWith('/assets/') ? pathname.slice(1) : null
      const target = file && path.resolve(this.viewerDir, file)
      if (!target || !target.startsWith(this.viewerDir + path.sep)) throw new Error('not found')

      const data = await fs.readFile(target)
      res.writeHead(200, {
        'content-type': MIME[path.extname(target)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer'
      })
      res.end(data)
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('This room is not open. Ask the host for a new link.')
    }
  }
}
