'use client'

import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'
import { ordenarDeseosAction } from '@/app/actions'
import { Arte, Icon, PriorityTag, type Prioridad } from '@/components/ui'
import { paraBuscar } from '@/lib/buscar'
import { limpiarCategoria } from '@/lib/categorias'
import { LARGO } from '@/lib/limites'

/** Lo que hace falta de un deseo para su renglón. */
export type FilaDelDueno = { id: string; titulo: string; fotoUrl: string | null; precio: string | null; prioridad: Prioridad; categoria: string | null }

type Grupo = { categoria: string | null; ids: string[] }

const SIN_CATEGORIA = 'Sin categoría'

/** Los deseos por categoría, en el orden en que vienen (el de la lista); los que no tienen, al final. */
function agrupar(filas: FilaDelDueno[]): Grupo[] {
  const grupos = new Map<string | null, string[]>()
  for (const f of filas) grupos.set(f.categoria, [...(grupos.get(f.categoria) ?? []), f.id])
  return [...grupos].map(([categoria, ids]) => ({ categoria, ids })).sort((a, b) => Number(a.categoria === null) - Number(b.categoria === null))
}

/** Saca el deseo de donde está y lo pone en el grupo g, en el lugar i (contado sin él). */
function mover(grupos: Grupo[], id: string, g: number, i: number): Grupo[] {
  const sin = grupos.map((x) => ({ ...x, ids: x.ids.filter((y) => y !== id) }))
  sin[g] = { ...sin[g], ids: [...sin[g].ids.slice(0, i), id, ...sin[g].ids.slice(i)] }
  return sin
}

const firmaDe = (grupos: Grupo[]) => grupos.map((g) => `${g.categoria ?? ''}:${g.ids.join(',')}`).join('|')

/**
 * Los deseos del dueño en lista: un renglón por deseo, con la foto chiquita, agrupados por categoría (ver vista.ts). Con
 * "Ordenar", cada renglón tiene su manija: arrastrándola (con el dedo o el mouse) se lo sube, se lo baja o se lo pasa a
 * otra categoría, y "Nueva categoría" suma una vacía para soltarle deseos. Con el teclado, la manija los mueve con las
 * flechas. Cada cambio se guarda solo (ver ordenarDeseos), y es el orden en que lo ven los que regalan.
 * listId: la lista (la personal o una en común). agregado: el recién agregado, con "Nuevo".
 */
export function ListaDelDueno({ listId, filas, agregado }: { listId: string; filas: FilaDelDueno[]; agregado?: string }) {
  const porId = new Map(filas.map((f) => [f.id, f]))
  const [grupos, setGrupos] = useState(() => agrupar(filas))
  const [ordenando, setOrdenando] = useState(false)
  const [arrastrado, setArrastrado] = useState<string | null>(null)
  const [aviso, setAviso] = useState('')
  const [guardando, empezar] = useTransition()
  const [nueva, setNueva] = useState<string | null>(null)

  // lo que llega del servidor (después de guardar, o de otro cambio): manda, salvo en medio de un arrastre. Las categorías
  // vacías recién creadas se quedan (no tienen deseos, el servidor no las conoce)
  const firmaServidor = firmaDe(agrupar(filas))
  const [ultimaFirma, setUltimaFirma] = useState(firmaServidor)
  if (firmaServidor !== ultimaFirma && !arrastrado) {
    setUltimaFirma(firmaServidor)
    const vacias = grupos.filter((g) => !g.ids.length)
    setGrupos([...agrupar(filas), ...vacias].sort((a, b) => Number(a.categoria === null) - Number(b.categoria === null)))
  }

  const guardar = (nuevos: Grupo[]) => {
    const conDeseos = nuevos.filter((g) => g.ids.length)
    empezar(async () => { await ordenarDeseosAction(listId, JSON.stringify(conDeseos)) })
  }

  const contar = (nuevos: Grupo[], id: string) => {
    const g = nuevos.find((x) => x.ids.includes(id))
    if (!g) return
    setAviso(`${porId.get(id)?.titulo ?? 'El deseo'}: ${g.ids.indexOf(id) + 1} de ${g.ids.length} en ${g.categoria ?? SIN_CATEGORIA}`)
  }

  // ---- arrastrar con la manija (pointer events: anda igual con el dedo y con el mouse, y la manija no scrollea)
  const raiz = useRef<HTMLDivElement>(null)
  const inicio = useRef<string>('')

  /** Dónde caería con el puntero en y: la categoría que está debajo (o la más cercana) y el lugar entre sus renglones. */
  function destino(y: number, id: string): [number, number] | null {
    const secciones = [...(raiz.current?.querySelectorAll<HTMLElement>('[data-grupo]') ?? [])]
    if (!secciones.length) return null
    let g = 0
    let mejor = Infinity
    secciones.forEach((s, n) => {
      const r = s.getBoundingClientRect()
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
      if (d < mejor) { mejor = d; g = n }
    })
    const renglones = [...secciones[g].querySelectorAll<HTMLElement>('[data-deseo]')].filter((r) => r.dataset.deseo !== id)
    const i = renglones.filter((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 < y }).length
    return [Number(secciones[g].dataset.grupo), i]
  }

  // mientras arrastra, el puntero se escucha en toda la ventana: el renglón se vuelve a montar al pasar a otra categoría
  // (y con él la manija que se tocó), así que no se puede depender de sus eventos
  const actuales = useRef(grupos)
  useLayoutEffect(() => { actuales.current = grupos })
  useEffect(() => {
    if (!arrastrado) return
    const id = arrastrado
    const alMover = (e: PointerEvent) => {
      e.preventDefault()
      // cerca de los bordes de la pantalla, la pantalla se corre sola
      if (e.clientY < 80) window.scrollBy(0, -12)
      else if (e.clientY > window.innerHeight - 80) window.scrollBy(0, 12)
      const d = destino(e.clientY, id)
      if (!d) return
      setGrupos((gs) => {
        const nuevos = mover(gs, id, d[0], d[1])
        return firmaDe(nuevos) === firmaDe(gs) ? gs : nuevos
      })
    }
    const soltar = () => {
      setArrastrado(null)
      const finales = actuales.current
      if (firmaDe(finales) !== inicio.current) {
        guardar(finales)
        contar(finales, id)
      }
    }
    window.addEventListener('pointermove', alMover, { passive: false })
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', soltar)
    return () => {
      window.removeEventListener('pointermove', alMover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', soltar)
    }
    // guardar y contar no cambian nada que importe acá; con ellos, el efecto se rearmaría a cada render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrastrado])

  // con las flechas: uno más arriba o más abajo; en la punta de una categoría, pasa a la de al lado
  const tecla = useRef<ReturnType<typeof setTimeout> | null>(null)
  function alTeclear(e: React.KeyboardEvent, id: string) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const g = grupos.findIndex((x) => x.ids.includes(id))
    const i = grupos[g].ids.indexOf(id)
    let destinoG = g
    let destinoI = i
    if (e.key === 'ArrowUp') {
      if (i > 0) destinoI = i - 1
      else if (g > 0) { destinoG = g - 1; destinoI = grupos[g - 1].ids.length }
      else return
    } else if (i < grupos[g].ids.length - 1) destinoI = i + 1
    else if (g < grupos.length - 1) { destinoG = g + 1; destinoI = 0 }
    else return
    const nuevos = mover(grupos, id, destinoG, destinoI)
    setGrupos(nuevos)
    contar(nuevos, id)
    // varias flechas seguidas se guardan de una vez
    if (tecla.current) clearTimeout(tecla.current)
    tecla.current = setTimeout(() => guardar(nuevos), 700)
  }
  // que la manija siga con el foco después de moverse (React la vuelve a montar si cambia de categoría)
  const enfocar = useRef<string | null>(null)
  useEffect(() => {
    if (!enfocar.current) return
    raiz.current?.querySelector<HTMLElement>(`[data-manija="${enfocar.current}"]`)?.focus()
  })

  function crearCategoria(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const nombre = limpiarCategoria(nueva)
    setNueva(null)
    if (!nombre || grupos.some((g) => g.categoria?.toLocaleLowerCase('es') === nombre.toLocaleLowerCase('es'))) return
    // antes de "Sin categoría", que va siempre al final
    const sin = grupos.findIndex((g) => g.categoria === null)
    setGrupos(sin < 0 ? [...grupos, { categoria: nombre, ids: [] }] : [...grupos.slice(0, sin), { categoria: nombre, ids: [] }, ...grupos.slice(sin)])
    setAviso(`Categoría «${nombre}»: arrastrá deseos hasta ahí`)
  }

  return (
    <div ref={raiz} className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {ordenando && (guardando ? <span className="text-[13px] text-gr-muted">Guardando…</span> : null)}
        {ordenando && (
          <button type="button" onClick={() => setNueva('')} className="gr-btn gr-btn--sm gap-1.5">
            <Icon name="plus" size={15} strokeWidth={2.4} />Nueva categoría
          </button>
        )}
        <button type="button" aria-pressed={ordenando} onClick={() => { setOrdenando(!ordenando); setNueva(null) }}
                className={`gr-btn--sm ${ordenando ? 'gr-btn-primary' : 'gr-btn'} gap-1.5`}>
          {ordenando ? 'Listo' : <><Icon name="manija" size={16} strokeWidth={2.2} />Ordenar</>}
        </button>
      </div>
      {ordenando && (
        <p className="-mt-2 text-[13px] leading-snug text-gr-muted">
          Arrastrá cada deseo de la manija para subirlo, bajarlo o pasarlo a otra categoría. Así lo ven los que te regalan.
        </p>
      )}
      {nueva !== null && (
        <form onSubmit={crearCategoria} className="flex gap-2">
          <input value={nueva} onChange={(e) => setNueva(e.target.value)} maxLength={LARGO.categoria} autoFocus required
                 placeholder="Por ejemplo: Cocina, Viajes" aria-label="Nombre de la categoría nueva" className="gr-input min-w-0 flex-1" />
          <button className="gr-btn-primary gr-btn--sm flex-none">Crear</button>
          <button type="button" onClick={() => setNueva(null)} className="gr-btn gr-btn--sm flex-none">Cancelar</button>
        </form>
      )}

      {grupos.map((g, n) => (
        <section key={g.categoria ?? ''} data-grupo={n} data-buscar-grupo className="flex flex-col gap-2">
          <h3 className="gr-label">{g.categoria ?? SIN_CATEGORIA}</h3>
          <ul className="flex flex-col gap-2">
            {g.ids.map((id) => {
              const f = porId.get(id)
              if (!f) return null
              const moviendo = arrastrado === id
              return (
                <li key={id} id={`d-${id}`} data-deseo={id} data-buscar={paraBuscar(`${f.titulo} ${f.categoria ?? ''}`)}
                    className={`gr-card relative flex scroll-mt-24 items-center gap-3 p-2 pr-2.5 ${moviendo ? 'z-10 scale-[1.02] shadow-float ring-2 ring-gr-ink' : ''}`}>
                  <Arte src={f.fotoUrl} titulo={f.titulo} className="w-14 flex-none" />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    {ordenando
                      ? <span className="text-[15px] leading-tight font-bold [overflow-wrap:anywhere]">{f.titulo}</span>
                      : (
                        <Link href={`/deseo/${id}`} className="text-[15px] leading-tight font-bold [overflow-wrap:anywhere] after:absolute after:inset-0">
                          {f.titulo}
                        </Link>
                      )}
                    <span className="flex flex-wrap items-center gap-1.5">
                      {f.precio && <span className="text-[13px] text-gr-muted tabular-nums">{f.precio}</span>}
                      <PriorityTag prioridad={f.prioridad} className="h-6 px-2 shadow-none" />
                      {id === agregado && <span className="rounded-full bg-gr-acento px-2 py-0.5 text-[11px] font-extrabold text-gr-on-acento">Nuevo</span>}
                    </span>
                  </span>
                  {ordenando
                    ? (
                      <button type="button" data-manija={id} aria-label={`Mover ${f.titulo}`} aria-describedby="como-ordenar"
                              onPointerDown={(e) => {
                                e.preventDefault()
                                inicio.current = firmaDe(grupos)
                                setArrastrado(id)
                              }}
                              onKeyDown={(e) => { enfocar.current = id; alTeclear(e, id) }}
                              className="flex size-11 flex-none cursor-grab touch-none items-center justify-center rounded-full text-gr-muted active:cursor-grabbing">
                        <Icon name="manija" size={22} strokeWidth={2.2} />
                      </button>
                    )
                    : <Icon name="chevron" size={18} className="flex-none text-gr-muted" />}
                </li>
              )
            })}
            {/* una categoría sin deseos (recién creada, o vaciada arrastrando): ahí se sueltan */}
            {!g.ids.length && (
              <li className="flex min-h-14 items-center justify-center rounded-gr-md border-2 border-dashed border-gr-line-strong px-3 text-center text-[13px] text-gr-muted">
                Soltá acá un deseo para esta categoría
              </li>
            )}
          </ul>
        </section>
      ))}
      <p id="como-ordenar" hidden>Con las flechas de arriba y abajo se mueve; en la punta de una categoría pasa a la de al lado.</p>
      <p role="status" aria-live="polite" className="sr-only">{aviso}</p>
    </div>
  )
}
