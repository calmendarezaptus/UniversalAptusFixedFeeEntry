// Cómo se muestra un cliente en los buscadores: "clave – nombre", primero la clave, para buscar por cualquiera de las dos.
// La clave llega del servidor en /clientes (`clave`); si todavía no llega, se muestra solo el nombre, como antes.
// Si el nombre ya empieza con la clave (Sandbox: "00001 Avolar…"), no se repite. Mismo archivo en las capturas.
export function claveCliente(r: { clave?: unknown }): string {
  return typeof r.clave === 'string' || typeof r.clave === 'number' ? String(r.clave).trim() : ''
}

export function etiquetaCliente(r: { clave?: unknown; nombre?: unknown }): string {
  const nombre = String(r.nombre ?? '').trim()
  const clave = claveCliente(r)
  if (!clave) return nombre
  if (nombre === clave || new RegExp('^' + clave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\-–—.:]').test(nombre)) return nombre
  return `${clave} – ${nombre}`
}

// Orden de la lista: por lo que se ve (clave primero), con números en orden natural (2 antes de 10).
export const ordenClientes = (a: { display: string }, b: { display: string }) =>
  a.display.localeCompare(b.display, 'es', { numeric: true, sensitivity: 'base' })
