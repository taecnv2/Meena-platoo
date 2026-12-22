import { expect, it } from 'vitest'
import { findEntryScript, hasNewVersion } from './newVersion'

const page = (hash: string) =>
  `<link rel="modulepreload" href="/assets/errors-x.js"><script type="module" crossorigin src="/assets/index-${hash}.js"></script>`

it('finds the entry script, not the preloaded ones', () => {
  expect(findEntryScript(page('B6'))).toBe('/assets/index-B6.js')
  expect(findEntryScript('<script type="module" src="/src/main.tsx"></script>')).toBeNull()
})

it.each([
  ['the same build', () => Promise.resolve(page('old')), false],
  ['another build', () => Promise.resolve(page('new')), true],
  ['an error page', () => Promise.resolve('<h1>502</h1>'), false],
  ['no connection', () => Promise.reject(new Error('offline')), false],
])('%s', async (_name, load, expected) => {
  expect(await hasNewVersion(['/assets/index-old.js'], load)).toBe(expected)
})
