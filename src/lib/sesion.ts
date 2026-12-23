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

// Organización de la dirección (?organization_id=). Qué despachos tienen "Entrar con Zoho" ya no está en el código:
// lo dice el perfil de cada despacho, y la función lo responde en GET /:org/auth/yo (modoAuth).
export const orgActual = (): string | null => {
  const o = new URLSearchParams(window.location.search).get('organization_id')
  return o && /^\d{1,20}$/.test(o) ? o : null
}

// Modo de "Entrar con Zoho" del despacho: apagado | observar | exigir. Se guarda 10 min en la pestaña.
export type ModoAuth = 'apagado' | 'observar' | 'exigir'
const MODOS: ModoAuth[] = ['apagado', 'observar', 'exigir']
const llaveModo = (org: string) => `aptus-auth-modo:${org}`
export function modoGuardado(org: string | null = orgActual()): ModoAuth | null {
  if (!org) return null
  try {
    const { modo, hasta } = JSON.parse(sessionStorage.getItem(llaveModo(org)) || 'null') ?? {}
    return MODOS.includes(modo) && typeof hasta === 'number' && hasta > Date.now() ? modo : null
  } catch { return null }
}
// Lo guarda quien ya leyó /auth/yo (p. ej. el menú de Inicio), para no pedirlo dos veces.
export function recordarModo(org: string, modo: unknown): ModoAuth {
  const valido: ModoAuth = MODOS.includes(modo as ModoAuth) ? modo as ModoAuth : 'apagado'
  try { sessionStorage.setItem(llaveModo(org), JSON.stringify({ modo: valido, hasta: Date.now() + 10 * 60 * 1000 })) } catch { /* sin almacenamiento */ }
  return valido
}
// Si /auth/yo no responde (p. ej. el dominio aún no está autorizado en Catalyst) no se supone nada ni se guarda: la
// pantalla se cubre en cuanto una función responda 401 (las funciones exigen entrar por omisión).
export async function modoAuth(org: string | null = orgActual()): Promise<ModoAuth> {
  if (!org) return 'apagado'
  const previo = modoGuardado(org)
  if (previo) return previo
  try {
    const r = await fetch(`${AUTH_URL}/${org}/auth/yo`, { cache: 'no-store' })
    // 401/403 en /auth/yo: el despacho exige entrar.
    if (r.status === 401 || r.status === 403) return recordarModo(org, 'exigir')
    return r.ok ? recordarModo(org, (await r.json())?.modo) : 'apagado'
  } catch { return 'apagado' }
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
