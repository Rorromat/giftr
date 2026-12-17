import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTestDb } from './helpers'
import { amigoInvisibleGente, amigosInvisibles, claims, guestIdentities, items, lists, users } from '@/db/schema'
import type { Db } from '@/db/types'
import { markBought, reserveItem } from '@/lib/claims'
import { getItemForViewer, getListForViewer, loadClaimViews } from '@/lib/lists'
import { historialDeLista, iniciarRegaloGrupal, sumarseARegalo } from '@/lib/regalos'
import { esSuAmigoInvisible } from '@/lib/reserva-anonima'
import { hoyLocal } from '@/lib/events'

const enDias = (n: number) => new Date(hoyLocal().getTime() + n * 86400_000).toISOString().slice(0, 10)

// Facu, Rorro y Sofi juegan. Después del sorteo a Rorro le toca Facu (Sofi le regala a Rorro, Facu a Sofi). Sofi también
// le regala a Facu por fuera del juego: entra a su lista y ve quién reservó qué.
async function setup() {
  const db = await createTestDb()
  const [facu, rorro, sofi] = await db.insert(users).values([
    { googleId: 'g-facu', nombre: 'Facu', email: 'facu@test.com' },
    { googleId: 'g-rorro', nombre: 'Rorro', email: 'rorro@test.com' },
    { googleId: 'g-sofi', nombre: 'Sofi', email: 'sofi@test.com' },
  ]).returning()
  const [lista] = await db.insert(lists).values({ ownerId: facu.id, shareToken: 'tok-facu' }).returning()
  const [termo, libro, bici, gorra] = await db.insert(items).values(
    ['Termo', 'Libro', 'Bici', 'Gorra'].map((titulo) => ({ listId: lista.id, tipo: 'exacto' as const, titulo })),
  ).returning()
  const [juego] = await db.insert(amigosInvisibles).values({ organizadorId: facu.id, nombre: 'Familia', fecha: enDias(10) }).returning()
  await db.insert(amigoInvisibleGente).values([facu, rorro, sofi].map((u) => ({ amigoInvisibleId: juego.id, userId: u.id, estado: 'juega' as const })))
  const sortear = async (pares: [string, string][]) => {
    await db.update(amigosInvisibles).set({ sorteadoAt: new Date() }).where(eq(amigosInvisibles.id, juego.id))
    // cada uno ya tocó "Ver" (ver esSuAmigoInvisible: sin eso no sabe a quién le toca)
    for (const [de, a] of pares) await db.update(amigoInvisibleGente).set({ regalaA: a, vioAt: new Date() }).where(eq(amigoInvisibleGente.userId, de))
  }
  return { db, facu, rorro, sofi, lista, termo, libro, bici, gorra, juego, sortear }
}

async function reservasQueVe(db: Db, userId: string, itemId: string) {
  const vista = await getListForViewer(db, 'tok-facu', { userId })
  if (vista?.role !== 'giver') throw new Error('esperaba giver')
  return vista.items.find((i) => i.id === itemId)!.claims
}

test('la reserva del amigo invisible no deja su nombre a la vista de los demás que regalan', async () => {
  const s = await setup()
  // antes del sorteo, Rorro reserva el Termo: con su nombre, como siempre
  const antes = await reserveItem(s.db, s.termo.id, { userId: s.rorro.id })
  expect(await esSuAmigoInvisible(s.db, s.lista.id, s.rorro.id)).toBe(false)

  await s.sortear([[s.rorro.id, s.facu.id], [s.sofi.id, s.rorro.id], [s.facu.id, s.sofi.id]])
  expect(await esSuAmigoInvisible(s.db, s.lista.id, s.rorro.id)).toBe(true)
  expect(await esSuAmigoInvisible(s.db, s.lista.id, s.sofi.id)).toBe(false)

  // después, el Libro: sale anónima
  const r = await reserveItem(s.db, s.libro.id, { userId: s.rorro.id })
  expect(r.ok).toBe(true)
  // la de antes del sorteo no se tapa: que el nombre desaparezca justo después del sorteo lo delataría
  expect(await reservasQueVe(s.db, s.sofi.id, s.termo.id)).toMatchObject([{ claimerNombre: 'Rorro', delAmigoInvisible: false }])
  const libro = await reservasQueVe(s.db, s.sofi.id, s.libro.id)
  expect(libro).toMatchObject([{ claimerNombre: null, delAmigoInvisible: true, esMia: false }])
  // ni en lo que viaja a la página
  expect(JSON.stringify(libro)).not.toContain('Rorro')
  const detalle = await getItemForViewer(s.db, 'tok-facu', s.libro.id, { userId: s.sofi.id })
  if (detalle?.role !== 'giver') throw new Error('esperaba giver')
  expect(JSON.stringify(detalle)).not.toContain('Rorro')
  expect(detalle.soySuAmigoInvisible).toBe(false)

  // él sí la ve suya, y sabe que no se ve su nombre
  expect(await reservasQueVe(s.db, s.rorro.id, s.libro.id)).toMatchObject([{ esMia: true, delAmigoInvisible: true, claimerNombre: 'Rorro' }])

  // un invitado sin nombres (puede ser Facu sin su sesión) no recibe ni la marca: sabría qué eligió su amigo invisible
  const [sinNombres] = (await loadClaimViews(s.db, s.lista.id, [s.libro], { userId: s.sofi.id }, true)).get(s.libro.id)!
  expect(sinNombres).toMatchObject({ claimerNombre: null, delAmigoInvisible: false })

  // queda así aunque se vuelva a sortear y ya no le toque Facu: mostrar el nombre de golpe también lo delataría
  await s.sortear([[s.rorro.id, s.sofi.id], [s.sofi.id, s.facu.id], [s.facu.id, s.rorro.id]])
  expect(await esSuAmigoInvisible(s.db, s.lista.id, s.rorro.id)).toBe(false)
  expect(await reservasQueVe(s.db, s.sofi.id, s.libro.id)).toMatchObject([{ claimerNombre: null, delAmigoInvisible: true }])
  expect(antes.ok).toBe(true)
})

test('comprado, en el historial y en "El último lo compró": su amigo invisible, sin sumarle a nadie en el ranking', async () => {
  const s = await setup()
  await s.sortear([[s.rorro.id, s.facu.id], [s.sofi.id, s.rorro.id], [s.facu.id, s.sofi.id]])
  const r = await reserveItem(s.db, s.libro.id, { userId: s.rorro.id })
  if (!r.ok) throw new Error('no reservó')
  expect(await markBought(s.db, r.claimId, { userId: s.rorro.id }, 'lo compramos con Tati')).toEqual({ ok: true })
  // la nota es texto suyo: también diría quién es
  expect(await reservasQueVe(s.db, s.sofi.id, s.libro.id)).toMatchObject([{ notaQueCompre: null }])
  expect(await reservasQueVe(s.db, s.rorro.id, s.libro.id)).toMatchObject([{ notaQueCompre: 'lo compramos con Tati' }])

  const deSofi = await historialDeLista(s.db, s.lista.id, { userId: s.sofi.id })
  expect(deSofi?.entradas).toMatchObject([{ titulo: 'Libro', encargado: 'su amigo invisible', esMia: false, nota: null }])
  expect(deSofi?.ranking).toEqual([{ nombre: 'Su amigo invisible', cantidad: 1, esYo: false }])
  expect(JSON.stringify(deSofi)).not.toContain('Rorro')

  const deRorro = await historialDeLista(s.db, s.lista.id, { userId: s.rorro.id })
  expect(deRorro?.entradas).toMatchObject([{ titulo: 'Libro', encargado: 'Rorro', esMia: true }])
})

test('el amigo invisible no arma ni se suma a un regalo grupal en la lista del que le tocó', async () => {
  const s = await setup()
  await s.sortear([[s.rorro.id, s.facu.id], [s.sofi.id, s.rorro.id], [s.facu.id, s.sofi.id]])
  expect(await iniciarRegaloGrupal(s.db, s.bici.id, s.rorro.id)).toEqual({ ok: false, reason: 'amigo_invisible' })
  const deSofi = await iniciarRegaloGrupal(s.db, s.bici.id, s.sofi.id)
  if (!deSofi.ok) throw new Error('Sofi no lo armó')
  expect(await sumarseARegalo(s.db, deSofi.giftId, s.rorro.id)).toBe(false)
  // la pantalla no se lo ofrece
  const detalle = await getItemForViewer(s.db, 'tok-facu', s.bici.id, { userId: s.rorro.id })
  expect(detalle?.role === 'giver' && detalle.soySuAmigoInvisible).toBe(true)
  // a los demás, nada cambia
  expect(await sumarseARegalo(s.db, deSofi.giftId, s.facu.id)).toBe(false) // es su lista
})

test('sin sortear, sin jugar o pasada la fecha, la reserva va con nombre', async () => {
  const s = await setup()
  // sorteado, pero Rorro dijo que no juega
  await s.sortear([[s.rorro.id, s.facu.id]])
  await s.db.update(amigoInvisibleGente).set({ estado: 'no_juega' }).where(eq(amigoInvisibleGente.userId, s.rorro.id))
  expect(await esSuAmigoInvisible(s.db, s.lista.id, s.rorro.id)).toBe(false)
  // juega, pero la fecha de los regalos ya pasó
  await s.db.update(amigoInvisibleGente).set({ estado: 'juega' }).where(eq(amigoInvisibleGente.userId, s.rorro.id))
  await s.db.update(amigosInvisibles).set({ fecha: enDias(-1) }).where(eq(amigosInvisibles.id, s.juego.id))
  expect(await esSuAmigoInvisible(s.db, s.lista.id, s.rorro.id)).toBe(false)
  await reserveItem(s.db, s.gorra.id, { userId: s.rorro.id })
  const [c] = await s.db.select().from(claims).where(eq(claims.itemId, s.gorra.id))
  expect(c.anonima).toBe(false)
  // el mismo día de los regalos todavía cuenta
  await s.db.update(amigosInvisibles).set({ fecha: enDias(0) }).where(eq(amigosInvisibles.id, s.juego.id))
  expect(await esSuAmigoInvisible(s.db, s.lista.id, s.rorro.id)).toBe(true)
})

test('hasta que no tocó "Ver" no es su amigo invisible para la app: no se entera por la pantalla del deseo', async () => {
  const s = await setup()
  await s.sortear([[s.rorro.id, s.facu.id], [s.sofi.id, s.rorro.id], [s.facu.id, s.sofi.id]])
  await s.db.update(amigoInvisibleGente).set({ vioAt: null }).where(eq(amigoInvisibleGente.userId, s.rorro.id))
  expect(await esSuAmigoInvisible(s.db, s.lista.id, s.rorro.id)).toBe(false)
  const detalle = await getItemForViewer(s.db, 'tok-facu', s.bici.id, { userId: s.rorro.id })
  expect(detalle?.role === 'giver' && detalle.soySuAmigoInvisible).toBe(false)
})

test('sin sesión, en un navegador donde entró con su cuenta: también sale anónima', async () => {
  const s = await setup()
  await s.sortear([[s.rorro.id, s.facu.id], [s.sofi.id, s.rorro.id], [s.facu.id, s.sofi.id]])
  const [invitado] = await s.db.insert(guestIdentities).values({ nombre: 'Rorro' }).returning()
  const r = await reserveItem(s.db, s.gorra.id, { guestId: invitado.id, cuentas: [s.rorro.id] })
  expect(r.ok).toBe(true)
  expect(await reservasQueVe(s.db, s.sofi.id, s.gorra.id)).toMatchObject([{ claimerNombre: null, delAmigoInvisible: true }])
})
