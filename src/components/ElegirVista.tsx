import { elegirVistaAction } from '@/app/actions'
import { Icon } from '@/components/ui'
import type { Vista } from '@/lib/vista'

/**
 * Cuadrícula o lista (ver vista.ts): dos botones juntos, en un formulario. La acción guarda la elegida en una cookie (un
 * año, para todas las listas) y la pantalla se vuelve a armar con ella. Anda antes de que cargue la página.
 */
export function ElegirVista({ vista, className = '' }: { vista: Vista; className?: string }) {
  const boton = (v: Vista, icono: 'cuadricula' | 'filas', texto: string) => (
    <button name="vista" value={v} aria-pressed={vista === v} aria-label={texto} title={texto}
            className={`flex size-11 items-center justify-center rounded-full ${vista === v ? 'bg-gr-ink text-gr-bg' : 'text-gr-muted'}`}>
      <Icon name={icono} size={19} strokeWidth={2} />
    </button>
  )
  return (
    <form action={elegirVistaAction} role="group" aria-label="Cómo ver los deseos"
          className={`flex flex-none items-center rounded-full bg-gr-soft p-0.5 ${className}`}>
      {boton('cuadricula', 'cuadricula', 'Ver en cuadrícula')}
      {boton('lista', 'filas', 'Ver en lista')}
    </form>
  )
}
