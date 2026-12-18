import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { items, lists } from '@/db/schema'
import type { Db } from '@/db/types'
import { esDuenoSql, esUuid } from '@/lib/groups'
import { CATEGORIAS, limpiarCategoria } from '@/lib/categorias'

// El orden de los deseos de una lista, el que arma el dueño arrastrándolos (ver ListaDelDueno): arriba, abajo y de una
// categoría a otra. Lo ven igual los que regalan (en la grilla y en el modo lista).

/**
 * Cómo van los deseos de una lista: como los dejó el dueño y, los que nunca ordenó o agregó después, al final por fecha de
 * carga (así, mientras no ordene nada, queda como siempre: del primero que cargó al último).
 */
export const ORDEN_DE_LISTA = [sql`${items.orden} asc nulls last`, asc(items.createdAt)]

/**
 * Las categorías que ya usa el dueño en sus listas (la suya y las que arma con otros), para elegirlas de nuevo al cargar
 * un deseo, después de las sugeridas. Sin repetir: "casa" y "Casa" son la misma (queda la primera).
 */
export async function categoriasDelDueno(db: Db, userId: string): Promise<string[]> {
  if (!esUuid(userId)) return []
  const filas = await db.selectDistinct({ categoria: items.categoria }).from(items).innerJoin(lists, eq(lists.id, items.listId))
    .where(and(esDuenoSql(db, userId), isNotNull(items.categoria), isNull(items.borradoAt)))
    .orderBy(items.categoria)
  const vistas = new Set(CATEGORIAS.map((c) => c.toLocaleLowerCase('es')))
  const propias: string[] = []
  for (const { categoria } of filas) {
    const clave = categoria!.toLocaleLowerCase('es')
    if (vistas.has(clave)) continue
    vistas.add(clave)
    propias.push(categoria!)
  }
  return propias
}

/** Una categoría de la lista, con sus deseos en el orden en que quedaron. */
export type GrupoOrdenado = { categoria: string | null; ids: string[] }

/** Lo que manda la pantalla al soltar un deseo: el orden entero de la lista. null si no es eso. */
export function leerOrden(json: unknown): GrupoOrdenado[] | null {
  if (typeof json !== 'string' || json.length > 100_000) return null
  let datos: unknown
  try { datos = JSON.parse(json) } catch { return null }
  if (!Array.isArray(datos) || datos.length > 200) return null
  const grupos: GrupoOrdenado[] = []
  for (const g of datos) {
    if (!g || typeof g !== 'object' || !Array.isArray((g as GrupoOrdenado).ids)) return null
    const ids = (g as GrupoOrdenado).ids.filter((id): id is string => typeof id === 'string' && esUuid(id))
    grupos.push({ categoria: limpiarCategoria((g as GrupoOrdenado).categoria), ids })
  }
  return grupos
}

/**
 * Guarda el orden que armó el dueño: a cada deseo su lugar (1, 2, 3…, de arriba abajo, una categoría después de otra) y
 * la categoría en la que lo soltó. Solo deseos de esa lista, de la que es dueño o co-dueño; un id de otra lista, uno
 * repetido o uno que no existe no cuentan. Los de la lista que no vinieron (los archivados, o uno que agregó desde otro
 * lado mientras tanto) no se tocan. Devuelve si guardó.
 */
export async function ordenarDeseos(db: Db, userId: string, listId: string, grupos: GrupoOrdenado[]): Promise<boolean> {
  if (!esUuid(userId) || !esUuid(listId)) return false
  return db.transaction(async (tx) => {
    const t = tx as unknown as Db
    const [lista] = await t.select({ id: lists.id }).from(lists).where(and(eq(lists.id, listId), esDuenoSql(t, userId)))
    if (!lista) return false
    const pedidos = [...new Set(grupos.flatMap((g) => g.ids))]
    if (!pedidos.length) return true
    const suyos = new Set((await t.select({ id: items.id }).from(items)
      .where(and(eq(items.listId, listId), inArray(items.id, pedidos), isNull(items.borradoAt)))).map((f) => f.id))
    let lugar = 0
    const vistos = new Set<string>()
    for (const g of grupos) {
      for (const id of g.ids) {
        if (!suyos.has(id) || vistos.has(id)) continue
        vistos.add(id)
        await t.update(items).set({ orden: ++lugar, categoria: g.categoria }).where(eq(items.id, id))
      }
    }
    // Lo que no vino (se cargó mientras ordenaba en otra pestaña, o un orden a medias) queda detrás, en el orden que ya
    // tenía: si no, un deseo con su lugar viejo empataría con uno recién ordenado y la lista saldría mezclada.
    const resto = await t.select({ id: items.id }).from(items)
      .where(and(eq(items.listId, listId), isNull(items.borradoAt))).orderBy(...ORDEN_DE_LISTA)
    for (const { id } of resto) {
      if (vistos.has(id)) continue
      await t.update(items).set({ orden: ++lugar }).where(eq(items.id, id))
    }
    return true
  })
}
