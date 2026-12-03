'use client'

import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui'

const RECIEN_MS = 2 * 60_000
const claveRecien = (clave: string) => `giftr:recien-visto:${clave}`

/** Que lo que se tapa (ver Tapado) se acaba de pedir ver: al llegar, se destapa solo. */
function anotarRecien(clave: string) {
  try {
    sessionStorage.setItem(claveRecien(clave), String(Date.now()))
  } catch {
    // sin dónde anotarlo, llega tapado y se toca "Revelar"
  }
}
function esRecien(clave: string): boolean {
  try {
    return Date.now() - Number(sessionStorage.getItem(claveRecien(clave)) ?? 0) < RECIEN_MS
  } catch {
    return false
  }
}
function olvidarRecien(clave: string) {
  try {
    sessionStorage.removeItem(claveRecien(clave))
  } catch {
    // ya está
  }
}

/** El formulario con que se pide ver lo tapado por primera vez ("Ver a quién le regalo"): al llegar se destapa solo. */
export function FormParaVer({ clave, action, className, children }: {
  clave: string
  action: (formData: FormData) => Promise<void>
  className?: string
  children: React.ReactNode
}) {
  return <form action={action} onSubmit={() => anotarRecien(clave)} className={className}>{children}</form>
}

/**
 * Algo que no tiene que ver cualquiera que mire la pantalla (a quién le regalás en el amigo invisible): cada vez que se
 * entra está tapado, borroso y con tinta invisible encima (puntitos que flotan y titilan), y "Revelar" lo destapa: la
 * tinta se dispersa desde donde tocaste y lo de abajo se aclara. También se tapa solo al salir de la app (el celu
 * bloqueado, otra app), así al volver a abrirlo no queda a la vista. Recién pedido (con FormParaVer, la misma `clave`),
 * llega tapado y se destapa solo. Sin JS se ve como antes (destapado).
 */
export function Tapado({ que, clave, children }: { que: string; clave: string; children: React.ReactNode }) {
  const [tapado, setTapado] = useState(true)
  const lienzo = useRef<HTMLCanvasElement>(null)
  const tinta = useRef<ReturnType<typeof tintaInvisible>>(null)
  const revelar = useRef<HTMLButtonElement>(null)
  const contenido = useRef<HTMLDivElement>(null)
  const foco = useRef<'revelar' | 'contenido' | null>(null)

  useEffect(() => {
    const c = lienzo.current
    if (!c) return
    const t = tintaInvisible(c)
    tinta.current = t
    return () => {
      t?.parar()
      tinta.current = null
    }
  }, [])

  // recién pedido: se ve la tinta un momento y se disuelve sola (se olvida al hacerlo: volver a entrar lo tapa)
  useEffect(() => {
    if (!esRecien(clave)) return
    const reloj = setTimeout(() => {
      olvidarRecien(clave)
      tinta.current?.revelar()
      setTapado(false)
    }, 450)
    return () => clearTimeout(reloj)
  }, [clave])

  // al salir de la app (bloquear el celu, cambiar de app) se tapa, sin animación: al volver ya está tapado
  useEffect(() => {
    const tapar = () => {
      setTapado(true)
      tinta.current?.tapar(false)
    }
    const alOcultarse = () => {
      if (document.visibilityState === 'hidden') tapar()
    }
    document.addEventListener('visibilitychange', alOcultarse)
    window.addEventListener('pagehide', tapar)
    return () => {
      document.removeEventListener('visibilitychange', alOcultarse)
      window.removeEventListener('pagehide', tapar)
    }
  }, [])

  useEffect(() => {
    if (foco.current === 'revelar') revelar.current?.focus()
    if (foco.current === 'contenido') contenido.current?.focus()
    foco.current = null
  }, [tapado])

  return (
    <div className="gr-tapado" data-tapado={tapado ? '' : undefined}>
      <noscript><style>{'.gr-tapado__contenido{filter:none!important;opacity:1!important;transform:none!important}.gr-tapado__tinta,.gr-tapado__velo{display:none!important}'}</style></noscript>
      <div ref={contenido} tabIndex={-1} className="gr-tapado__contenido" inert={tapado} aria-hidden={tapado || undefined}>
        {children}
      </div>
      <canvas ref={lienzo} aria-hidden className="gr-tapado__tinta" />
      <button ref={revelar} type="button" className="gr-tapado__velo" tabIndex={tapado ? 0 : -1} aria-hidden={!tapado || undefined}
              aria-label={`Revelar ${que}`}
              onClick={(e) => {
                if (!tapado) return
                const r = lienzo.current?.getBoundingClientRect()
                // con el teclado (sin dónde tocó) se dispersa desde el medio
                const tocado = e.detail > 0 && r
                tinta.current?.revelar(tocado ? e.clientX - r.left : undefined, tocado ? e.clientY - r.top : undefined)
                foco.current = 'contenido'
                setTapado(false)
              }}
              onPointerMove={(e) => {
                const r = lienzo.current?.getBoundingClientRect()
                if (r) tinta.current?.dedo(e.clientX - r.left, e.clientY - r.top)
              }}
              onPointerLeave={() => tinta.current?.dedo(null)}>
        <span className="gr-tapado__boton"><Icon name="eye" size={19} strokeWidth={2.2} />Revelar</span>
        <span className="gr-tapado__pista">Fijate que nadie esté mirando</span>
      </button>
      {/* siempre está (tapado, escondido): así revelar no cambia el alto */}
      <button type="button" className="gr-tapado__tapar" aria-label={`Tapar ${que}`} tabIndex={tapado ? -1 : 0}
              aria-hidden={tapado || undefined}
              onClick={() => {
                if (tapado) return
                tinta.current?.tapar(true)
                foco.current = 'revelar'
                setTapado(true)
              }}>
        <Icon name="antifaz" size={16} />Tapar
      </button>
    </div>
  )
}

type Particula = { x: number; y: number; vx: number; vy: number; r: number; a: number; fase: number; ritmo: number; demora: number }

/**
 * La tinta invisible, en un canvas: puntitos que derivan siguiendo una corriente suave (cambia con el tiempo, así forman
 * remolinos y nubes que se mueven), titilan cada uno a su ritmo y se corren del dedo. Al revelar salen despedidos desde
 * donde se tocó y se apagan en una onda que se aleja de ahí. Del color del texto del lienzo. Solo se anima mientras se ve
 * (en pantalla y con la app abierta); con "reducir movimiento", queda quieta y revelar la saca de una.
 */
function tintaInvisible(lienzo: HTMLCanvasElement) {
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  const quieta = matchMedia('(prefers-reduced-motion: reduce)').matches
  let [w, h, dpr] = [0, 0, 1]
  let ps: Particula[] = []
  let color = '#fff'
  let modo: 'tapada' | 'revelando' | 'revelada' | 'tapando' = 'tapada'
  let desde = 0
  let dedo: { x: number; y: number } | null = null
  let [cuadroPedido, anterior, enPantalla] = [0, 0, true]

  const nueva = (): Particula => ({
    x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0,
    // muchos chiquitos y pocos más grandes
    r: 0.45 + Math.random() ** 3 * 1.25, a: 0.3 + Math.random() * 0.7,
    fase: Math.random() * Math.PI * 2, ritmo: 1.2 + Math.random() * 3.8, demora: Math.random() * 0.35,
  })
  const medir = () => {
    const r = lienzo.getBoundingClientRect()
    if (!r.width || !r.height) return
    dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    ;[w, h] = [r.width, r.height]
    lienzo.width = Math.round(w * dpr)
    lienzo.height = Math.round(h * dpr)
    color = getComputedStyle(lienzo).color
    // revelando, siguen las que están volando
    if (modo !== 'revelando') ps = llenar()
  }
  const llenar = () => Array.from({ length: Math.round(Math.min(2400, Math.max(300, (w * h) / 34))) }, nueva)

  const dibujar = (ahora: number, dt: number) => {
    const t = ahora / 1000
    const pasado = (ahora - desde) / 1000
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = color
    // revelando, la corriente tira menos: así el empujón de la explosión dura
    const k = 1 - Math.exp(-dt * (modo === 'revelando' ? 0.9 : 2.4))
    let quedan = false
    for (const p of ps) {
      if (!quieta) {
        const ang = Math.sin(p.x * 0.011 + t * 0.32) * 1.7 + Math.cos(p.y * 0.014 - t * 0.27) * 1.7
        p.vx += (Math.cos(ang) * 9 - p.vx) * k + (Math.random() - 0.5) * 40 * dt
        p.vy += (Math.sin(ang) * 9 - p.vy) * k + (Math.random() - 0.5) * 40 * dt
        if (dedo && modo === 'tapada') {
          const [dx, dy] = [p.x - dedo.x, p.y - dedo.y]
          const d = Math.hypot(dx, dy)
          if (d < 64 && d > 0.1) {
            const f = (1 - d / 64) * 1100 * dt
            p.vx += (dx / d) * f
            p.vy += (dy / d) * f
          }
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        if (modo !== 'revelando') {
          if (p.x < -2) p.x += w + 4
          else if (p.x > w + 2) p.x -= w + 4
          if (p.y < -2) p.y += h + 4
          else if (p.y > h + 2) p.y -= h + 4
        }
      }
      // titila, y unas nubes más claras y más oscuras que se mueven despacio
      const brillo = 0.5 + 0.5 * Math.sin(t * p.ritmo + p.fase)
      const nube = 0.62 + 0.38 * Math.sin(p.x * 0.024 + t * 0.7) * Math.cos(p.y * 0.031 - t * 0.55)
      let a = p.a * (0.18 + 0.82 * brillo * brillo) * nube
      if (modo === 'revelando') {
        const f = Math.min(1, Math.max(0, (pasado - p.demora * 0.6) / 0.7))
        a *= (1 - f) ** 2
        if (f < 1) quedan = true
      } else if (modo === 'tapando') {
        a *= Math.min(1, Math.max(0, (pasado - p.demora) / 0.55))
      }
      if (a < 0.02) continue
      ctx.globalAlpha = a
      ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2)
    }
    ctx.globalAlpha = 1
    if (modo === 'revelando' && !quedan) {
      modo = 'revelada'
      ctx.clearRect(0, 0, w, h)
    }
    if (modo === 'tapando' && pasado > 1) modo = 'tapada'
  }

  const cuadro = (ahora: number) => {
    cuadroPedido = 0
    const dt = anterior ? Math.min(0.05, (ahora - anterior) / 1000) : 1 / 60
    anterior = ahora
    dibujar(ahora, dt)
    seguir()
  }
  const seguir = () => {
    if (cuadroPedido || modo === 'revelada' || quieta || !enPantalla || document.visibilityState === 'hidden') {
      if (!cuadroPedido) anterior = 0
      return
    }
    cuadroPedido = requestAnimationFrame(cuadro)
  }
  const unaVez = () => {
    if (modo === 'revelada') ctx.clearRect(0, 0, lienzo.width, lienzo.height)
    else dibujar(performance.now(), 0)
  }

  medir()
  unaVez()
  seguir()
  const alCambiarTamano = new ResizeObserver(() => {
    medir()
    unaVez()
  })
  alCambiarTamano.observe(lienzo)
  const alVerse = new IntersectionObserver(([e]) => {
    enPantalla = e.isIntersecting
    seguir()
  })
  alVerse.observe(lienzo)
  const alVolver = () => seguir()
  document.addEventListener('visibilitychange', alVolver)

  return {
    /** Dispersa la tinta desde (x, y) (en el lienzo; sin, desde el medio). */
    revelar(x = w / 2, y = h / 2) {
      if (quieta) {
        modo = 'revelada'
        unaVez()
        return
      }
      const lejos = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) || 1
      for (const p of ps) {
        const [dx, dy] = [p.x - x, p.y - y]
        const d = Math.hypot(dx, dy) || 1
        const fuerza = (90 + 360 * (1 - d / lejos)) * (0.55 + Math.random() * 0.9)
        p.vx += (dx / d) * fuerza
        p.vy += (dy / d) * fuerza - 30
        // se apaga en una onda que sale de donde tocaste
        p.demora = (d / lejos) * 0.55 + Math.random() * 0.12
      }
      modo = 'revelando'
      desde = performance.now()
      seguir()
    },
    /** Vuelve a poner la tinta: aparece de a poco, o de una (al salir de la app). */
    tapar(animada: boolean) {
      ps = llenar()
      color = getComputedStyle(lienzo).color
      modo = animada && !quieta ? 'tapando' : 'tapada'
      desde = performance.now()
      unaVez()
      seguir()
    },
    /** Dónde está el dedo (o el mouse) arriba de la tinta: los puntitos se le corren. */
    dedo(x: number | null, y?: number) {
      dedo = x === null || y === undefined ? null : { x, y }
    },
    parar() {
      cancelAnimationFrame(cuadroPedido)
      alCambiarTamano.disconnect()
      alVerse.disconnect()
      document.removeEventListener('visibilitychange', alVolver)
    },
  }
}
