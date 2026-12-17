'use client'

import { useRef } from 'react'
import { sortearAction } from '@/app/actions'
import { BotonEnviar } from '@/components/BotonEnviar'

/**
 * "Sortear" (o "Volver a sortear"): el botón abre la confirmación en un cartel en el medio de la pantalla, con lo que pasa
 * y el botón de verdad. Antes era un details que se abría abajo del botón y, al final de la pantalla, quedaba fuera de
 * la vista: parecía que tocar no hacía nada. igual: el que organiza ya vio que alguno se daría cuenta de quién le regala
 * (ver seDeduce) y sortea igual.
 */
export function ConfirmarSorteo({ id, abrir, titulo, boton, primario, igual, children }: {
  id: string
  /** lo que dice el botón que abre */
  abrir: string
  titulo: string
  /** lo que dice el botón de verdad */
  boton: string
  primario: boolean
  igual: boolean
  children: React.ReactNode
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" onClick={() => dialogo.current?.showModal()}
              className={`${primario ? 'gr-btn-primary' : 'gr-btn'} h-14 w-full text-[17px]`}>
        {abrir}
      </button>
      {/* data-sin-refrescar: tirar para abajo acá no actualiza la pantalla de atrás */}
      <dialog ref={dialogo} aria-labelledby="sortear-titulo" data-sin-refrescar
              className="m-auto w-[min(26rem,calc(100%-24px))] rounded-gr-xl bg-gr-bg p-5 text-gr-ink shadow-float backdrop:bg-gr-ink/60">
        <form action={sortearAction} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={id} />
          {igual && <input type="hidden" name="igual" value="1" />}
          <span aria-hidden className="mx-auto text-4xl">🎲</span>
          <h2 id="sortear-titulo" className="text-center text-[22px] leading-tight font-semibold">{titulo}</h2>
          <div className="flex flex-col gap-2 text-[15px] leading-snug text-gr-muted">{children}</div>
          <BotonEnviar pendiente="Sorteando…" className="gr-btn-primary mt-1 h-12 w-full">{boton}</BotonEnviar>
          <button type="button" onClick={() => dialogo.current?.close()} className="gr-btn h-12 w-full">Cancelar</button>
        </form>
      </dialog>
    </>
  )
}
