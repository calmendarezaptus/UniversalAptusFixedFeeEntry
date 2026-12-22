import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const toModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText).toString('base64')
const react = toModule('export const useEffect = () => {}; export const useState = v => [typeof v === "function" ? v() : v, () => {}]')
const source = fs.readFileSync(new URL('../src/lib/monedas.ts', import.meta.url), 'utf8')
  .replace("from 'react'", `from '${react}'`).replace('import.meta.env.VITE_SETTINGS_API_URL', 'undefined')
const lib = await import(toModule(source))

const memoria = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), clear: () => m.clear() } }
globalThis.sessionStorage = memoria()

test('monedas: sin datos del despacho, las de siempre (MXN, USD, EUR)', () => {
  for (const d of [null, {}, { moneda_base: null, monedas: [] }, { moneda_base: 'pesos' }]) assert.deepEqual(lib.interpretarMonedas(d), { base: 'MXN', monedas: ['MXN', 'USD', 'EUR'], delDespacho: false })
})

test('monedas: la base va primero, sin repetidos', () => {
  assert.deepEqual(lib.interpretarMonedas({ moneda_base: 'dop', monedas: ['USD', 'DOP', 'usd', 'x', 3] }), { base: 'DOP', monedas: ['DOP', 'USD'], delDespacho: true })
})

test('monedas: opciones del selector conservan las que ya están en uso', () => {
  const m = lib.interpretarMonedas({ moneda_base: 'DOP', monedas: ['DOP', 'USD'] })
  assert.deepEqual(lib.opcionesMoneda(m, 'EUR', 'USD', null, 'EUR'), ['DOP', 'USD', 'EUR'])
  assert.deepEqual(['USD', 'EUR', 'DOP', 'CAD'].sort(lib.ordenMonedas(m)), ['DOP', 'USD', 'CAD', 'EUR'])
})

test('monedas: carga de la función, guarda 10 min y si falla sigue como hoy', async () => {
  sessionStorage.clear()
  const urls = []
  globalThis.fetch = async url => { urls.push(String(url)); return { ok: true, json: async () => ({ moneda_base: 'DOP', monedas: ['DOP', 'USD'], fuente: 'books' }) } }
  assert.deepEqual(await lib.cargarMonedas('949475275'), { base: 'DOP', monedas: ['DOP', 'USD'], delDespacho: true })
  await lib.cargarMonedas('949475275')
  assert.equal(urls.length, 1)
  assert.match(urls[0], /aptus_settings_services\/949475275\/monedas$/)
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) })
  assert.equal((await lib.cargarMonedas('636939444')).base, 'MXN')
  globalThis.fetch = async () => { throw new Error('red') }
  assert.equal((await lib.cargarMonedas('948741930')).delDespacho, false)
})
