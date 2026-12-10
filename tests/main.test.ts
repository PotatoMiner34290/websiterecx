import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { cloudflaredAsset, findTunnelUrl, isTunnelConnected } from '../src/main/cloudflared'
import { LiveServer, lanAddresses } from '../src/main/live-server'

describe('LiveServer', () => {
  let root: string
  let server: LiveServer
  const get = (pathname: string) => fetch(`http://127.0.0.1:${server.port}${pathname}`, { redirect: 'manual' })

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'wcx-'))
    await fs.mkdir(path.join(root, 'viewer/assets'), { recursive: true })
    await fs.writeFile(path.join(root, 'viewer/index.html'), 'viewer page')
    await fs.writeFile(path.join(root, 'viewer/assets/app.js'), 'script')
    await fs.writeFile(path.join(root, 'secret.txt'), 'secret')
    server = new LiveServer(path.join(root, 'viewer'))
    await server.start('ABCDEFGHJK')
  })
  afterEach(async () => {
    server.stop()
    await fs.rm(root, { recursive: true })
  })

  test('serves the room and its assets', async () => {
    expect(await (await get('/w/ABCDEFGHJK')).text()).toBe('viewer page')
    const script = await get('/assets/app.js')
    expect(await script.text()).toBe('script')
    expect(script.headers.get('content-type')).toContain('javascript')
  })

  test.each(['/', '/w/WRONGCODE2', '/health', '/assets/../../secret.txt', '/assets/..%2f..%2fsecret.txt'])(
    'reveals nothing at %s',
    async (pathname) => {
      const response = await get(pathname)
      expect(response.status).toBe(404)
      expect(await response.text()).not.toMatch(/ABCDEFGHJK|secret/)
    }
  )

  test('can restart with a new code', async () => {
    server.stop()
    expect(server.port).toBe(0)
    await server.start('NEWCODE234')
    expect((await get('/w/NEWCODE234')).status).toBe(200)
    expect((await get('/w/ABCDEFGHJK')).status).toBe(404)
  })
})

test('lists real network links before VPNs and virtual machines', () => {
  const net = (address: string, internal = false) => [{ address, internal, family: 'IPv4' }] as os.NetworkInterfaceInfo[]
  const found = lanAddresses({
    lo0: net('127.0.0.1', true),
    utun4: net('100.64.0.2'),
    'vEthernet (WSL)': net('172.20.0.1'),
    Ethernet: net('10.0.0.4'),
    'Wi-Fi': net('192.168.1.5'),
    en7: net('169.254.3.3')
  })
  expect(found.map(({ ip }) => ip)).toEqual(['192.168.1.5', '10.0.0.4', '100.64.0.2', '172.20.0.1'])
})

describe('cloudflared', () => {
  test.each([
    ['darwin', 'arm64', 'cloudflared-darwin-arm64.tgz'],
    ['linux', 'x64', 'cloudflared-linux-amd64'],
    ['win32', 'arm64', 'cloudflared-windows-amd64.exe']
  ])('%s %s', (platform, arch, name) => expect(cloudflaredAsset(platform, arch)?.name).toBe(name))

  test('is unavailable elsewhere', () => expect(cloudflaredAsset('freebsd', 'x64')).toBeNull())

  test('does not mistake its API host for a tunnel', () => {
    expect(findTunnelUrl('Post "https://api.trycloudflare.com/tunnel": timeout')).toBeNull()
    expect(findTunnelUrl('|  https://gel-mem-magical.trycloudflare.com  |')).toBe('https://gel-mem-magical.trycloudflare.com')
  })

  test('is only ready once connected', () => {
    expect(isTunnelConnected('Your quick Tunnel has been created!')).toBe(false)
    expect(isTunnelConnected('INF Registered tunnel connection connIndex=0')).toBe(true)
  })
})
