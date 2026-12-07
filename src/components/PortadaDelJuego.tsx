'use client'

import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui'
import { achicarFoto } from '@/lib/achicar-foto'

const AVISOS = {
  error: 'No pudimos subir esa foto. Probá con otra.',
  muchas: 'Ya subiste muchas fotos hoy. Probá mañana.',
  esperar: 'Esperá que termine de subir la foto.',
} as const

/**
 * La foto de portada de un amigo invisible, al armarlo y en Editar: la del grupo, la oficina o la familia. Se elige de la
 * galería o se saca en el momento y se sube como la de un deseo (/api/deseo/foto); viaja en el campo "foto" y se guarda
 * con el formulario (vacío: sin foto). Mientras sube, el formulario espera (si no, se guardaba sin ella). Lo último que se
 * hizo gana: si mientras sube se elige otra o se quita, la que llega tarde no la pisa.
 */
export function PortadaDelJuego({ inicial }: { inicial: string | null }) {
  const raiz = useRef<HTMLDivElement>(null)
  const elegir = useRef<HTMLInputElement>(null)
  const ultima = useRef(0)
  const [foto, setFoto] = useState(inicial)
  const [subiendo, setSubiendo] = useState(false)
  const [aviso, setAviso] = useState<keyof typeof AVISOS | null>(null)

  async function subir(archivo: File | undefined) {
    if (!archivo) return
    const esta = ++ultima.current
    setAviso(null)
    setSubiendo(true)
    let error: keyof typeof AVISOS | null = 'error'
    let url: string | null = null
    try {
      const r = await fetch('/api/deseo/foto', { method: 'POST', body: await achicarFoto(archivo, 1200), headers: { 'content-type': 'image/jpeg' } })
      if (r.ok) {
        url = (await r.json()).url ?? null
        error = url ? null : 'error'
      } else if (r.status === 429) error = 'muchas'
    } catch {
      error = 'error'
    }
    if (esta !== ultima.current) return
    setSubiendo(false)
    setAviso(error)
    if (url) setFoto(url)
  }

  function quitar() {
    ultima.current++
    setSubiendo(false)
    setAviso(null)
    setFoto(null)
  }

  // mientras sube, "Guardar" espera: lo frena antes de que llegue a React (fase de captura) y avisa por qué
  useEffect(() => {
    if (!subiendo) return
    const form = raiz.current?.closest('form')
    const frenar = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
      setAviso('esperar')
    }
    form?.addEventListener('submit', frenar, true)
    return () => form?.removeEventListener('submit', frenar, true)
  }, [subiendo])

  return (
    <div ref={raiz} id="portada" className="flex scroll-mt-6 flex-col gap-1.5">
      <span className="gr-label">Foto de portada (si querés)</span>
      <input type="hidden" name="foto" value={foto ?? ''} />
      <input ref={elegir} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden
             onChange={(e) => { void subir(e.target.files?.[0]); e.target.value = '' }} />
      {foto ? (
        <div className={`relative aspect-[2/1] overflow-hidden rounded-gr-lg bg-gr-soft ${subiendo ? 'animate-pulse' : ''}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- foto subida, ya achicada */}
          <img src={foto} alt="La portada del amigo invisible" decoding="async" className="size-full object-cover" />
          <div className="absolute right-2.5 bottom-2.5 flex gap-2">
            <button type="button" onClick={() => elegir.current?.click()} disabled={subiendo}
                    className="gr-btn gr-btn--sm gap-1.5 px-3.5 shadow-card">
              <Icon name="camera" size={16} />Cambiar
            </button>
            <button type="button" onClick={quitar} className="gr-btn gr-btn--sm px-3.5 shadow-card">Quitar</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => elegir.current?.click()} disabled={subiendo}
                className={`flex aspect-[2/1] flex-col items-center justify-center gap-1.5 rounded-gr-lg border-2 border-dashed border-gr-line bg-gr-surface px-6 text-center ${subiendo ? 'animate-pulse' : ''}`}>
          <Icon name="camera" size={26} />
          <span className="text-[15px] font-semibold">Agregar una foto</span>
          <span className="text-[13px] leading-snug text-gr-muted">La del grupo, la oficina o la familia. La ven los que juegan y quien abra el link para sumarse.</span>
        </button>
      )}
      <p role="status" className={subiendo ? 'text-[13px] font-semibold text-gr-muted' : 'sr-only'}>{subiendo ? 'Subiendo la foto…' : ''}</p>
      {aviso && <p role="alert" className="text-sm font-semibold">{AVISOS[aviso]}</p>}
    </div>
  )
}
