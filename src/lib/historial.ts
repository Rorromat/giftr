// El historial de verdad del navegador (la Navigation API), para que atrás y la flecha "Volver" lleven al mismo lugar
// (ver "Atrás" en lib/volver.ts). Solo en el navegador; donde no hay Navigation API (navegadores viejos), nada de esto
// corre: atrás es el del navegador, y la flecha va al destino de siempre en lugar de la pantalla.

import { aDondeVolver, pantallaDe, seSaltea } from '@/lib/volver'

/** Una entrada del historial (lo que se usa de NavigationHistoryEntry). */
export type Entrada = { url: string | null; key: string; id: string; index: number }

type Navegacion = EventTarget & {
  currentEntry: Entrada | null
  entries(): Entrada[]
  traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> }
}

/** El cambio de entrada: cómo se llegó (push, replace, traverse…) y desde cuál. */
export type CambioDeEntrada = Event & { navigationType?: string | null; from?: Entrada }

export function navegacion(): Navegacion | null {
  if (typeof window === 'undefined' || !('navigation' in window)) return null
  const n = (window as unknown as { navigation: Navegacion | null }).navigation
  return n && typeof n.entries === 'function' && typeof n.traverseTo === 'function' ? n : null
}

/** La ruta de GiftR de una entrada ("/l/tok?volver=%2Finicio"), o null si es de otro sitio. */
export function rutaDe(e: Pick<Entrada, 'url'> | null | undefined): string | null {
  if (!e?.url) return null
  try {
    const u = new URL(e.url)
    return u.origin === location.origin ? `${u.pathname}${u.search}${u.hash}` : null
  } catch {
    return null
  }
}

const CLAVE_YA_NO_ESTAN = 'giftr:ya-no-estan'

function yaNoEstan(): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(CLAVE_YA_NO_ESTAN) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/**
 * Pantallas que ya no están (el deseo que se acaba de eliminar): atrás y la flecha no vuelven a ellas, mientras dure la
 * pestaña. Sin dónde anotarlo, atrás puede caer en "Esto no está", que sigue de largo (ver SeguirDeLargo).
 */
export function anotarQueYaNoEsta(...rutas: string[]) {
  try {
    const todas = [...new Set([...yaNoEstan(), ...rutas.map(pantallaDe)])].slice(-50)
    sessionStorage.setItem(CLAVE_YA_NO_ESTAN, JSON.stringify(todas))
  } catch {
    // no queda anotado
  }
}

/** Las rutas de abajo de una entrada, la más cercana primero; '' para las de otro sitio y las que ya no están. */
function debajo(nav: Navegacion, de: Entrada): Entrada[] {
  return de.index <= 0 ? [] : nav.entries().slice(0, de.index).reverse()
}
function rutasDe(entradas: Entrada[]): string[] {
  const no = new Set(yaNoEstan())
  return entradas.map((e) => {
    const r = rutaDe(e)
    return r && !no.has(pantallaDe(r)) ? r : ''
  })
}

/**
 * La entrada a la que se vuelve desde la actual: donde la persona estaba, salteando los formularios ya mandados y la
 * misma pantalla repetida (ver aDondeVolver). Null si no hay (se entró directo) o si no hay Navigation API.
 */
export function entradaParaVolver(): Entrada | null {
  const nav = navegacion()
  const entrada = nav?.currentEntry
  const actual = rutaDe(entrada)
  if (!nav || !entrada || !actual) return null
  const abajo = debajo(nav, entrada)
  const i = aDondeVolver(actual, rutasDe(abajo))
  return i < 0 ? null : abajo[i]
}

/** Volver atrás hasta donde estaba, si hay adónde: true si fue. Es un atrás del navegador, como deslizar. */
export function volverAtras(): boolean {
  const nav = navegacion()
  const e = entradaParaVolver()
  if (!nav || !e) return false
  nav.traverseTo(e.key).finished.catch(() => {})
  return true
}

/** Avisa cada vez que cambia la entrada actual (para lo que depende de qué hay abajo, como el nombre de "Volver"). */
export function suscribirHistorial(avisar: () => void): () => void {
  const nav = navegacion()
  if (!nav) return () => {}
  // un momento después: Next anota su estado (un replace) desde un useInsertionEffect, donde React no deja actualizar
  let vigente = true
  const alCambiar = () => queueMicrotask(() => vigente && avisar())
  nav.addEventListener('currententrychange', alCambiar)
  return () => {
    vigente = false
    nav.removeEventListener('currententrychange', alCambiar)
  }
}

/**
 * Atrás (deslizar, el botón del celu) cayó en una entrada que se saltea yendo desde `desde` (lo que quedó de antes de
 * mandar un formulario, la misma pantalla otra vez, algo que ya no está): la entrada que sigue hacia abajo a la que sí
 * se vuelve, o null. Con `igual`, aunque no se saltee (la pantalla resultó no estar).
 */
export function siguienteAlSaltear(nav: Navegacion, desde: string, llegada: Entrada, igual = false): Entrada | null {
  const aca = rutaDe(llegada)
  if (!aca || !(igual || seSaltea(desde, aca) || !rutasDe([llegada])[0])) return null
  const abajo = debajo(nav, llegada)
  const i = aDondeVolver(desde, rutasDe(abajo))
  return i < 0 ? null : abajo[i]
}

/** La última vez que atrás cayó en una entrada: cuál y desde dónde (lo anota Pila, lo usa SeguirDeLargo). */
let llegadaAtras: { key: string; desde: string } | null = null
export function anotarLlegadaAtras(key: string, desde: string) {
  llegadaAtras = { key, desde }
}

/** Si a la pantalla actual se llegó yendo para atrás, sigue de largo hasta donde la persona estaba. True si fue. */
export function seguirDeLargo(): boolean {
  const nav = navegacion()
  const actual = nav?.currentEntry
  if (!nav || !actual || llegadaAtras?.key !== actual.key) return false
  const hacia = siguienteAlSaltear(nav, llegadaAtras.desde, actual, true)
  llegadaAtras = null
  if (!hacia) return false
  nav.traverseTo(hacia.key).finished.catch(() => {})
  return true
}
