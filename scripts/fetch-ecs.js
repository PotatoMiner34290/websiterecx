'use strict'

/**
 * Downloads the castLabs Electron build that ships Widevine.
 * Stock Electron cannot play DRM video; this one can.
 */

const fs = require('node:fs')
const path = require('node:path')
const https = require('node:https')

const VERSION = '45.5.0'
const TAG = 'v45.5.0+wvcus'
const ARCHIVE = `electron-v${VERSION}-win32-x64.zip`
const OUT_DIR = path.join(__dirname, '..', 'ecs')
const OUT_FILE = path.join(OUT_DIR, ARCHIVE)
const URL = `https://github.com/castlabs/electron-releases/releases/download/${encodeURIComponent(TAG)}/electron-${TAG}-win32-x64.zip`

function download (url, target, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error('Too many redirects'))

    https.get(url, { headers: { 'user-agent': 'websiterecx-build' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        return resolve(download(res.headers.location, target, redirects + 1))
      }
      if (res.statusCode !== 200) {
        res.resume()
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`))
      }

      const total = Number(res.headers['content-length'] || 0)
      let received = 0
      let lastTick = 0

      const file = fs.createWriteStream(target)
      res.on('data', (chunk) => {
        received += chunk.length
        if (total && Date.now() - lastTick > 2000) {
          lastTick = Date.now()
          process.stdout.write(`\r  ${(received / 1048576).toFixed(0)} / ${(total / 1048576).toFixed(0)} MB`)
        }
      })
      res.pipe(file)
      file.on('finish', () => file.close(() => {
        process.stdout.write('\r')
        resolve()
      }))
      file.on('error', reject)
    }).on('error', reject)
  })
}

;(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true })

  if (fs.existsSync(OUT_FILE) && fs.statSync(OUT_FILE).size > 100 * 1024 * 1024) {
    console.log(`castLabs Electron ${VERSION} already present`)
    return
  }

  console.log(`Downloading castLabs Electron ${VERSION} (Widevine enabled)…`)
  await download(URL, OUT_FILE)
  console.log(`Saved ${path.relative(process.cwd(), OUT_FILE)} (${(fs.statSync(OUT_FILE).size / 1048576).toFixed(0)} MB)`)
})().catch((err) => {
  console.error('Failed to fetch the Widevine-capable runtime:', err.message)
  process.exit(1)
})
