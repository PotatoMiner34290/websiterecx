import { app } from 'electron'
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { CLOUDFLARED_VERSION, cloudflaredAsset, findTunnelUrl, isTunnelConnected } from './cloudflared'

const START_TIMEOUT_MS = 60_000
const DNS_TIMEOUT_MS = 20_000

/**
 * A new hostname takes a few seconds to exist. Asking over HTTPS avoids the system resolver,
 * which would remember the "no such host" answer and keep the link broken for this computer.
 */
async function waitForHostname(hostname: string): Promise<void> {
  const deadline = Date.now() + DNS_TIMEOUT_MS
  const query = `https://cloudflare-dns.com/dns-query?type=A&name=${hostname}`
  while (Date.now() < deadline) {
    const found = await fetch(query, {
      headers: { accept: 'application/dns-json' },
      signal: AbortSignal.timeout(5000)
    })
      .then(async (response) => ((await response.json()) as { Answer?: unknown[] }).Answer?.length)
      .catch(() => 0)
    if (found) return
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

async function ensureCloudflared(): Promise<string> {
  const asset = cloudflaredAsset(process.platform, process.arch)
  if (!asset) throw new Error('Internet links are not available on this kind of computer.')

  const dir = path.join(app.getPath('userData'), 'bin', CLOUDFLARED_VERSION)
  const binary = path.join(dir, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared')
  if (await fs.stat(binary).catch(() => null)) return binary

  const base = 'https://github.com/cloudflare/cloudflared/releases/download'
  const response = await fetch(`${base}/${CLOUDFLARED_VERSION}/${asset.name}`)
  if (!response.ok) throw new Error(`Could not download the tunnel helper (HTTP ${response.status}).`)
  const data = Buffer.from(await response.arrayBuffer())
  if (createHash('sha256').update(data).digest('hex') !== asset.sha256) {
    throw new Error('The tunnel helper download was damaged. Try again.')
  }

  // Unpack next to the target and rename last, so a crash never leaves a half-written binary.
  await fs.rm(dir, { recursive: true, force: true })
  const staging = `${dir}.partial`
  await fs.rm(staging, { recursive: true, force: true })
  await fs.mkdir(staging, { recursive: true })
  const staged = path.join(staging, path.basename(binary))
  if (asset.name.endsWith('.tgz')) {
    const archive = path.join(staging, asset.name)
    await fs.writeFile(archive, data)
    await promisify(execFile)('tar', ['-xzf', archive, '-C', staging])
    await fs.rm(archive)
  } else {
    await fs.writeFile(staged, data)
  }
  await fs.chmod(staged, 0o755)
  await fs.rename(staging, dir)
  return binary
}

export class Tunnel {
  private proc: ChildProcess | null = null
  private starting: Promise<string> | null = null
  private generation = 0

  start(port: number): Promise<string> {
    this.starting ??= this.launch(port).catch((error) => {
      this.stop()
      throw error
    })
    return this.starting
  }

  stop(): void {
    this.generation += 1
    this.starting = null
    this.proc?.kill()
    this.proc = null
  }

  private async launch(port: number): Promise<string> {
    const generation = this.generation
    const binary = await ensureCloudflared()
    if (generation !== this.generation) throw new Error('The room was closed.')

    // QUIC is blocked on plenty of networks (schools, hotspots). HTTP/2 works everywhere.
    const proc = spawn(
      binary,
      ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate', '--protocol', 'http2'],
      { windowsHide: true }
    )
    this.proc = proc

    const url = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Your network seems to be blocking the tunnel. Try another one, such as a hotspot.')),
        START_TIMEOUT_MS
      )
      let log = ''
      const scan = (chunk: Buffer) => {
        log += chunk.toString()
        const found = findTunnelUrl(log)
        // The address is announced well before anything can reach it.
        if (!found || !isTunnelConnected(log)) return
        proc.stdout.off('data', scan).resume()
        proc.stderr.off('data', scan).resume()
        clearTimeout(timer)
        resolve(found)
      }
      proc.stdout.on('data', scan)
      proc.stderr.on('data', scan)
      proc.once('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      proc.once('close', () => {
        clearTimeout(timer)
        if (this.proc === proc) {
          this.proc = null
          this.starting = null
        }
        reject(new Error('The tunnel stopped. Try again.'))
      })
    })
    await waitForHostname(new URL(url).hostname)
    return url
  }
}
