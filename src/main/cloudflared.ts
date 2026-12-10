/** Pinned so the app only ever runs the exact binaries listed here. */
export const CLOUDFLARED_VERSION = '2026.12.0'

export interface CloudflaredAsset {
  name: string
  sha256: string
}

const ASSETS: Record<string, CloudflaredAsset> = {
  'darwin-arm64': {
    name: 'cloudflared-darwin-arm64.tgz',
    sha256: '898c3fbb9660b56c1badc03e9cb978e9c503c206dc9ce611126da681de726d60'
  },
  'darwin-x64': {
    name: 'cloudflared-darwin-amd64.tgz',
    sha256: '09d1bf18ac1659e14d008e4111be2e312b0227173ace39f96219c8e1fa3bf5a7'
  },
  'linux-arm64': {
    name: 'cloudflared-linux-arm64',
    sha256: '113022beb797eb4bb1fa4a32f451aac7ea013dbfad1a55ee22b59c424bf2d373'
  },
  'linux-x64': {
    name: 'cloudflared-linux-amd64',
    sha256: '55a73f40dfac9bee4a3bde83d8e8ff9364ba35816c4921adca949dc4fb9ba3ef'
  },
  'win32-x64': {
    name: 'cloudflared-windows-amd64.exe',
    sha256: 'd0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba'
  }
}

export function cloudflaredAsset(platform: string, arch: string): CloudflaredAsset | null {
  // Windows on ARM runs the x64 build under emulation.
  const key = platform === 'win32' ? 'win32-x64' : `${platform}-${arch}`
  return ASSETS[key] ?? null
}

export function isTunnelConnected(log: string): boolean {
  return log.includes('Registered tunnel connection')
}

/** cloudflared logs its own API host when it fails, which is not a tunnel address. */
export function findTunnelUrl(log: string): string | null {
  return log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i)?.[0] ?? null
}
