import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const toModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText).toString('base64')
const lib = await import(toModule(fs.readFileSync(new URL('../src/lib/clientes.ts', import.meta.url), 'utf8')))

test('clientes: "clave – nombre", primero la clave; sin clave, solo el nombre', () => {
  assert.equal(lib.etiquetaCliente({ clave: '0361', nombre: 'Inversiones Costa Elocuente SAS.' }), '0361 – Inversiones Costa Elocuente SAS.')
  assert.equal(lib.etiquetaCliente({ clave: 1301, nombre: 'PRINCESS-Cruise Lines-(ING)' }), '1301 – PRINCESS-Cruise Lines-(ING)')
  assert.equal(lib.etiquetaCliente({ nombre: 'Afi Interval ' }), 'Afi Interval')
  assert.equal(lib.etiquetaCliente({ clave: '', nombre: 'X' }), 'X')
  assert.equal(lib.etiquetaCliente({ clave: null, nombre: 'X' }), 'X')
})

test('clientes: si el nombre ya trae la clave (Sandbox), no se repite', () => {
  assert.equal(lib.etiquetaCliente({ clave: '00001', nombre: '00001 Avolar Aerolíneas S.A. de C.V.' }), '00001 Avolar Aerolíneas S.A. de C.V.')
  assert.equal(lib.etiquetaCliente({ clave: '00001', nombre: '00001 - Avolar' }), '00001 - Avolar')
  assert.equal(lib.etiquetaCliente({ clave: '000', nombre: '00001 Avolar' }), '000 – 00001 Avolar')
  assert.equal(lib.etiquetaCliente({ clave: 'A.1', nombre: 'A.1 Uno' }), 'A.1 Uno')
})

test('clientes: orden por lo que se ve, con números en orden natural; se busca por clave o nombre', () => {
  const lista = [{ display: '0010 – Beta' }, { display: '0002 – Zeta' }, { display: 'Alfa' }].sort(lib.ordenClientes).map(c => c.display)
  assert.deepEqual(lista, ['0002 – Zeta', '0010 – Beta', 'Alfa'])
  const buscar = q => lista.filter(d => d.toLowerCase().includes(q.toLowerCase()))
  assert.deepEqual(buscar('0010'), ['0010 – Beta'])
  assert.deepEqual(buscar('zeta'), ['0002 – Zeta'])
})
