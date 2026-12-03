'use client'

import Link from 'next/link'
import { useEffect, useSyncExternalStore } from 'react'
import { claveDeVolver, esRutaInterna, nombreDeVolver, pantallaDe } from '@/lib/volver'
import { entradaParaVolver, rutaDe, suscribirHistorial, volverAtras } from '@/lib/historial'

const sinCambios = () => () => {}

/** El ?volver= de la dirección, si es una ruta de GiftR. */
function deLaDireccion(): string | null {
  const v = new URLSearchParams(location.search).get('volver')
  return esRutaInterna(v) ? v : null
}

/** Desde dónde se abrió esta pantalla la última vez en esta pestaña. Sin dónde anotarlo, como si no se supiera. */
function recordado(pantalla: string): string | null {
  try {
    const v = sessionStorage.getItem(claveDeVolver(pantalla))
    return esRutaInterna(v) ? v : null
  } catch {
    return null
  }
}

/** Adónde vuelve atrás en el historial (ver entradaParaVolver), como ruta: así se compara entre renders. */
const rutaParaVolverAtras = () => rutaDe(entradaParaVolver())

/**
 * "Volver" a donde la persona estaba, igual que atrás (deslizar, el botón del celu): ver "Atrás" en lib/volver.ts.
 * - Si en el historial hay adónde (entró desde otra pantalla de GiftR), es un atrás del navegador hasta ahí, salteando los
 *   formularios ya mandados: así después no queda adelante, y deslizar no vuelve a la pantalla que se acaba de dejar.
 * - Si no (entró por un link o una notificación, o no hay Navigation API para saberlo), va al destino de siempre
 *   (`respaldo`), o al ?volver= con que se abrió la pantalla si es de GiftR, reemplazando esta: deslizar después no la
 *   vuelve a abrir.
 * El ?volver= queda anotado mientras dura la pestaña: Euge abre la lista de Rodri desde Inicio, mira un deseo y vuelve a la
 * lista (ya sin ?volver=); ese "Volver" la tiene que seguir llevando a Inicio. Lo mismo en Perfil después de guardar algo.
 * Con children es un botón con texto ("Volver a Mi lista"); sin, la flecha. exacto: el texto dice adónde va, así que es un
 * atrás solo si atrás está esa pantalla; si no, va ahí en lugar de esta.
 */
export function VolverAOrigen({ respaldo, label, pantalla, volver, vidrio = false, exacto = false, className, children }: {
  respaldo: string
  /** cómo se llama para quien no lo ve, si va al destino de siempre */
  label?: string
  /** la pantalla que lo muestra, sin su búsqueda ("/avisos", "/l/<token>"): bajo ese nombre se anota el origen */
  pantalla?: string
  /** lo que leyó el servidor de ?volver= (así el link ya sale bien armado); si la pantalla no lo pasa, se lee acá */
  volver?: unknown
  vidrio?: boolean | 'oscuro'
  exacto?: boolean
  className?: string
  children?: React.ReactNode
}) {
  const delServidor = pantalla && esRutaInterna(volver) ? volver : null
  const origen = useSyncExternalStore(sinCambios, () => (pantalla ? deLaDireccion() ?? recordado(pantalla) : null), () => delServidor)
  const enHistorial = useSyncExternalStore(suscribirHistorial, rutaParaVolverAtras, () => null)
  const atras = exacto && enHistorial && pantallaDe(enHistorial) !== pantallaDe(respaldo) ? null : enHistorial
  useEffect(() => {
    const v = pantalla && deLaDireccion()
    if (!v) return
    try {
      sessionStorage.setItem(claveDeVolver(pantalla), v)
    } catch {
      // no queda anotado: sin ?volver=, vuelve al destino de siempre
    }
  }, [pantalla])
  const fijo = origen ?? respaldo
  const href = atras ?? fijo
  // el nombre que dio la pantalla vale si va adonde ella dice ("Volver a Casamiento de Ana"); si no, el de adonde va
  const nombre = !origen && label && pantallaDe(href) === pantallaDe(respaldo) ? label : nombreDeVolver(href)
  return (
    // sin historial adonde volver, el link va al destino en lugar de esta (replace)
    <Link href={href} replace aria-label={children ? undefined : nombre}
          className={className ?? `gr-icon-btn${vidrio === 'oscuro' ? ' gr-vidrio-oscuro' : vidrio ? ' gr-vidrio' : ''}`}
          onClick={(e) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            if (atras && volverAtras()) e.preventDefault()
          }}>
      {children ?? (
        <svg aria-hidden width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4}
             strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      )}
    </Link>
  )
}
