import { expect, test, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestDb } from './helpers'
import type { Db } from '@/db/types'
import { and, eq } from 'drizzle-orm'
import { amigoInvisibleGente } from '@/db/schema'
import { upsertUserFromGoogle } from '@/lib/users'
import { hoyLocal } from '@/lib/events'
import { guardarFotoDeseo } from '@/lib/fotos-deseo'
import { amigoInvisibleParaViewer, crearAmigoInvisible, linkDelJuego, preguntar, responderJuego, responderPregunta, sortear, unirsePorLink, verAQuienLeRegalo } from '@/lib/amigo-invisible'

// Las pantallas del amigo invisible por link: la invitación que abre cualquiera (con o sin cuenta), el juego del que
// organiza (con "Invitar por WhatsApp" y, si alguien se sumó o se bajó después, "Volver a sortear" con su advertencia) y
// la entrada, arriba en Regalos.
const h = vi.hoisted(() => ({ db: undefined as unknown as Db, session: null as { userId: string } | null }))
vi.mock('@/db', () => ({ get db() { return h.db } }))
vi.mock('@/auth', () => ({ auth: async () => h.session, signIn: vi.fn(), signOut: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/regalos',
  redirect: (url: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { url }) },
  notFound: () => { throw new Error('NEXT_NOT_FOUND') },
}))

import Unirme from '@/app/invisible/unirme/[token]/page'
import Juego from '@/app/(menu)/invisible/[id]/page'
import Editar from '@/app/(menu)/invisible/[id]/editar/page'
import MisRegalos from '@/app/(menu)/(regalos)/regalos/page'
import { cambiarExcluidosAction, editarAmigoInvisibleAction, unirseAlJuegoAction } from '@/app/actions'

const enDias = (n: number) => new Date(hoyLocal().getTime() + n * 86400_000).toISOString().slice(0, 10)
const usuario = (nombre: string) => upsertUserFromGoogle(h.db, { googleId: `g-${nombre}`, email: `${nombre.toLowerCase()}@test.com`, nombre })
const unirme = async (token: string) => renderToStaticMarkup(await Unirme({ params: Promise.resolve({ token }) }))
const juego = async (id: string) => renderToStaticMarkup(await Juego({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }))
const editar = async (id: string) => renderToStaticMarkup(await Editar({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }))
/** A dónde redirige (null si no redirige). */
async function redirige(p: Promise<unknown>): Promise<string | null> {
  try { await p } catch (e) { return (e as { url?: string }).url ?? null }
  return null
}
const form = (campos: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(campos)) fd.set(k, v)
  return fd
}

async function setup() {
  h.db = await createTestDb()
  h.session = null
  const [euge, sofi, rodri, caro] = await Promise.all(['Euge', 'Sofi', 'Rodri', 'Caro'].map(usuario))
  const r = await crearAmigoInvisible(h.db, euge.id, { nombre: 'Oficina', descripcion: 'Algo hecho a mano', presupuesto: 20000, fecha: enDias(30) }, [])
  if (!r.ok) throw new Error('no se armó')
  const token = (await linkDelJuego(h.db, r.id, euge.id))!
  return { euge, sofi, rodri, caro, id: r.id, token }
}

test('la invitación se abre sin cuenta: quién organiza, el juego y "Entrar con Google", que vuelve a la misma pantalla', async () => {
  const s = await setup()
  await unirsePorLink(h.db, s.token, s.sofi.id)
  const sinSesion = await unirme(s.token)
  expect(sinSesion).toContain('Euge te invita a un amigo invisible')
  expect(sinSesion).toContain('Oficina')
  expect(sinSesion).toContain('Algo hecho a mano')
  expect(sinSesion).toMatch(/hasta \$\s?20\.000/)
  expect(sinSesion).toContain('Ya juegan 2')
  // de los que juegan, solo cuántos: el link puede terminar en cualquier chat
  expect(sinSesion).not.toContain('Sofi')
  expect(sinSesion).toContain('Entrar con Google para sumarme')
  expect(sinSesion).toContain(`value="/invisible/unirme/${s.token}"`)
  expect(sinSesion).not.toContain('Sumarme al amigo invisible')
  // sumarse pide sesión: sin ella, vuelve a la invitación (WhatsApp abre el link para la vista previa y no suma a nadie)
  expect(await redirige(unirseAlJuegoAction(form({ token: s.token })))).toBe(`/invisible/unirme/${s.token}`)

  // con cuenta (sin ser amigo de nadie): un toque y adentro
  h.session = { userId: s.rodri.id }
  const conSesion = await unirme(s.token)
  expect(conSesion).toContain('Sumarme al amigo invisible')
  expect(conSesion).not.toContain('Entrar con Google')
  expect(await amigoInvisibleParaViewer(h.db, s.id, s.rodri.id)).toBeNull() // abrir la pantalla no lo sumó
  expect(await redirige(unirseAlJuegoAction(form({ token: s.token })))).toBe(`/invisible/${s.id}`)
  expect((await amigoInvisibleParaViewer(h.db, s.id, s.rodri.id))!.miEstado).toBe('juega')
  // el que ya está va derecho al juego
  expect(await redirige(Unirme({ params: Promise.resolve({ token: s.token }) }))).toBe(`/invisible/${s.id}`)

  // un link que cambió (o que no es de nadie) lo dice, sin datos de ningún juego
  h.session = { userId: s.caro.id }
  const roto = await unirme('ya-no-sirve')
  expect(roto).toContain('Este link ya no sirve')
  expect(roto).not.toContain('Oficina')
  expect(await redirige(unirseAlJuegoAction(form({ token: 'ya-no-sirve' })))).toBe('/invisible/unirme/ya-no-sirve')
  expect(await redirige(unirseAlJuegoAction(form({ token: 'con espacio' })))).toBe('/regalos')
})

test('el juego, para el que organiza: "Invitar por WhatsApp" con el link; los demás no lo tienen', async () => {
  const s = await setup()
  await unirsePorLink(h.db, s.token, s.sofi.id)
  h.session = { userId: s.euge.id }
  const org = await juego(s.id)
  expect(org).toContain('Invitar por WhatsApp')
  expect(org).toContain(`https://wa.me/?text=${encodeURIComponent('Sumate al amigo invisible «Oficina» 🎁')}`)
  expect(org).toContain(encodeURIComponent(`/invisible/unirme/${s.token}`))
  expect(org).toContain('Cambiar el link')
  expect(org).toContain('Cerrar las altas')
  // antes del sorteo, sacar a alguien o invitar a sus amigos es en Editar, con todo lo demás
  expect(org).toContain(`href="/invisible/${s.id}/editar"`)
  expect(org).toContain(`href="/invisible/${s.id}/editar#gente"`)
  expect(org).toContain('Sumar o sacar')
  expect(org).not.toContain('Sacar a Sofi')
  expect(org).not.toContain('Borrar este amigo invisible')
  h.session = { userId: s.sofi.id }
  const jugador = await juego(s.id)
  expect(jugador).not.toContain('wa.me')
  expect(jugador).not.toContain(s.token)
  expect(jugador).not.toContain('Sacar a')
  expect(jugador).not.toContain('/editar')
})

test('Editar, antes del sorteo: los datos y quiénes juegan (sacar, que vuelva, invitar, el link), y abajo borrarlo', async () => {
  const s = await setup()
  await unirsePorLink(h.db, s.token, s.sofi.id)
  await unirsePorLink(h.db, s.token, s.rodri.id)
  h.session = { userId: s.euge.id }
  const ed = await editar(s.id)
  expect(ed).toContain('value="Oficina"')
  expect(ed).toContain('Quiénes juegan')
  expect(ed).toContain('Vos, que lo organizás')
  expect(ed).toContain(`name="sacar" value="${s.sofi.id}"`)
  expect(ed).toContain('Sacar a Sofi')
  expect(ed).toContain('Sacar a Rodri')
  expect(ed).not.toContain(`value="${s.euge.id}"`) // a él no se saca
  expect(ed).toContain('Invitar por WhatsApp')
  expect(ed).toContain(encodeURIComponent(`/invisible/unirme/${s.token}`))
  expect(ed).toContain('Borrar este amigo invisible')
  // el que juega no edita
  h.session = { userId: s.sofi.id }
  await expect(editar(s.id)).rejects.toThrow('NEXT_NOT_FOUND')

  // un solo "Guardar cambios": el nombre nuevo y Sofi afuera
  h.session = { userId: s.euge.id }
  const fd = form({ id: s.id, nombre: 'Oficina 2026', fecha: enDias(30) })
  fd.append('sacar', s.sofi.id)
  expect(await redirige(editarAmigoInvisibleAction(fd))).toBe(`/invisible/${s.id}`)
  const v = (await amigoInvisibleParaViewer(h.db, s.id, s.euge.id))!
  expect(v.nombre).toBe('Oficina 2026')
  expect(v.gente.map((g) => g.persona.nombre)).toEqual(['Euge', 'Rodri'])
  expect(v.sacados.map((p) => p.nombre)).toEqual(['Sofi'])
  // la que sacó, con "Que vuelva"
  const despues = await editar(s.id)
  expect(despues).toContain(`name="volver" value="${s.sofi.id}"`)
  expect(despues).toContain('Que Sofi vuelva')

  // ya sorteado, quiénes juegan se cambia desde el juego (que explica qué pasa): Editar lo dice
  await unirsePorLink(h.db, s.token, s.caro.id)
  await sortear(h.db, s.id, s.euge.id, async () => 201, undefined, true)
  const sorteado = await editar(s.id)
  expect(sorteado).not.toContain('name="sacar"')
  expect(sorteado).toContain('Ya se sorteó: para sumar o sacar a alguien')
  expect(sorteado).toContain('Borrar este amigo invisible')
  expect(await juego(s.id)).toContain('Sacar a Rodri')
})

test('si alguien se suma después del sorteo, el que organiza lo ve y "Volver a sortear" avisa qué pasa antes de hacerlo', async () => {
  const s = await setup()
  await unirsePorLink(h.db, s.token, s.sofi.id)
  await unirsePorLink(h.db, s.token, s.rodri.id)
  h.session = { userId: s.euge.id }
  const antes = await juego(s.id)
  expect(antes).toContain('Si después alguien se baja o se suma, vas a poder sortear')
  // con tres, alguno sabría quién le regala: se avisa antes, y el sorteo se confirma en un cartel (no abajo, que no se ve)
  expect(antes).toContain('Ojo: así no es tan secreto.')
  expect(antes).toContain('Con 3 jugando, alguno se daría cuenta de quién le regala')
  expect(antes).toContain('<dialog')
  expect(antes).toContain('Sortear igual')
  expect(antes).toContain('name="igual" value="1"')
  expect(antes).not.toContain('Sortear entre los 3 que juegan</summary>')
  await sortear(h.db, s.id, s.euge.id, async () => 201, undefined, true)
  // recién sorteado y sin cambios: no hay nada que sortear de nuevo
  expect(await juego(s.id)).not.toContain('Volver a sortear')

  await unirsePorLink(h.db, s.token, s.caro.id, async () => 201)
  const org = await juego(s.id)
  expect(org).toContain('<b>Caro</b> se sumó después del sorteo: sorteá de nuevo para que entre.')
  expect(org).toContain('Entra en el próximo sorteo')
  expect(org).toContain('Volver a sortear')
  // la consecuencia, antes de confirmar: les cambia a todos, también al que ya compró
  expect(org).toContain('a todos les puede cambiar a quién le regalan')
  expect(org).toContain('si alguien ya reservó o compró un regalo para quien le había tocado, le puede quedar para')
  expect(org).toContain('Sí, sortear de nuevo')
  // con Caro ya son cuatro: nadie lo deduce, no hay aviso
  expect(org).not.toContain('Ojo: así no es tan secreto.')
  expect(org).not.toContain('name="igual"')

  // la que se sumó tarde no ve un "te tocó": espera, y lo sabe
  h.session = { userId: s.caro.id }
  const tarde = await juego(s.id)
  expect(tarde).toContain('Falta sortear de nuevo')
  expect(tarde).toContain('Te sumaste con el sorteo ya hecho.')
  expect(tarde).not.toContain('Ver a quién le regalo')
  expect(tarde).not.toContain('Volver a sortear')
  // el que ya jugaba sigue con lo suyo, y se puede bajar
  h.session = { userId: s.sofi.id }
  const jugador = await juego(s.id)
  expect(jugador).toContain('Ver a quién le regalo')
  expect(jugador).toContain('Bajarme de este amigo invisible')
  expect(jugador).not.toContain('se sumó después del sorteo')
})

test('si alguien se baja después del sorteo, el que organiza ve si se arregló solo o si hay que sortear de nuevo', async () => {
  const s = await setup()
  for (const u of [s.sofi, s.rodri, s.caro]) await unirsePorLink(h.db, s.token, u.id)
  expect(await sortear(h.db, s.id, s.euge.id, async () => 201)).toEqual({ ok: true })
  // una sola ronda de cuatro (también pueden salir dos parejas): se baja Caro y se arregla solo
  const ronda = [s.euge, s.sofi, s.rodri, s.caro]
  for (const [i, u] of ronda.entries()) {
    await h.db.update(amigoInvisibleGente).set({ regalaA: ronda[(i + 1) % 4].id })
      .where(and(eq(amigoInvisibleGente.amigoInvisibleId, s.id), eq(amigoInvisibleGente.userId, u.id)))
  }
  await responderJuego(h.db, s.id, s.caro.id, false, async () => 201)
  h.session = { userId: s.euge.id }
  const arreglado = await juego(s.id)
  expect(arreglado).toContain('<b>Caro</b> se bajó. Al que le había tocado ya le toca otra persona (le avisamos) y a los demás no les cambió nada: no hace falta sortear de nuevo.')
  // puede sortear de nuevo si quiere, sabiendo que no hace falta
  expect(arreglado).toContain('No hace falta: el sorteo de ahora sigue valiendo.')
  // quedan tres; si se baja Rodri quedan dos y no hay sorteo que valga
  await responderJuego(h.db, s.id, s.rodri.id, false, async () => 201)
  const falta = await juego(s.id)
  expect(falta).toContain('<b>Rodri y Caro</b> se bajaron: hay que sortear de nuevo.')
  expect(falta).toContain('Quedaron 2 jugando y hacen falta al menos 3')
  expect(falta).not.toContain('Sí, sortear de nuevo')
  // el que se bajó puede volver mientras las altas estén abiertas
  h.session = { userId: s.rodri.id }
  expect(await juego(s.id)).toContain('Si te sumás, entrás cuando Euge sortee de nuevo.')
})

test('en Regalos, armar un amigo invisible está arriba y dice para qué sirve', async () => {
  const s = await setup()
  h.session = { userId: s.caro.id }
  const html = renderToStaticMarkup(await MisRegalos())
  expect(html).toContain('Armar un amigo invisible')
  expect(html).toContain('mandás un link por WhatsApp, se sortea y cada uno ve solo a quién le regala')
  expect(html.indexOf('Armar un amigo invisible')).toBeLessThan(html.indexOf('Todavía no reservaste nada'))
  // el que ya está en uno ve sus juegos arriba, con "+ Armar uno"
  h.session = { userId: s.euge.id }
  const conJuego = renderToStaticMarkup(await MisRegalos())
  expect(conJuego).toContain('+ Armar uno')
  expect(conJuego.indexOf('Oficina')).toBeLessThan(conJuego.indexOf('Todavía no reservaste nada'))
})

test('a quién le regalás llega tapado cada vez (borroso, con "Revelar"), y las preguntas no dicen su nombre', async () => {
  const s = await setup()
  for (const u of [s.sofi, s.rodri]) await unirsePorLink(h.db, s.token, u.id)
  await sortear(h.db, s.id, s.euge.id, async () => 201, undefined, true)
  await verAQuienLeRegalo(h.db, s.id, s.euge.id)
  const v = (await amigoInvisibleParaViewer(h.db, s.id, s.euge.id))!
  const nombre = v.meToca!.persona.nombre
  // le pregunta y le contesta
  expect(await preguntar(h.db, s.id, s.euge.id, '¿Qué talle usás?', async () => 201)).toBe(true)
  const [p] = (await amigoInvisibleParaViewer(h.db, s.id, v.meToca!.persona.id))!.preguntasParaMi
  await responderPregunta(h.db, p.id, v.meToca!.persona.id, 'M', async () => 201)

  h.session = { userId: s.euge.id }
  const html = await juego(s.id)
  expect(html).toContain('TE TOCÓ')
  // el nombre está, pero adentro de lo tapado: borroso, sin poder tocarse ni leerse en voz alta
  const tapado = html.slice(html.indexOf('class="gr-tapado"'))
  expect(html).toMatch(/class="gr-tapado" data-tapado=""/)
  expect(tapado).toMatch(/class="gr-tapado__contenido" inert="" aria-hidden="true"/)
  expect(html.indexOf(nombre)).toBeGreaterThan(html.indexOf('class="gr-tapado"'))
  expect(html).toContain('aria-label="Revelar a quién le regalás"')
  expect(html).toContain('Fijate que nadie esté mirando')
  // abajo, en las preguntas, tampoco aparece (si no, se vería aunque esté tapado)
  const desde = html.indexOf('id="preguntas"')
  const preguntas = html.slice(desde, html.indexOf('</section>', desde))
  expect(preguntas).toContain('Preguntale algo a quien le regalás, sin que sepa que sos vos')
  expect(preguntas).toContain('<b>Contestó:</b> M')
  expect(preguntas).not.toContain(nombre.split(' ')[0])
})

test('la foto de portada: el que organiza la agrega desde el juego (va a Editar) y queda arriba del juego, en Regalos y en la invitación', async () => {
  const s = await setup()
  await unirsePorLink(h.db, s.token, s.sofi.id)
  h.session = { userId: s.euge.id }
  // sin foto: al que organiza se le ofrece; el campo va en Editar, vacío
  const sinFoto = await juego(s.id)
  expect(sinFoto).toContain('Agregar una foto de portada')
  expect(sinFoto).toContain(`href="/invisible/${s.id}/editar#portada"`)
  const ed = await editar(s.id)
  expect(ed).toContain('Foto de portada')
  expect(ed).toContain('name="foto" value=""')

  // con "Guardar cambios" queda puesta
  const foto = (await guardarFotoDeseo(h.db, s.euge.id, Buffer.from('la oficina')))!
  expect(await redirige(editarAmigoInvisibleAction(form({ id: s.id, nombre: 'Oficina', fecha: enDias(30), foto })))).toBe(`/invisible/${s.id}`)
  const conFoto = await juego(s.id)
  expect(conFoto).toContain(`src="${foto}"`)
  expect(conFoto).toContain('La portada de «Oficina»')
  expect(conFoto).toContain('Cambiar la foto de portada')
  expect(conFoto).not.toContain('Agregar una foto de portada')
  expect(await editar(s.id)).toContain(`name="foto" value="${foto}"`)
  // el que juega la ve, pero no la cambia; también en Regalos
  h.session = { userId: s.sofi.id }
  const jugador = await juego(s.id)
  expect(jugador).toContain(`src="${foto}"`)
  expect(jugador).not.toContain('Cambiar la foto de portada')
  expect(renderToStaticMarkup(await MisRegalos())).toContain(`src="${foto}"`)
  // y la invitación del link, que abre cualquiera
  h.session = null
  expect(await unirme(s.token)).toContain(`src="${foto}"`)

  // quitarla: el campo vacío
  h.session = { userId: s.euge.id }
  await redirige(editarAmigoInvisibleAction(form({ id: s.id, nombre: 'Oficina', fecha: enDias(30), foto: '' })))
  expect(await juego(s.id)).not.toContain(foto)
})

test('que no se toquen, también para un solo lado: el que organiza lo arma como una frase y lo ve en la lista', async () => {
  const s = await setup()
  await unirsePorLink(h.db, s.token, s.sofi.id)
  await unirsePorLink(h.db, s.token, s.rodri.id)
  h.session = { userId: s.euge.id }
  const antes = await juego(s.id)
  expect(antes).toContain('no le regala a')
  expect(antes).toContain('Y al revés tampoco')
  expect(antes).toContain('Al revés, sí')
  expect(antes).toMatch(/name="alReves" checked="" value="no"/)
  await cambiarExcluidosAction(form({ id: s.id, a: s.sofi.id, b: s.rodri.id, excluir: '1', alReves: 'si' }))
  // un formulario de antes (sin "al revés", abierto desde antes de actualizar la app) es para los dos lados
  await cambiarExcluidosAction(form({ id: s.id, a: s.euge.id, b: s.sofi.id, excluir: '1' }))
  const html = await juego(s.id)
  expect(html).toContain('<span class="font-semibold">Sofi</span> no le regala a <span class="font-semibold">Rodri</span>')
  expect(html).toContain('(Rodri a Sofi, sí)')
  expect(html).toMatch(/(Euge y Sofi|Sofi y Euge)<\/span> no se tocan/)
  expect(html).toContain('aria-label="Que Sofi sí le pueda regalar a Rodri"')
  // la cruz lo saca
  await cambiarExcluidosAction(form({ id: s.id, a: s.sofi.id, b: s.rodri.id, excluir: '0' }))
  expect(await juego(s.id)).not.toContain('no le regala a <span')
})
