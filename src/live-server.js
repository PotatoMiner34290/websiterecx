'use strict'

const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const VIEWER_DIR = path.join(__dirname, 'viewer')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
}

let server = null
let boundPort = 0
let currentCode = ''

function lanAddress () {
  const interfaces = os.networkInterfaces()
  let fallback = '127.0.0.1'
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        if (/^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(net.address)) return net.address
        fallback = net.address
      }
    }
  }
  return fallback
}

function serveFile (res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('Not found')
      return
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'cache-control': 'no-store'
    })
    res.end(data)
  })
}

function start (code) {
  currentCode = code
  if (server) return Promise.resolve({ port: boundPort, code, lan: `http://${lanAddress()}:${boundPort}/w/${code}` })

  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost')

      if (url.pathname === '/' || url.pathname === '/index.html') {
        res.writeHead(302, { location: `/w/${currentCode}` })
        res.end()
        return
      }

      if (url.pathname.startsWith('/w/')) {
        serveFile(res, path.join(VIEWER_DIR, 'index.html'))
        return
      }

      if (url.pathname === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, code: currentCode }))
        return
      }

      const name = path.basename(url.pathname)
      const filePath = path.join(VIEWER_DIR, name)
      if (!filePath.startsWith(VIEWER_DIR)) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }
      serveFile(res, filePath)
    })

    server.on('error', reject)
    server.listen(0, '0.0.0.0', () => {
      boundPort = server.address().port
      resolve({ port: boundPort, code, lan: `http://${lanAddress()}:${boundPort}/w/${code}` })
    })
  })
}

function stop () {
  if (!server) return
  server.close()
  server = null
  boundPort = 0
}

function link () {
  if (!server) return ''
  return `http://${lanAddress()}:${boundPort}/w/${currentCode}`
}

function port () {
  return boundPort
}

module.exports = { start, stop, link, lanAddress, port }
