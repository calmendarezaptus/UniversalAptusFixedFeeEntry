// Indicador de "Entrar con Zoho" (docs/DISENO_AUTH_ZOHO.md). Archivo igual en todas las pantallas.
// Sin sesión en un despacho que exige entrar (el estándar): cubre toda la pantalla con "Entrar con Zoho" y no deja ver
// nada detrás. Con sesión: el usuario con "Salir", en la esquina inferior derecha. No se imprime.
import { useEffect, useState } from 'react'
import { entrarConZoho, leerPase, modoAuth, modoGuardado, orgActual, salir, type AvisoAuth, type ModoAuth } from '../lib/sesion'

export function SesionZoho() {
  const org = orgActual()
  const [pase, setPase] = useState(() => leerPase(org)?.datos ?? null)
  const [aviso, setAviso] = useState<AvisoAuth | null>(null)
  const [error, setError] = useState('')
  const [entrando, setEntrando] = useState(false)
  // Solo se muestra si el perfil del despacho tiene "Entrar con Zoho" encendido (o si ya hay sesión, para poder salir).
  const [modo, setModo] = useState<ModoAuth | null>(() => modoGuardado(org))
  useEffect(() => {
    if (!org) return
    let vivo = true
    void modoAuth(org).then(m => { if (vivo) setModo(m) })
    return () => { vivo = false }
  }, [org])

  useEffect(() => {
    const refrescar = () => setPase(leerPase(org)?.datos ?? null)
    const alAviso = (e: Event) => { setAviso((e as CustomEvent<AvisoAuth>).detail); refrescar() }
    window.addEventListener('aptus-sesion', refrescar)
    window.addEventListener('aptus-auth', alAviso)
    window.addEventListener('storage', refrescar)
    const reloj = window.setInterval(refrescar, 60_000)
    return () => { window.removeEventListener('aptus-sesion', refrescar); window.removeEventListener('aptus-auth', alAviso); window.removeEventListener('storage', refrescar); window.clearInterval(reloj) }
  }, [org])

  if (!org) return null
  // Mientras se averigua el modo, sin sesión, la pantalla queda cubierta (no se ve nada antes de saber si exige entrar).
  const cubrir = !pase && (modo === null || modo === 'exigir' || aviso?.status === 401)
  if (!pase && !aviso && modo === 'apagado') return null
  const entrar = () => {
    setError(''); setEntrando(true)
    // Al entrar se recarga la pantalla: lo que se cargó sin sesión se vuelve a pedir con el pase (y su rol).
    entrarConZoho(org).then(p => { setPase(p); setAviso(null); window.location.reload() }).catch((e: Error) => setError(e.message)).finally(() => setEntrando(false))
  }
  const caja = 'fixed bottom-3 right-3 z-[60] max-w-[22rem] rounded-xl border bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur print:hidden'
  const boton = 'rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60'

  if (pase) {
    // Con sesión, un 403 de la función es del rol ("Tu rol no tiene acceso a esta pantalla"): se muestra arriba del usuario.
    const sinPermiso = aviso?.status === 403 ? aviso.mensaje : ''
    return (
      <div className={`${caja} ${sinPermiso ? 'border-red-200' : 'border-slate-200'} text-slate-600`} title={`${pase.email} · sesión hasta ${new Date(pase.exp * 1000).toLocaleTimeString()}`} data-sesion-zoho="activa" role={sinPermiso ? 'alert' : undefined}>
        {sinPermiso && <p className="mb-1.5 text-red-700" data-sesion-zoho-aviso="rol">{sinPermiso}</p>}
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden />
          <span className="truncate">{pase.nombre || pase.email}</span>
          {pase.rol && <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500" data-sesion-zoho-rol>{pase.rol}</span>}
          <button type="button" className={boton} onClick={() => { salir(org); setPase(null); setAviso(null); window.location.reload() }}>Salir</button>
        </div>
      </div>
    )
  }
  if (cubrir) {
    return (
      <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-50 print:hidden" data-sesion-zoho="entrar">
        {modo === null && !aviso ? <p className="text-sm text-slate-400">Cargando…</p> : (
          <div className="w-[22rem] max-w-[90vw] rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-lg" role="dialog" aria-modal="true" aria-labelledby="sesion-zoho-titulo">
            <h1 id="sesion-zoho-titulo" className="text-base font-semibold text-slate-800">Aptus</h1>
            <p className="mt-1 text-sm text-slate-500">Entra con tu usuario de Zoho para continuar.</p>
            {aviso && aviso.status !== 401 && <p className="mt-3 text-sm text-red-700">{aviso.mensaje}</p>}
            {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
            <button type="button" className="mt-4 w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60" disabled={entrando} onClick={entrar}>{entrando ? 'Esperando a Zoho…' : 'Entrar con Zoho'}</button>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className={`${caja} ${aviso ? 'border-red-200' : 'border-slate-200'} text-slate-600`} data-sesion-zoho="sin-sesion" role={aviso ? 'alert' : undefined}>
      {aviso && <p className="mb-1.5 text-red-700">{aviso.mensaje || 'Entra con Zoho para continuar.'}</p>}
      {error && <p className="mb-1.5 text-red-700">{error}</p>}
      {aviso?.status !== 403 && (
        <button type="button" className={boton} disabled={entrando} onClick={entrar}>{entrando ? 'Esperando a Zoho…' : 'Entrar con Zoho'}</button>
      )}
    </div>
  )
}
