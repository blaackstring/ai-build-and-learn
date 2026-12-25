import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs'
const url = new URL(process.env.PULSE_API_URL)
if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
  throw Error('Set PULSE_API_URL to the HTTPS origin of the Render service')
}
mkdirSync('dist', { recursive: true })
copyFileSync('studio.png', 'dist/studio.png')
writeFileSync('dist/index.html', readFileSync('index.html','utf8').replaceAll('__PULSE_API__',url.origin))
