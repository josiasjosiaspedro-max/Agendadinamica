import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const entries = ['/', '/brand.svg', '/icon-192.png', '/icon-512.png', '/icon-mask.png', '/manifest.webmanifest', ...readdirSync('dist/assets').map(x => '/assets/'+x)]
const source = readFileSync('public/sw.js','utf8')
const version = createHash('sha256').update(source + entries.map(entry => readFileSync(entry === '/' ? 'dist/index.html' : 'dist'+entry)).join()).digest('hex').slice(0,16)
writeFileSync('dist/sw.js',source.replace('__FLUYR_CACHE__','fluyr-'+version).replace('__FLUYR_PRECACHE__',JSON.stringify(entries)))
