import { LARGO, recortar } from '@/lib/limites'

// Las categorías de los deseos. Sin base de datos: también lo usan el formulario y la lista del dueño (en el navegador).

/** Las que se sugieren al cargar un deseo. Además, las que el dueño ya escribió (ver categoriasDelDueno). */
export const CATEGORIAS = ['Tecnología', 'Casa', 'Ropa', 'Libros', 'Experiencias', 'Hobbies']

/** Una categoría como la escribió el dueño: sin espacios de más y con su largo máximo; vacía, sin categoría. */
export function limpiarCategoria(c: unknown): string | null {
  if (typeof c !== 'string') return null
  return recortar(c.replace(/\s+/g, ' ').trim(), LARGO.categoria) || null
}
