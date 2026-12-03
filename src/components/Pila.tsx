'use client'

import { useEffect } from 'react'
import { anotarLlegadaAtras, navegacion, rutaDe, siguienteAlSaltear, type CambioDeEntrada } from '@/lib/historial'

/** Cuánto se espera, como mucho, a que la app termine de mostrar la entrada salteada antes de seguir de largo. */
const ESPERA_MAX_MS = 1500

/**
 * Atrás lleva a donde la persona estaba (ver "Atrás" en lib/volver.ts), también con el gesto de deslizar o el botón del
 * celu, que no pasan por la flecha "Volver":
 * - Si atrás cae en algo que ya no tiene sentido (el formulario que se mandó, o la misma pantalla de antes de mandarlo:
 *   Mi lista, Agregar, y Mi lista con lo recién agregado; o lo que ya no está, como el deseo que se eliminó), sigue de
 *   largo hasta donde estaba.
 * - Un ancla de la misma pantalla ("cambiá el link", "Volver a sortear") lleva hasta ahí sin sumar una entrada: si no,
 *   atrás solamente subía en la misma pantalla.
 * Sin Navigation API, lo primero no corre (atrás es el del navegador, como siempre).
 */
export function Pila() {
  useEffect(() => {
    const nav = navegacion()
    if (!nav) return
    // Seguir de largo recién cuando la app terminó de mostrar la entrada donde cayó (cuando Next anota su estado en
    // ella, con un replace): si no, lo anotaría en la entrada siguiente y la pisaría.
    let pendiente: { donde: string; hacia: string; reloj: ReturnType<typeof setTimeout> } | null = null
    const seguir = () => {
      if (!pendiente) return
      const { hacia, reloj } = pendiente
      clearTimeout(reloj)
      pendiente = null
      nav.traverseTo(hacia).finished.catch(() => {})
    }
    const alCambiar = (ev: Event) => {
      const { navigationType: tipo, from: desde } = ev as CambioDeEntrada
      const actual = nav.currentEntry
      if (!actual) return
      if (pendiente) {
        if (tipo === 'replace' && actual.key === pendiente.donde) seguir()
        else if (tipo !== 'replace') {
          clearTimeout(pendiente.reloj)
          pendiente = null
        }
        return
      }
      // solo yendo para atrás (adelante vuelve a donde estaba, como siempre)
      if (tipo !== 'traverse' || !desde || desde.index < 0 || actual.index >= desde.index) return
      const rutaDesde = rutaDe(desde)
      if (!rutaDesde) return
      anotarLlegadaAtras(actual.key, rutaDesde)
      const hacia = siguienteAlSaltear(nav, rutaDesde, actual)
      if (!hacia) return
      pendiente = { donde: actual.key, hacia: hacia.key, reloj: setTimeout(seguir, ESPERA_MAX_MS) }
    }
    nav.addEventListener('currententrychange', alCambiar)
    return () => {
      nav.removeEventListener('currententrychange', alCambiar)
      if (pendiente) clearTimeout(pendiente.reloj)
    }
  }, [])

  useEffect(() => {
    const alTocar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href^="#"]')
      const id = a?.getAttribute('href')?.slice(1)
      const destino = id ? document.getElementById(decodeURIComponent(id)) : null
      if (!destino) return
      e.preventDefault()
      destino.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
      history.replaceState(history.state, '', `#${id}`)
    }
    document.addEventListener('click', alTocar)
    return () => document.removeEventListener('click', alTocar)
  }, [])
  return null
}
