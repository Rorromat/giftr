'use client'

import { useEffect, useId, useRef } from 'react'
import { useFormStatus } from 'react-dom'
import { BotonEnviar } from '@/components/BotonEnviar'

/**
 * Para lo que no se deshace con un toque (salir del grupo, cambiar un link, cancelar un regalo, sortear): el primero abre
 * un cartel en el medio de la pantalla con lo que pasa y el botón de verdad. Antes era un details que se abría abajo y,
 * al final de la pantalla, quedaba fuera de la vista: parecía que tocar no hacía nada.
 *
 * Antes de que cargue la página también abre: commandfor/command (lo hace el navegador, sin JavaScript); cuando ya cargó,
 * lo abre el onClick, que cancela el command para que no se abra dos veces. Un navegador viejo, sin command, espera a
 * que cargue.
 *
 * Al terminar la acción el cartel se cierra solo (ver CerrarAlTerminar): si la pantalla sigue (cambiar el link, deshacer)
 * no queda abierto preguntando lo mismo, como si no hubiera pasado nada.
 */
export function Confirmar({ resumen, titulo, boton, pendiente, action, ocultos, children, icono, abrir = 'link', className = '' }: {
  /** lo que dice el que abre */
  resumen: string
  /** arriba del cartel; si no, "¿{resumen}?" */
  titulo?: string
  /** lo que dice el botón de verdad */
  boton: string
  /** lo que dice el botón de verdad mientras corre */
  pendiente?: string
  action: (formData: FormData) => Promise<void>
  ocultos: Record<string, string>
  children: React.ReactNode
  /** un emoji arriba del título */
  icono?: string
  /** cómo se ve el que abre: un link subrayado (lo de siempre) o un botón grande */
  abrir?: 'link' | 'primario' | 'boton'
  className?: string
}) {
  const id = useId()
  const dialogo = useRef<HTMLDialogElement>(null)
  const tituloId = `${id}-titulo`
  const estilo = abrir === 'link'
    ? 'flex min-h-11 items-center text-left text-sm font-semibold underline underline-offset-4'
    : `${abrir === 'primario' ? 'gr-btn-primary' : 'gr-btn'} h-14 w-full text-[17px]`
  return (
    <div className={`flex flex-col ${className}`}>
      <button type="button" className={estilo} {...{ commandfor: id, command: 'show-modal' }}
              onClick={(e) => { e.preventDefault(); dialogo.current?.showModal() }}>
        {resumen}
      </button>
      {/* data-sin-refrescar: tirar para abajo acá no actualiza la pantalla de atrás */}
      <dialog ref={dialogo} id={id} aria-labelledby={tituloId} data-sin-refrescar
              className="m-auto w-[min(26rem,calc(100%-24px))] rounded-gr-xl bg-gr-bg p-5 text-left text-gr-ink shadow-float backdrop:bg-gr-ink/60">
        <form action={action} className="flex flex-col gap-3">
          {Object.entries(ocultos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          {icono && <span aria-hidden className="mx-auto text-4xl">{icono}</span>}
          <h2 id={tituloId} className="text-center text-[22px] leading-tight font-semibold [overflow-wrap:anywhere]">{titulo ?? `¿${resumen}?`}</h2>
          <div className="flex flex-col gap-2 text-[15px] leading-snug text-gr-muted">{children}</div>
          <BotonEnviar pendiente={pendiente} className="gr-btn-primary mt-1 h-12 w-full">{boton}</BotonEnviar>
          <button type="button" className="gr-btn h-12 w-full" {...{ commandfor: id, command: 'close' }}
                  onClick={(e) => { e.preventDefault(); dialogo.current?.close() }}>
            Cancelar
          </button>
          <CerrarAlTerminar dialogo={dialogo} />
        </form>
      </dialog>
    </div>
  )
}

/** Cuando la acción termina (pending pasa de true a false), cierra el cartel. Si la acción lleva a otra pantalla, ya no está. */
function CerrarAlTerminar({ dialogo }: { dialogo: React.RefObject<HTMLDialogElement | null> }) {
  const { pending } = useFormStatus()
  const estaba = useRef(false)
  useEffect(() => {
    if (estaba.current && !pending) dialogo.current?.close()
    estaba.current = pending
  }, [pending, dialogo])
  return null
}
