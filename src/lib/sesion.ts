// "Entrar con Zoho" (docs/DISENO_AUTH_ZOHO.md). Archivo igual en todas las pantallas: no editar solo en una.
// - El pase lo firma aptus_settings_services después de que Zoho y Books confirman al usuario.
// - Se guarda en localStorage por organización y viaja en el encabezado X-Aptus-Pase, nunca en la URL.
// - instalarPase() envuelve fetch: agrega el pase a las llamadas a las funciones de Catalyst y avisa si una
//   función responde 401/403 con stage "auth".
export const AUTH_URL = (import.meta.env.VITE_AUTH_URL as string | undefined)
  || 'https://settingsforaptusfinancials-730085095.development.catalystserverless.com/server/aptus_settings_services'
const FUNCIONES = /^https:\/\/[a-z0-9.-]+\.catalystserverless\.(com|in|eu)\/server\//
const MARGEN_S = 60

export interface Pase { org: string; uid: string; email: string; nombre: string; rol: string; exp: number }
export type AvisoAuth = { status: 401 | 403 | 503; mensaje: string }

// Organizaciones con "Entrar con Zoho" encendido (por omisión Sandbox y RVA-MX). En las demás no se muestra nada.
const ORGS = ((import.meta.env.VITE_AUTH_ORGS as string | undefined) || '636939444,948741930').split(',').map(x => x.trim())
export const orgActual = (): string | null => {
  const o = new URLSearchParams(window.location.search).get('organization_id')
  return o && /^\d{1,20}$/.test(o) && (ORGS.includes('*') || ORGS.includes(o)) ? o : null
}
const llave = (org: string) => `aptus-pase:${org}`

function decodificar(texto: string): Pase | null {
  try {
    const b64 = texto.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)))
    const p = JSON.parse(json)
    return p && typeof p.uid === 'string' && typeof p.exp === 'number' ? p : null
  } catch { return null }
}

// El pase vigente de la organización (texto y datos), o null. Borra los vencidos o de otra organización.
export function leerPase(org: string | null = orgActual()): { texto: string; datos: Pase } | null {
  if (!org) return null
  try {
    const texto = localStorage.getItem(llave(org))
    if (!texto) return null
    const datos = decodificar(texto)
    if (!datos || datos.org !== org || datos.exp - MARGEN_S <= Date.now() / 1000) { localStorage.removeItem(llave(org)); return null }
    return { texto, datos }
  } catch { return null }
}

export function salir(org: string | null = orgActual()) {
  if (!org) return
  try { localStorage.removeItem(llave(org)) } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new CustomEvent('aptus-sesion'))
}

// Abre la ventana de Zoho y espera el pase. Debe llamarse desde un clic (si no, el navegador bloquea la ventana).
export function entrarConZoho(org: string | null = orgActual()): Promise<Pase> {
  return new Promise((resolve, reject) => {
    if (!org) { reject(new Error('Falta la organización en la dirección de la pantalla.')); return }
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('')
    const url = `${AUTH_URL}/auth/login?${new URLSearchParams({ organization_id: org, origen: window.location.origin, nonce })}`
    const w = window.open(url, 'aptus-entrar-zoho', 'width=520,height=700')
    if (!w) { reject(new Error('El navegador bloqueó la ventana de Zoho. Permite ventanas emergentes o abre esta pantalla en una pestaña nueva.')); return }
    const origenAuth = new URL(AUTH_URL).origin
    let listo = false
    const fin = () => { listo = true; window.removeEventListener('message', alMensaje); window.clearInterval(reloj) }
    function alMensaje(e: MessageEvent) {
      if (e.origin !== origenAuth || !e.data || e.data.nonce !== nonce) return
      if (e.data.tipo === 'aptus-pase' && typeof e.data.pase === 'string') {
        const datos = decodificar(e.data.pase)
        fin()
        if (!datos || datos.org !== org) { reject(new Error('El pase recibido no es de esta organización.')); return }
        try { localStorage.setItem(llave(org!), e.data.pase) } catch { /* sin almacenamiento: dura lo que la página */ memoria = e.data.pase }
        window.dispatchEvent(new CustomEvent('aptus-sesion'))
        resolve(datos)
      } else if (e.data.tipo === 'aptus-pase-error') {
        fin(); reject(new Error(String(e.data.mensaje || 'No se pudo iniciar sesión.')))
      }
    }
    window.addEventListener('message', alMensaje)
    const reloj = window.setInterval(() => { if (w.closed && !listo) { fin(); reject(new Error('Se cerró la ventana de Zoho antes de terminar.')) } }, 700)
  })
}
let memoria: string | null = null

let instalado = false
export function instalarPase() {
  if (instalado || typeof window.fetch !== 'function') return
  instalado = true
  const original = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!FUNCIONES.test(url)) return original(input, init)
    const pase = leerPase()?.texto ?? memoria
    let res: Response
    if (pase) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      headers.set('X-Aptus-Pase', pase)
      res = await original(input, { ...init, headers })
    } else res = await original(input, init)
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      res.clone().json().then((b: { stage?: string; error?: string }) => {
        if (b?.stage !== 'auth') return
        if (res.status === 401) salir()
        window.dispatchEvent(new CustomEvent<AvisoAuth>('aptus-auth', { detail: { status: res.status as AvisoAuth['status'], mensaje: b.error ?? '' } }))
      }).catch(() => { /* no es JSON */ })
    }
    return res
  }
}
