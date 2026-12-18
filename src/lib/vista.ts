// Cómo se ven los deseos de una lista: en cuadrícula (fotos grandes, de a dos o más por fila) o en lista (un renglón por
// deseo, con la foto chiquita, agrupados por categoría). La elige cada uno (ver ElegirVista) y se acuerda en una cookie,
// para todas las listas: la suya y las de los demás.

export const VISTA_COOKIE = 'giftr_vista'
export type Vista = 'cuadricula' | 'lista'

/** La de la cookie; si no eligió (o vale otra cosa), cuadrícula, como siempre. */
export const leerVista = (v: string | undefined): Vista => (v === 'lista' ? 'lista' : 'cuadricula')
