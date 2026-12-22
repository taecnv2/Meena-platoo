/** Fails when the JavaScript every visitor downloads before the first page shows grows past the budget. */
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const BUDGET_KB = 180
const dist = new URL('../dist/', import.meta.url)
const html = readFileSync(new URL('index.html', dist), 'utf8')
const files = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((match) => match[1])
if (files.length === 0) {
  console.error('No scripts found in dist/index.html; run the build first.')
  process.exit(1)
}
const bytes = files.reduce((sum, file) => sum + gzipSync(readFileSync(new URL(file, dist))).length, 0)
const kb = Math.round(bytes / 1024)
console.log(`First-load JS: ${kb} kB gzip in ${files.length} files (budget ${BUDGET_KB} kB)`)
if (kb > BUDGET_KB) {
  console.error('Over budget: load the new code from the page that needs it (see src/app/lazyPage.ts).')
  process.exit(1)
}
