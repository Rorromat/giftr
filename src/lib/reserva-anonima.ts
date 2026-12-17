import { and, eq, gte, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm'
import { amigoInvisibleGente, amigosInvisibles, listMembers, lists } from '@/db/schema'
import type { Db } from '@/db/types'
import { hoyLocal } from '@/lib/events'
import type { Viewer } from '@/lib/types'

// La reserva del amigo invisible: en un juego sorteado, el que regala va a la lista del que le tocó y reserva ahí. Si los
// demás que juegan (y le regalan también a él por fuera del juego) vieran "Reservado por Rorro" en la lista de Facu,
// sabrían quién le regala a Facu. Por eso esa reserva nace anónima (claims.anonima): los demás ven "su amigo invisible".
// Y el amigo invisible no arma ni se suma a un regalo grupal de esa lista mientras dure el juego: ahí se ve quién está.

/**
 * Los de quienes es la lista, para el juego: su dueño, los que están hoy en una lista en común, o para quien es una
 * sorpresa (los que la arman también ven quién reservó).
 */
const duenosSql = (db: Db, listId: string, columna: typeof amigoInvisibleGente.regalaA) => or(
  inArray(columna, db.select({ id: lists.ownerId }).from(lists).where(eq(lists.id, listId))),
  inArray(columna, db.select({ id: lists.paraUserId }).from(lists).where(eq(lists.id, listId))),
  inArray(columna, db.select({ id: listMembers.userId }).from(listMembers).where(and(eq(listMembers.listId, listId), isNull(listMembers.salioAt)))),
)

/**
 * Si userId le regala hoy, en un amigo invisible, a alguien de quien es esta lista: el juego está sorteado, juega, ya vio
 * a quién le toca y la fecha de los regalos no pasó (pasada la fecha, lo que reserve ya no es "el del juego"). Lo que haga ahí no tiene que
 * dejar su nombre a la vista de los demás que regalan.
 */
export async function esSuAmigoInvisible(db: Db, listId: string, userId: string): Promise<boolean> {
  return leRegala(db, userId, duenosSql(db, listId, amigoInvisibleGente.regalaA))
}

/** Lo mismo con una persona en vez de una lista: si userId es hoy el amigo invisible de paraUserId (ver esSuAmigoInvisible). */
export async function esElAmigoInvisibleDe(db: Db, userId: string, paraUserId: string): Promise<boolean> {
  return leRegala(db, userId, eq(amigoInvisibleGente.regalaA, paraUserId))
}

async function leRegala(db: Db, userId: string, aQuien: SQL | undefined): Promise<boolean> {
  const hoy = hoyLocal().toISOString().slice(0, 10)
  const [fila] = await db.select({ uno: sql`1` }).from(amigoInvisibleGente)
    .innerJoin(amigosInvisibles, eq(amigosInvisibles.id, amigoInvisibleGente.amigoInvisibleId))
    .where(and(
      eq(amigoInvisibleGente.userId, userId), eq(amigoInvisibleGente.estado, 'juega'), isNotNull(amigoInvisibleGente.regalaA),
      // y ya lo vio: si no, la pantalla del deseo ("Sos su amigo invisible…") le diría a quién le toca sin tocar "Ver", y el
      // que organiza no se enteraría de que ya lo sabe. Sin saberlo, lo que haga ahí es por su cuenta.
      isNotNull(amigoInvisibleGente.vioAt),
      isNotNull(amigosInvisibles.sorteadoAt), gte(amigosInvisibles.fecha, hoy),
      aQuien,
    ))
    .limit(1)
  return !!fila
}

/**
 * Lo mismo para quien reserva: con su cuenta, o como invitado en un navegador donde entró con su cuenta (el que regala
 * abre el link desde WhatsApp sin sesión y pone su nombre). En una tablet compartida puede ser otro de la casa: tapar de
 * más no delata a nadie.
 */
export async function reservaAnonima(db: Db, listId: string, viewer: Viewer): Promise<boolean> {
  for (const id of viewer.userId ? [viewer.userId] : viewer.cuentas ?? []) if (await esSuAmigoInvisible(db, listId, id)) return true
  return false
}
