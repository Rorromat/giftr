import { expect, test, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { eq } from 'drizzle-orm'
import { createTestDb } from './helpers'
import type { Db } from '@/db/types'
import { items, lists } from '@/db/schema'
import { upsertUserFromGoogle } from '@/lib/users'
import { createItem } from '@/lib/items'
import { saltearBienvenida } from '@/lib/bienvenida'
import { crearGrupo } from '@/lib/groups'
import { getListForViewer, getOwnList } from '@/lib/lists'
import { categoriasDelDueno, leerOrden, ordenarDeseos } from '@/lib/orden'
import { deseoDesdeForm } from '@/lib/deseo-form'
import { VISTA_COOKIE } from '@/lib/vista'

// Categorías propias, ver los deseos en lista (con la foto chiquita, por categoría) y el orden que arma el dueño
// arrastrándolos: la lógica y las pantallas tal cual, con la base en PGlite y las cookies y la sesión de Next simuladas.
const h = vi.hoisted(() => ({
  db: undefined as unknown as Db,
  jar: new Map<string, string>(),
  session: null as { userId: string } | null,
}))
vi.mock('@/db', () => ({ get db() { return h.db } }))
vi.mock('@/auth', () => ({ auth: async () => h.session, signIn: vi.fn(), signOut: vi.fn() }))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (k: string) => (h.jar.has(k) ? { name: k, value: h.jar.get(k)! } : undefined),
    set: (k: string, v: string) => { h.jar.set(k, v) },
    delete: (k: string) => { h.jar.delete(k) },
  }),
  headers: async () => new Headers(),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { url }) },
  notFound: () => { throw new Error('NEXT_NOT_FOUND') },
  RedirectType: { push: 'push', replace: 'replace' },
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/mi-lista',
  useSearchParams: () => new URLSearchParams(),
}))

import { elegirVistaAction, ordenarDeseosAction } from '@/app/actions'
import MiLista from '@/app/(menu)/mi-lista/page'
import ListaAjena from '@/app/l/[token]/page'

const usuario = (nombre: string) => upsertUserFromGoogle(h.db, { googleId: `g-${nombre}`, email: `${nombre.toLowerCase()}@test.com`, nombre })

async function preparar() {
  h.db = await createTestDb()
  h.jar.clear()
  const [euge, rodri, sofi] = await Promise.all(['Euge', 'Rodri', 'Sofi'].map(usuario))
  const lista = (await getOwnList(h.db, euge.id))!
  const deseo = async (titulo: string, categoria?: string) => {
    const r = await createItem(h.db, euge.id, { tipo: 'exacto', titulo, categoria })
    if (!r) throw new Error('no se cargó')
    return r.id
  }
  // de a uno: el orden de carga es el de siempre
  const termo = await deseo('Termo', 'Casa')
  const mate = await deseo('Mate', 'Casa')
  const libro = await deseo('Libro', 'Libros')
  const medias = await deseo('Medias')
  return { euge, rodri, sofi, lista, termo, mate, libro, medias }
}

const ordenDelDueno = async (userId: string) => (await getOwnList(h.db, userId))!.items.map((i) => i.titulo)
const delQueRegala = async (token: string, userId: string) => {
  const v = await getListForViewer(h.db, token, { userId })
  if (v?.role !== 'giver') throw new Error('no la ve como quien regala')
  return v.items.map((i) => `${i.titulo}:${i.categoria ?? '-'}`)
}

test('sin ordenar, como siempre (por fecha de carga); ordenada, como la dejó el dueño, para él y para los que regalan', async () => {
  const s = await preparar()
  expect(await ordenDelDueno(s.euge.id)).toEqual(['Termo', 'Mate', 'Libro', 'Medias'])
  // sube el Mate y pasa el Libro a Casa, arriba de todo; las Medias pasan a una categoría nueva
  expect(await ordenarDeseos(h.db, s.euge.id, s.lista.id, [
    { categoria: 'Casa', ids: [s.libro, s.mate, s.termo] },
    { categoria: 'Para el pie', ids: [s.medias] },
  ])).toBe(true)
  expect(await delQueRegala(s.lista.shareToken, s.rodri.id)).toEqual(['Libro:Casa', 'Mate:Casa', 'Termo:Casa', 'Medias:Para el pie'])
  // lo que se carga después va al final
  await createItem(h.db, s.euge.id, { tipo: 'exacto', titulo: 'Bici' })
  expect(await ordenDelDueno(s.euge.id)).toEqual(['Libro', 'Mate', 'Termo', 'Medias', 'Bici'])
  // sin categoría (null) también se puede: vuelve a "Sin categoría"; y si manda solo algunos, el resto queda detrás como estaba
  await ordenarDeseos(h.db, s.euge.id, s.lista.id, [{ categoria: null, ids: [s.medias, s.libro] }])
  expect(await delQueRegala(s.lista.shareToken, s.rodri.id)).toEqual(['Medias:-', 'Libro:-', 'Mate:Casa', 'Termo:Casa', 'Bici:-'])
})

test('solo el dueño ordena su lista, y solo con sus deseos: un id de otra lista o repetido no cuenta', async () => {
  const s = await preparar()
  const deRodri = await createItem(h.db, s.rodri.id, { tipo: 'exacto', titulo: 'Pelota', categoria: 'Deporte' })
  // Rodri no puede ordenar la de Euge
  expect(await ordenarDeseos(h.db, s.rodri.id, s.lista.id, [{ categoria: 'Robada', ids: [s.medias] }])).toBe(false)
  expect((await h.db.select().from(items).where(eq(items.id, s.medias)))[0]).toMatchObject({ orden: null, categoria: null })
  // Euge mete un deseo de Rodri y uno repetido: se ignoran
  expect(await ordenarDeseos(h.db, s.euge.id, s.lista.id, [{ categoria: 'Casa', ids: [deRodri!.id, s.medias, s.medias] }])).toBe(true)
  expect((await h.db.select().from(items).where(eq(items.id, deRodri!.id)))[0]).toMatchObject({ orden: null, categoria: 'Deporte' })
  expect((await h.db.select().from(items).where(eq(items.id, s.medias)))[0]).toMatchObject({ orden: 1, categoria: 'Casa' })
  // una lista en común: la ordena cualquiera de los que la arman
  const casa = await crearGrupo(h.db, s.euge.id, { nombre: 'Casa nueva' })
  const sillon = await createItem(h.db, s.euge.id, { tipo: 'exacto', titulo: 'Sillón' }, casa)
  expect(await ordenarDeseos(h.db, s.euge.id, casa, [{ categoria: 'Living', ids: [sillon!.id] }])).toBe(true)
  expect(await ordenarDeseos(h.db, s.sofi.id, casa, [{ categoria: 'Otra', ids: [sillon!.id] }])).toBe(false)
})

test('lo que manda la pantalla: cualquier cosa que no sea el orden no se guarda', async () => {
  expect(leerOrden('no es json')).toBeNull()
  expect(leerOrden(JSON.stringify({ categoria: 'x' }))).toBeNull()
  expect(leerOrden(JSON.stringify([{ categoria: 'x', ids: 'no' }]))).toBeNull()
  // ids que no son ids se caen; la categoría, sin espacios de más y con su largo
  expect(leerOrden(JSON.stringify([{ categoria: '  Para   la casa ', ids: ['x', '6e5fad59-f71d-4f62-837d-3869d91c6d71'] }])))
    .toEqual([{ categoria: 'Para la casa', ids: ['6e5fad59-f71d-4f62-837d-3869d91c6d71'] }])
  expect(leerOrden(JSON.stringify([{ categoria: 'x'.repeat(80), ids: [] }]))![0].categoria).toHaveLength(40)
  expect(leerOrden(JSON.stringify([{ categoria: '', ids: [] }]))![0].categoria).toBeNull()

  // la acción: sin sesión no hace nada
  const s = await preparar()
  h.session = null
  await expect(ordenarDeseosAction(s.lista.id, JSON.stringify([{ categoria: 'Casa', ids: [s.medias] }]))).rejects.toThrow('NEXT_REDIRECT')
  h.session = { userId: s.euge.id }
  await ordenarDeseosAction(s.lista.id, JSON.stringify([{ categoria: 'Casa', ids: [s.medias, s.termo] }]))
  expect(await ordenDelDueno(s.euge.id)).toEqual(['Medias', 'Termo', 'Mate', 'Libro'])
})

test('categorías propias: se escribe una nueva ("Otra") y después se ofrece junto a las sugeridas', async () => {
  const s = await preparar()
  const fd = new FormData()
  fd.set('titulo', 'Cuchillos')
  fd.set('categoria', '')
  fd.set('categoriaNueva', '  Cocina  ')
  expect(deseoDesdeForm(fd)).toMatchObject({ categoria: 'Cocina' })
  // sin escribir nada, la chip elegida
  fd.set('categoriaNueva', '')
  fd.set('categoria', 'Casa')
  expect(deseoDesdeForm(fd)).toMatchObject({ categoria: 'Casa' })
  await createItem(h.db, s.euge.id, { tipo: 'exacto', titulo: 'Cuchillos', categoria: 'Cocina' })
  await createItem(h.db, s.euge.id, { tipo: 'exacto', titulo: 'Sartén', categoria: 'cocina' })
  await createItem(h.db, s.euge.id, { tipo: 'exacto', titulo: 'Lámpara', categoria: 'casa' })
  // las suyas, sin las sugeridas ni repetidas (sin importar mayúsculas)
  expect(await categoriasDelDueno(h.db, s.euge.id)).toEqual(['Cocina'])
  expect(await categoriasDelDueno(h.db, s.rodri.id)).toEqual([])
})

test('Mi lista en lista: por categoría, con la foto chiquita y "Ordenar"; la elección queda en la cookie', async () => {
  const s = await preparar()
  h.session = { userId: s.euge.id }
  await saltearBienvenida(h.db, s.euge.id)
  const mi = async () => renderToStaticMarkup(await MiLista({ searchParams: Promise.resolve({}) }))
  const grilla = await mi()
  expect(grilla).toContain('aria-label="Ver en lista"')
  expect(grilla).toContain('aria-pressed="true" aria-label="Ver en cuadrícula"')
  expect(grilla).not.toContain('Ordenar')

  const fd = new FormData()
  fd.set('vista', 'lista')
  await elegirVistaAction(fd)
  expect(h.jar.get(VISTA_COOKIE)).toBe('lista')
  const enLista = await mi()
  expect(enLista).toContain('aria-pressed="true" aria-label="Ver en lista"')
  expect(enLista).toContain('Ordenar')
  // por categoría, y lo que no tiene al final
  const titulos = [...enLista.matchAll(/<h3 class="gr-label">([^<]+)<\/h3>/g)].map((m) => m[1])
  expect(titulos).toEqual(['Casa', 'Libros', 'Sin categoría'])
  expect(enLista.indexOf('Termo')).toBeLessThan(enLista.indexOf('Mate'))
  expect(enLista).toContain(`href="/deseo/${s.termo}"`)
  // cualquier otra cosa en la cookie: cuadrícula
  h.jar.set(VISTA_COOKIE, 'cualquiera')
  expect(await mi()).not.toContain('Ordenar')
})

test('la lista de otro en lista: un renglón por deseo, con su estado y "Reservar", por categoría y en el orden del dueño', async () => {
  const s = await preparar()
  await h.db.update(lists).set({ nombresSoloConCuenta: false }).where(eq(lists.id, s.lista.id))
  await ordenarDeseos(h.db, s.euge.id, s.lista.id, [{ categoria: 'Casa', ids: [s.mate, s.termo] }])
  h.session = { userId: s.rodri.id }
  h.jar.set(VISTA_COOKIE, 'lista')
  const html = renderToStaticMarkup(await ListaAjena({ params: Promise.resolve({ token: s.lista.shareToken }), searchParams: Promise.resolve({}) }))
  expect(html).toContain('aria-pressed="true" aria-label="Ver en lista"')
  expect(html).not.toContain('gr-columnas')
  expect(html.indexOf('Mate')).toBeLessThan(html.indexOf('Termo'))
  // con títulos aunque cada categoría tenga uno o dos (en cuadrícula hacen falta 3)
  expect(html).toContain('Libros')
  expect(html).toContain('Sin categoría')
  expect(html).toContain('Reservar')
})
