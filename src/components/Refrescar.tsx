'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Icon, Mono } from '@/components/ui'

// Tirar para abajo desde arriba de todo trae lo último del servidor (router.refresh: no pierde el scroll ni lo que está
// abierto). El moño baja con el dedo y se va enderezando; pasado el umbral, al soltar late hasta que llega lo nuevo y dice
// "Al día". En la app instalada no hay uno del sistema; en el navegador reemplaza al suyo, que recargaba la página entera.
// El rebote del sistema está apagado en el html (overscroll-behavior en tokens.css): en el iPhone, sin eso la página
// entera bajaba con el dedo, dejaba un hueco arriba y arrastraba la barra de abajo.

/**
 * Dónde no: los formularios (armar, editar, agregar, el perfil), la portada, la bienvenida y las de una sola vez (sumarse
 * con un link, aceptar a un amigo, volver de un link). En todas las demás sí, porque lo que se ve lo pueden cambiar otros:
 * un juego que se sorteó, una reserva, un aviso. Es al revés que antes (una lista de dónde sí, que se olvidaba del amigo
 * invisible): una pantalla nueva lo tiene salvo que se la saque acá, y tests/refrescar.test.ts pide decidir cada una.
 */
const NUNCA = /^\/(?:|agregar|privacidad|bot|perfil(?:\/.*)?|bienvenida(?:\/.*)?|amigo\/.+|editar\/.+|gente\/agregar|mi-lista\/recibidos|grupos(?:\/nuevo|\/unirme\/.+)?|(?:invisible|sorpresa)\/(?:nuevo|nueva|unirme\/.+|[^/]+\/editar)|l\/[^/]+\/volver(?:\/.*)?)$/
export const refrescaEn = (path: string) => !NUNCA.test(path)

/** Cuánto tiene que bajar la píldora para que al soltar actualice (con la resistencia, unos 135 px de dedo). */
const UMBRAL = 64
/**
 * Lo que baja la píldora según lo que bajó el dedo: al principio un poco más de la mitad, y cada vez menos, como el
 * elástico del iPhone: se acerca a TOPE sin chocar contra un tope seco.
 */
const TOPE = 130
const RESISTENCIA = 0.65
export const tironDe = (dy: number) => TOPE * (1 - Math.exp((-RESISTENCIA * Math.max(0, dy)) / TOPE))
/** Que el moño llegue a latir aunque la respuesta sea instantánea. */
const MINIMO_MS = 600
const LISTO_MS = 1100
/** Si en este rato no llegó lo nuevo, dice que no se pudo (lo que se ve queda como estaba). */
const TARDA_MS = 12_000
/** Cuánto se espera la prueba de que hay red. */
const PRUEBA_RED_MS = 4000
/** Al volver a la app después de este rato, trae lo nuevo sola (sin el moño), como cualquier app al abrirla. */
const VOLVER_MS = 60_000

type Fase = 'quieto' | 'tirando' | 'cargando' | 'listo' | 'sin-red' | 'error'

/**
 * Si hay red, antes de pedir lo nuevo. Sin red, router.refresh recarga la página entera, y en la app instalada quedaba la
 * pantalla de "sin conexión" del sistema en vez de lo que estaba viendo. navigator.onLine no alcanza: en el iPhone dice
 * que hay red con el wifi colgado.
 */
async function hayRed(): Promise<boolean> {
  try {
    return (await fetch('/api/ping', { cache: 'no-store', signal: AbortSignal.timeout(PRUEBA_RED_MS) })).ok
  } catch {
    return false
  }
}

/** Desde dónde no se tira: un campo, la barra de abajo, un diálogo abierto (o su fondo), lo que pide quedar afuera. */
const AFUERA = 'input, textarea, select, [contenteditable], nav, dialog, .gr-floatbar, .gr-ficha__barra, .gr-agr, [data-sin-refrescar]'

/** Al cambiar de pantalla empieza de cero (lo que estaba tirando o cargando era de la otra). */
export function Refrescar() {
  const path = usePathname()
  return <Tiron key={path} activo={refrescaEn(path)} />
}

function Tiron({ activo }: { activo: boolean }) {
  const router = useRouter()
  const [fase, setFase] = useState<Fase>('quieto')
  // ya se pidió lo nuevo (antes de eso, mientras se prueba la red, el moño late pero no hay nada que esperar)
  const [pedido, setPedido] = useState(false)
  const [pendiente, startTransition] = useTransition()
  const faseRef = useRef<Fase>('quieto')
  const desde = useRef(0)
  const caja = useRef<HTMLDivElement>(null)

  const pintar = (tiron: number) => {
    caja.current?.style.setProperty('--tiron', `${tiron}px`)
    caja.current?.style.setProperty('--avance', String(Math.min(1, tiron / UMBRAL)))
  }
  const pasarA = (f: Fase) => {
    faseRef.current = f
    setFase(f)
  }

  useEffect(() => {
    if (!activo) return
    let y0 = 0
    let x0 = 0
    let siguiendo = false
    let decidido = false
    let tiron = 0

    async function actualizar() {
      const red = await hayRed()
      if (faseRef.current !== 'cargando') return
      if (!red) return pasarA('sin-red')
      setPedido(true)
      startTransition(() => router.refresh())
    }

    function empieza(e: TouchEvent) {
      if (e.touches.length !== 1 || window.scrollY > 0 || faseRef.current !== 'quieto') return
      // con zoom, bajar el dedo es para moverse por lo agrandado
      if ((window.visualViewport?.scale ?? 1) > 1.01) return
      const donde = e.target as Element
      if (donde.closest?.(AFUERA) || document.querySelector('dialog[open]')) return
      // dentro de algo que scrollea y no está arriba de todo, el dedo es para eso
      for (let el: Element | null = donde; el && el !== document.body; el = el.parentElement) if (el.scrollTop > 0) return
      y0 = e.touches[0].clientY
      x0 = e.touches[0].clientX
      siguiendo = true
      decidido = false
      tiron = 0
    }
    function mueve(e: TouchEvent) {
      if (!siguiendo) return
      const dy = e.touches[0].clientY - y0
      const dx = e.touches[0].clientX - x0
      if (!decidido) {
        // desde el primer movimiento hacia abajo se lo retiene: si el navegador empieza a mover la página, después ya no
        // deja frenarla (los touchmove siguientes llegan sin poder cancelarse)
        if (dy > 0 && dy >= Math.abs(dx) && e.cancelable) e.preventDefault()
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return
        decidido = true
        // hacia arriba, de costado (un carrusel) o ya con scroll: no es un tirón
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || window.scrollY > 0) {
          siguiendo = false
          return
        }
        pasarA('tirando')
      }
      if (e.cancelable) e.preventDefault()
      const antes = tiron
      tiron = tironDe(dy)
      pintar(tiron)
      // un toquecito al pasar el umbral (en Android; iOS no deja vibrar: ahí el saltito del moño hace de aviso)
      if (antes < UMBRAL && tiron >= UMBRAL) navigator.vibrate?.(8)
      caja.current?.toggleAttribute('data-suelta', tiron >= UMBRAL)
    }
    function termina() {
      if (!siguiendo) return
      siguiendo = false
      if (!decidido) return
      caja.current?.removeAttribute('data-suelta')
      if (tiron < UMBRAL) {
        pintar(0)
        pasarA('quieto')
        return
      }
      pintar(UMBRAL)
      desde.current = Date.now()
      pasarA('cargando')
      void actualizar()
    }
    function cancela() {
      if (!siguiendo) return
      siguiendo = false
      caja.current?.removeAttribute('data-suelta')
      pintar(0)
      if (faseRef.current === 'tirando') pasarA('quieto')
    }

    document.addEventListener('touchstart', empieza, { passive: true })
    document.addEventListener('touchmove', mueve, { passive: false })
    document.addEventListener('touchend', termina)
    document.addEventListener('touchcancel', cancela)
    return () => {
      document.removeEventListener('touchstart', empieza)
      document.removeEventListener('touchmove', mueve)
      document.removeEventListener('touchend', termina)
      document.removeEventListener('touchcancel', cancela)
    }
  }, [activo, router])

  // Al volver a la app después de un rato (la dejó abierta en el juego y se sorteó mientras tanto), lo nuevo llega solo
  useEffect(() => {
    if (!activo) return
    let oculta = 0
    const cambio = () => {
      if (document.visibilityState === 'hidden') {
        oculta = Date.now()
        return
      }
      const fue = oculta
      oculta = 0
      if (!fue || Date.now() - fue < VOLVER_MS) return
      void hayRed().then((red) => {
        if (red && faseRef.current === 'quieto') startTransition(() => router.refresh())
      })
    }
    document.addEventListener('visibilitychange', cambio)
    return () => document.removeEventListener('visibilitychange', cambio)
  }, [activo, router])

  // Llegó lo nuevo (la transición del refresh terminó): "Al día", después de que el moño haya latido un poco
  useEffect(() => {
    if (fase !== 'cargando' || !pedido || pendiente) return
    const t = setTimeout(() => pasarA('listo'), Math.max(0, MINIMO_MS - (Date.now() - desde.current)))
    return () => clearTimeout(t)
  }, [fase, pedido, pendiente])
  // Si tarda demasiado, que no quede latiendo para siempre
  useEffect(() => {
    if (fase !== 'cargando') return
    const t = setTimeout(() => pasarA('error'), TARDA_MS)
    return () => clearTimeout(t)
  }, [fase])
  // "Al día" (o por qué no) un rato, y se va
  useEffect(() => {
    if (fase !== 'listo' && fase !== 'sin-red' && fase !== 'error') return
    const t = setTimeout(() => {
      pintar(0)
      setPedido(false)
      pasarA('quieto')
    }, fase === 'listo' ? LISTO_MS : LISTO_MS * 1.6)
    return () => clearTimeout(t)
  }, [fase])

  if (!activo) return null
  const final = fase === 'listo' ? 'Al día' : fase === 'sin-red' ? 'Sin conexión' : fase === 'error' ? 'No se pudo actualizar' : null
  return (
    <>
      <div ref={caja} aria-hidden className="gr-refrescar" data-fase={fase}>
        {final ? (
          <>
            <Icon name={fase === 'listo' ? 'check' : 'close'} size={18} strokeWidth={2.6} className="text-gr-acento-sobre-tinta" />
            <span>{final}</span>
          </>
        ) : (
          <Mono className="gr-refrescar__mono" />
        )}
      </div>
      <p role="status" className="sr-only">
        {fase === 'cargando' ? 'Actualizando…' : fase === 'listo' ? 'Al día' : final ? `${final}: lo que ves puede no ser lo último` : ''}
      </p>
    </>
  )
}
