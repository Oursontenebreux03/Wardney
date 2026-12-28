// Sert « dist » comme le fait GitHub Pages : dans un sous-dossier /Wardney/, sans redirection des pages inconnues.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'

const BASE = '/Wardney/'
const PORT = Number(process.env.PORT ?? 4173)
const root = normalize(join(import.meta.dirname, '..', 'dist'))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/' || path === BASE.slice(0, -1)) return res.writeHead(301, { location: BASE }).end()
  const file = normalize(join(root, path.slice(BASE.length) || 'index.html'))
  try {
    if (!path.startsWith(BASE) || !(file + sep).startsWith(root + sep) || !(await stat(file)).isFile()) throw 0
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(await readFile(file))
  } catch { res.writeHead(404).end('404') }
}).listen(PORT, '127.0.0.1', () => console.log(`Wardney : http://localhost:${PORT}${BASE}`))
