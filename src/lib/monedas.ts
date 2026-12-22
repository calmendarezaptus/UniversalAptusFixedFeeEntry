import { useEffect, useState } from 'react'

// Moneda base y monedas del despacho (GET <Configuración>/<org>/monedas): Ríos Legal trabaja en DOP y USD, no en MXN.
// Si la ruta no responde o aún no trae datos, todo sigue como antes: base MXN y la lista MXN, USD, EUR.
// Mismo archivo en todas las pantallas que muestran o eligen moneda.
const SETTINGS_API = (import.meta.env.VITE_SETTINGS_API_URL
  || 'https://settingsforaptusfinancials-730085095.development.catalystserverless.com/server/aptus_settings_services').replace(/\/$/, '')
const DURACION_MS = 10 * 60 * 1000

export const MONEDAS_OMISION: readonly string[] = ['MXN', 'USD', 'EUR']
export interface MonedasDespacho { base: string; monedas: string[]; delDespacho: boolean }
export const MONEDAS_POR_OMISION: MonedasDespacho = { base: 'MXN', monedas: [...MONEDAS_OMISION], delDespacho: false }

const codigo = (v: unknown) => {
  const c = typeof v === 'string' ? v.trim().toUpperCase() : ''
  return /^[A-Z]{3}$/.test(c) ? c : null
}

// Respuesta de la función → monedas del despacho; sin base válida, las de siempre.
export function interpretarMonedas(data: unknown): MonedasDespacho {
  const d = (data && typeof data === 'object' ? data : {}) as { moneda_base?: unknown; monedas?: unknown }
  const base = codigo(d.moneda_base)
  if (!base) return MONEDAS_POR_OMISION
  const lista = Array.isArray(d.monedas) ? d.monedas.map(codigo).filter((c): c is string => !!c) : []
  return { base, monedas: [base, ...lista.filter((c, i) => c !== base && lista.indexOf(c) === i)], delDespacho: true }
}

const clave = (org: string) => 'aptus-monedas:' + org
function guardadas(org: string): MonedasDespacho | null {
  try {
    const raw = sessionStorage.getItem(clave(org))
    if (!raw) return null
    const { hasta, valor } = JSON.parse(raw)
    return typeof hasta === 'number' && hasta > Date.now() ? interpretarMonedas(valor) : null
  } catch { return null }
}

// Moneda base vigente para lo que no recibe props (colores y valores por omisión de los calendarios): la última que cargó
// useMonedas/cargarMonedas; MXN hasta entonces.
let baseVigente = MONEDAS_POR_OMISION.base
export const monedaBase = () => baseVigente

export async function cargarMonedas(org: string, signal?: AbortSignal): Promise<MonedasDespacho> {
  const previas = guardadas(org)
  if (previas) { baseVigente = previas.base; return previas }
  try {
    const r = await fetch(`${SETTINGS_API}/${encodeURIComponent(org)}/monedas`, { signal })
    if (!r.ok) return MONEDAS_POR_OMISION
    const valor = await r.json()
    const m = interpretarMonedas(valor)
    baseVigente = m.base
    if (m.delDespacho) try { sessionStorage.setItem(clave(org), JSON.stringify({ hasta: Date.now() + DURACION_MS, valor })) } catch { /* sin almacenamiento */ }
    return m
  } catch { return MONEDAS_POR_OMISION }
}

export function useMonedas(org: string | null | undefined): MonedasDespacho {
  const [m, setM] = useState<MonedasDespacho>(() => (org && guardadas(org)) || MONEDAS_POR_OMISION)
  useEffect(() => {
    if (!org) return
    const ctrl = new AbortController()
    void cargarMonedas(org, ctrl.signal).then(v => { if (!ctrl.signal.aborted) setM(v) })
    return () => ctrl.abort()
  }, [org])
  return m
}

// Lista para un selector: las del despacho y, al final, las que ya traigan los datos (una tarifa vieja en EUR no desaparece).
export function opcionesMoneda(m: MonedasDespacho, ...enUso: (string | null | undefined)[]): string[] {
  const extra = enUso.map(codigo).filter((c): c is string => !!c && !m.monedas.includes(c))
  return [...m.monedas, ...extra.filter((c, i) => extra.indexOf(c) === i)]
}

// Orden para tablas y totales: primero la base, luego las demás del despacho, luego el resto por nombre.
export function ordenMonedas(m: MonedasDespacho) {
  const pos = (c: string) => { const i = m.monedas.indexOf(c); return i < 0 ? m.monedas.length : i }
  return (a: string, b: string) => pos(a) - pos(b) || a.localeCompare(b)
}
