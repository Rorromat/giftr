'use server'

import { revalidatePath } from 'next/cache'
import { redirect as redirigir } from 'next/navigation'
import { cookies } from 'next/headers'
import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { items, lists } from '@/db/schema'
import { getViewer } from '@/lib/viewer'
import {
  ANOTADOS_COOKIE, anotadosHoy, anotarCuenta, cuentaAnotada, CUENTAS_COOKIE, firmarInvitado, GUEST_COOKIE, INVITADOS_POR_NAVEGADOR,
  leerInvitado, NO_SOY_COOKIE, OPCIONES_COOKIE_INVITADO, PUSH_COOKIE, renovarCuentas, sumarAnotado, sumarNoSoy,
} from '@/lib/cookie-invitado'
import { auth, signIn, signOut } from '@/auth'
import { createItem, archiveItem, borrarDeseo, deseoParaEditar, restoreItem, sumarDeseoSugerido, updateItem } from '@/lib/items'
import { agradecer, cerrarPostEvento, marcarRecibidos, revelarRegalo } from '@/lib/post-evento'
import { aporteDesdeForm, deseoDesdeForm, esFormDeAporte, montoDelAporte, paraAgregar } from '@/lib/deseo-form'
import { aportar, deshacerAporte, desmarcarComprado, markBought, releaseClaim, reserveItem } from '@/lib/claims'
import { addComment } from '@/lib/comments'
import { anotarInvitado, nombreDeViewer, unirInvitadoACuenta, validarNombre, viewerSinSesion, type NombreValidado } from '@/lib/guest'
import { abrirListaAInvitado, accesoALista, veQuienReservo } from '@/lib/acceso'
import { markNotificationsRead } from '@/lib/notifications'
import { marcarAvisoVisto, marcarBandejaVista } from '@/lib/bandeja'
import {
  crearGrupo, esToken, esUuid, fechaDeCumple, fechaDeGrupoValida, guardarFotoGrupo, guardarParentesco, nuevaInvitacion, parentescoDelForm,
  sacarDelGrupo, salirDeGrupo, unirseAGrupo,
} from '@/lib/groups'
import { invitarAGrupo } from '@/lib/invitar-a-grupo'
import { agregarListaDeAmigo } from '@/lib/gente'
import { cambiarLinkParaRegalar, guardarNombresSoloConCuenta } from '@/lib/lists'
import { asegurarListaPropia, existeUsuario, guardarAliasPago } from '@/lib/users'
import { cambiarNombre } from '@/lib/perfil'
import { dejarDeSeguir, guardarCumple, guardarFechaGrupo, hoyLocal } from '@/lib/events'
import { guardarGustos, gustosPorContar, saltearBienvenida, yaAnotoUnDeseo } from '@/lib/bienvenida'
import { avisosPreguntados, borrarSuscripcion, confirmarSuscripcion, guardarSuscripcion, mandarCodazo, marcarCodazosVistos, probarAviso } from '@/lib/codazos'
import { esPasoGustos, gustosDesdeForm } from '@/lib/gustos'
import { hace, novedadesDeAmigos, robarDeseo, type Novedad } from '@/lib/novedades'
import { invitarARegalo, responderInvitacion } from '@/lib/invitaciones'
import { crearSorpresa, editarSorpresa, type ParaElegido } from '@/lib/sorpresas'
import {
  borrarAmigoInvisible, cambiarExcluidos, cambiarGenteDelJuego, cambiarLinkDelJuego, cerrarAltas, crearAmigoInvisible, dejarVolverAlJuego, editarAmigoInvisible,
  invitarAlJuego, marcarYaLoTengo, preguntar, responderJuego, responderPregunta, revelarQuienMeRegalo, sacarDelJuego, sortear, unirsePorLink,
  verAQuienLeRegalo, type DatosJuego,
} from '@/lib/amigo-invisible'
import { esFechaEspecial } from '@/lib/fechas-especiales'
import {
  aceptarLinkDeAmigo, buscarPorUsuario, cambiarUsuario, cancelarSolicitud, dejarDeSerAmigos, normalizarEmail, pedirAmistad,
  pedirAmistadPorMail, responderSolicitud,
} from '@/lib/amigos'
import {
  cancelarRegalo, comprarRegalo, corregirCompra, dejarVolverARegalo, iniciarRegaloGrupal, marcarPagado, pagarParte, posponerRecordatorio,
  sacarDeRegalo, salirDeRegalo, saldarCon, saldarRonda, sumarseARegalo, type CompraResult, type DatosCompra,
} from '@/lib/regalos'
import { esMoneda, parsePesos, partePesos, plata } from '@/lib/pesos'
import { identificado, type Viewer } from '@/lib/types'
import { LARGO, recortar } from '@/lib/limites'
import { NO_SUGERIR_COOKIE, sumarNoSugerir } from '@/lib/no-sugerir'
import { borrarCuenta } from '@/lib/cuenta'
import { esOcasion } from '@/lib/ocasiones'
import { leerOrden, ordenarDeseos } from '@/lib/orden'
import { leerVista, VISTA_COOKIE } from '@/lib/vista'

/**
 * Después de mandar un formulario, a la pantalla que sigue en lugar de la del formulario: atrás (deslizar, el botón del
 * celu) va a donde la persona estaba antes, no al formulario ya mandado ni a la misma pantalla de antes de tocar un botón
 * (ver "Atrás" en lib/volver.ts). Next, desde una acción, apila por defecto: acá es al revés. Lo que es ir a otro lado
 * (tocar un aviso, sumarse a un regalo) apila, con 'push'.
 */
function redirect(url: string, tipo: 'push' | 'replace' = 'replace'): never {
  return redirigir(url, tipo)
}

/** Lo que devuelven los formularios que muestran un mensaje (con useActionState). */
export type EstadoForm = { error: string } | null

const str = (fd: FormData, k: string) => {
  const v = fd.get(k)
  return typeof v === 'string' && v.trim() ? v.trim() : undefined
}

/** Un número entero de un campo oculto (lo que mostraba la pantalla); si no vino, undefined. */
const entero = (fd: FormData, k: string) => {
  const v = str(fd, k)
  return v && /^-?\d{1,12}$/.test(v) ? Number(v) : undefined
}

/** Solo rutas de la app ("/l/…"), nunca a otro sitio. */
const rutaPropia = (v?: string) => (v && v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') ? v : '/')

/** La lista del link para regalar. Un token que no puede ser (armado a mano, con un \u0000) no es de ninguna. */
async function listaDeToken(token: string): Promise<string | null> {
  if (!esToken(token)) return null
  const [row] = await db.select({ id: lists.id }).from(lists).where(eq(lists.shareToken, token))
  return row?.id ?? null
}

/** La lista del deseo, si el deseo es de la lista de ese token. Un id que no es de un deseo no es de ninguna. */
async function listaDelItem(itemId: string, token: string): Promise<string | null> {
  if (!esUuid(itemId) || !esToken(token)) return null
  const [row] = await db.select({ id: lists.id }).from(items)
    .innerJoin(lists, eq(items.listId, lists.id))
    .where(and(eq(items.id, itemId), eq(lists.shareToken, token)))
  return row?.id ?? null
}

/** Adónde vuelve un formulario de una lista: la página de donde vino (con sus filtros), si es de esa misma lista. */
function volverALista(fd: FormData, token: string) {
  const v = rutaPropia(str(fd, 'volver'))
  const base = `/l/${token}`
  return v === base || v.startsWith(`${base}/`) || v.startsWith(`${base}?`) ? v : base
}

const conParametro = (ruta: string, clave: string, valor: string) => `${ruta}${ruta.includes('?') ? '&' : '?'}${clave}=${valor}`

export async function addItemAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  // Sin listaId va a la lista personal; con listaId, a un grupo del que es dueño.
  const listaId = str(formData, 'listaId')
  // Un aporte en plata tiene su formulario (ver AporteForm). Si algo no vale (lo frena el navegador; llega así sin JS o
  // armado a mano), vuelve a él diciendo qué, con el nombre que había puesto.
  const aporte = esFormDeAporte(formData) ? aporteDesdeForm(formData) : null
  if (aporte && !aporte.ok) {
    const q = new URLSearchParams({ aporte: '1', error: aporte.error, ...(listaId && { lista: listaId }), ...(str(formData, 'titulo') && { titulo: str(formData, 'titulo') }) })
    redirect(`/agregar?${q}`)
  }
  const data = aporte ? aporte.datos : deseoDesdeForm(formData, true)
  if (!data) redirect('/agregar')
  const creado = await createItem(db, session.userId, paraAgregar(data), listaId)
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  // vuelve a la lista con el deseo recién agregado marcado (ver RecienAgregado)
  const agregado = creado ? `?agregado=${creado.id}` : ''
  redirect(listaId && creado ? `/grupos/${listaId}${agregado}` : `/mi-lista${agregado}`)
}

export async function updateItemAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const itemId = str(formData, 'itemId') ?? ''
  const editable = await deseoParaEditar(db, itemId, session.userId)
  if (!editable) redirect('/mi-lista')
  // un aporte en plata se edita con su formulario; lo que no vale (un alias mal escrito) vuelve a él diciendo qué
  const aporte = editable.deseo.tipo === 'aporte' ? aporteDesdeForm(formData) : null
  if (aporte && !aporte.ok) redirect(`/editar/${itemId}?error=${aporte.error}`)
  const data = aporte ? aporte.datos : deseoDesdeForm(formData)
  if (!data) redirect(`/editar/${itemId}`)
  // Al editar, lo que quedó vacío se borra; un link que no es link deja el que había (ver deseoDesdeForm).
  await updateItem(db, itemId, session.userId, data)
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  revalidatePath('/l', 'layout')
  // vuelve a verlo, con los cambios
  redirect(`/deseo/${itemId}`)
}

export async function archiveItemAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const estado = str(formData, 'estado') === 'no_lo_quiero' ? 'no_lo_quiero' : 'lo_tengo'
  await archiveItem(db, str(formData, 'itemId') ?? '', session.userId, estado)
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  revalidatePath('/l', 'layout')
  // desde la pantalla del deseo, que archivado ya no se abre, vuelve a su lista
  const volver = str(formData, 'volver')
  if (volver) redirect(rutaPropia(volver))
}

/** "Volver a mi lista" desde Archivados. */
/** "Eliminar" desde Editar (ver borrarDeseo): vuelve a su lista (la propia o la del grupo), que dice que lo eliminó. */
export async function borrarDeseoAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const itemId = str(formData, 'itemId') ?? ''
  const editable = await deseoParaEditar(db, itemId, session.userId)
  if (editable) await borrarDeseo(db, itemId, session.userId)
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  revalidatePath('/l', 'layout')
  revalidatePath('/inicio')
  redirect(editable?.grupo ? `/grupos/${editable.grupo.id}?eliminado=1` : `/mi-lista${editable ? '?eliminado=1' : ''}`)
}

export async function restoreItemAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await restoreItem(db, str(formData, 'itemId') ?? '', session.userId)
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  revalidatePath('/l', 'layout')
}

const uno = (v: string | undefined) => (v === 'grupal' ? 'grupal' : 'suelto')

/**
 * "¿Qué te regalaron?": los deseos que tildó pasan a Recibidos, todos de una vez (ver marcarRecibidos), y va a "Listo" con
 * cuántos marcó. Con aca (uno solo, desde Recibidos en Mi lista), se queda donde está y la tarjeta del cumple no se cierra.
 */
export async function marcarRecibidosAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const aca = !!str(formData, 'aca')
  const ids = formData.getAll('itemId').filter((v): v is string => typeof v === 'string')
  const marcados = await marcarRecibidos(db, session.userId, ids, new Date(), { cerrar: !aca })
  revalidatePath('/mi-lista')
  revalidatePath('/l', 'layout')
  revalidatePath('/regalos')
  revalidatePath('/inicio')
  if (!aca) redirect(marcados === null ? '/mi-lista' : `/mi-lista/recibidos?listo=${marcados}`)
}

/** "Ahora no" en la tarjeta de después del cumple: no vuelve para ese cumple (ver cerrarPostEvento). */
export async function cerrarPostEventoAction() {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await cerrarPostEvento(db, session.userId)
  revalidatePath('/mi-lista')
}

/** "Contarle a Euge que fue tuyo", en Tus regalos (ver revelarRegalo): tipo e id, el claim suelto o el regalo grupal. */
export async function revelarRegaloAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await revelarRegalo(db, session.userId, uno(str(formData, 'tipo')), str(formData, 'id') ?? '')
  revalidatePath('/regalos')
  revalidatePath('/mi-lista')
}

/** "Mandarle gracias" a quien le contó que un regalo fue suyo (ver agradecer): una vez por regalo. */
export async function agradecerAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await agradecer(db, session.userId, uno(str(formData, 'tipo')), str(formData, 'id') ?? '', str(formData, 'de') ?? '')
  revalidatePath('/mi-lista')
  revalidatePath('/deseo', 'layout')
}

export async function updatePriorityAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const p = str(formData, 'prioridad')
  if (p !== 'mucho' && p !== 'gustaria' && p !== 'suelta') return
  await updateItem(db, str(formData, 'itemId')!, session.userId, { prioridad: p })
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
}

/** Cuadrícula o lista (ver ElegirVista): para todas las listas, un año. Al cambiar la cookie, la pantalla se vuelve a armar. */
export async function elegirVistaAction(formData: FormData) {
  ;(await cookies()).set(VISTA_COOKIE, leerVista(str(formData, 'vista') ?? undefined), {
    path: '/', maxAge: 31536000, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
  })
}

/**
 * Soltar un deseo en otro lugar de la lista (ver ListaDelDueno): el orden entero, como quedó en la pantalla. listId: la
 * personal o una en común (de la que es dueño o co-dueño, ver ordenarDeseos).
 */
export async function ordenarDeseosAction(listId: string, orden: string) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const grupos = leerOrden(orden)
  if (!grupos || !(await ordenarDeseos(db, session.userId, listId, grupos))) return
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  revalidatePath('/l', 'layout')
}

/**
 * La fecha del formulario de un grupo: la del cumple (cumple=1: día y mes, ver fechaDeCumple) o la elegida en el
 * calendario. invalida: escribió algo que no es una fecha que exista (el 31 de abril, o el día sin el mes).
 */
function fechaDelForm(fd: FormData, esCumple = fd.get('cumple') === '1'): { esCumple: boolean; fecha: string | null; invalida: boolean } {
  if (esCumple) {
    const fecha = fechaDeCumple(numero(fd, 'dia'), numero(fd, 'mes'))
    return { esCumple: true, fecha, invalida: !fecha && !!(str(fd, 'dia') || str(fd, 'mes')) }
  }
  const fecha = str(fd, 'fecha') ?? null
  return { esCumple: false, fecha, invalida: !!fecha && !fechaDeGrupoValida(fecha) }
}

/** Los amigos tildados en "¿Con quién la armás?". */
const amigosElegidos = (fd: FormData) => fd.getAll('amigo').filter((v): v is string => typeof v === 'string' && esUuid(v))

export async function createGroupAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const nombre = recortar(str(formData, 'nombre') ?? '', LARGO.nombreGrupo)
  if (!nombre) redirect('/grupos/nuevo')
  // Para qué es (ver ocasiones.ts): lo eligió en el primer paso. Si es un cumple, la fecha es día y mes; si no, una del
  // calendario. Sin ocasión (un formulario de antes), lo que diga "cumple", como siempre.
  const elegida = str(formData, 'ocasion')
  const ocasion = esOcasion(elegida) ? elegida : undefined
  const { esCumple, fecha, invalida } = fechaDelForm(formData, ocasion ? ocasion === 'cumple' : undefined)
  // Una fecha que no existe (un navegador sin calendario, un pedido armado) no frena el grupo: se crea sin fecha y la
  // pantalla del grupo avisa, con la fecha abierta para elegir otra. Todo en un alta: nunca queda un grupo a medias.
  const id = await crearGrupo(db, session.userId, {
    nombre, descripcion: recortar(str(formData, 'descripcion') ?? '', LARGO.descripcionGrupo) || undefined,
    eventoFecha: fecha, eventoAnual: formData.get('anual') === 'on', esCumple, ocasion, fotoUrl: str(formData, 'foto'),
    parentesco: parentescoDelForm(str(formData, 'parentesco'), str(formData, 'parentescoOtro')),
  })
  // a los amigos elegidos les llega el aviso; con la lista ya creada, que no llegue uno no la frena
  const invitados = await invitarAGrupo(db, id, session.userId, amigosElegidos(formData)).catch(() => [])
  revalidatePath('/mi-lista')
  revalidatePath('/eventos')
  redirect(invalida ? `/grupos/${id}?fecha=invalida` : invitados.length ? `/grupos/${id}?nuevo=invitados` : `/grupos/${id}`)
}

export async function setGroupDateAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const id = str(formData, 'grupoId') ?? ''
  if (!esUuid(id)) return
  const quitar = !!formData.get('quitar')
  const { esCumple, fecha, invalida } = fechaDelForm(formData)
  if (!quitar && (invalida || (esCumple && !fecha))) redirect(`/grupos/${id}?fecha=invalida`)
  await guardarFechaGrupo(db, id, session.userId, quitar ? null : fecha, formData.get('anual') === 'on', undefined, esCumple)
  revalidatePath(`/grupos/${id}`)
  revalidatePath('/eventos')
  // sin el aviso de una fecha inválida anterior, si quedó en la dirección
  redirect(`/grupos/${id}`)
}

/** La foto del grupo, ya subida (ver FotoDeLista); sin foto, la quita. Se queda en la pantalla. */
export async function setGroupPhotoAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const id = str(formData, 'grupoId') ?? ''
  await guardarFotoGrupo(db, id, session.userId, str(formData, 'foto') ?? null)
  revalidatePath(`/grupos/${id}`)
  revalidatePath('/gente')
  revalidatePath('/eventos')
  revalidatePath('/l', 'layout')
}

/** "¿Qué es para vos?" en un grupo: cada dueño el suyo. */
export async function setParentescoAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const id = str(formData, 'grupoId') ?? ''
  await guardarParentesco(db, id, session.userId, parentescoDelForm(str(formData, 'parentesco'), str(formData, 'parentescoOtro')))
  revalidatePath(`/grupos/${id}`)
  revalidatePath('/gente')
  revalidatePath('/eventos')
  revalidatePath('/l', 'layout')
  if (esUuid(id)) redirect(`/grupos/${id}`)
}

/** Desde el grupo: avisarles a más amigos que los sumaron (ver invitarAGrupo). */
export async function invitarAlGrupoAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const id = str(formData, 'grupoId') ?? ''
  const invitados = await invitarAGrupo(db, id, session.userId, amigosElegidos(formData))
  revalidatePath(`/grupos/${id}`)
  if (invitados.length) redirect(`/grupos/${id}?nuevo=invitados`)
}

/**
 * Un deseo para empezar, en una lista en común recién armada ("Vajilla", "Pañales": los de su ocasión, ver
 * sumarDeseoSugerido): se suma con un toque y se queda en la pantalla, para seguir con el que sigue.
 */
export async function sumarDeseoSugeridoAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const id = str(formData, 'grupoId') ?? ''
  await sumarDeseoSugerido(db, session.userId, id, str(formData, 'titulo') ?? '')
  revalidatePath(`/grupos/${id}`)
  revalidatePath('/l', 'layout')
}

/** "Agregar" la lista en común de un amigo a tu gente (y su cumple a tus Eventos). */
export async function agregarListaAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await agregarListaDeAmigo(db, session.userId, str(formData, 'listId') ?? '')
  revalidatePath('/gente')
  revalidatePath('/eventos')
  revalidatePath('/inicio')
}

const numero = (fd: FormData, k: string) => { const v = Number(str(fd, k)); return Number.isInteger(v) && v > 0 ? v : null }

/**
 * "Tu cumple" en Perfil. Se borra solo con "Quitar": un envío con los campos vacíos (un segundo "Guardar" después de que el
 * formulario volvió a como estaba) no lo borra. Si falta el día o el mes, o la fecha no existe, vuelve con el aviso
 * (antes no se guardaba y no decía nada).
 */
export async function saveBirthdayAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const [dia, mes] = [numero(formData, 'dia'), numero(formData, 'mes')]
  const ok = formData.get('quitar')
    ? await guardarCumple(db, session.userId, null, null)
    : dia !== null && mes !== null && await guardarCumple(db, session.userId, dia, mes)
  revalidatePath('/perfil')
  revalidatePath('/eventos')
  if (!ok) redirect('/perfil?cumple=invalido#cumple')
  // si arriba quedó el aviso de un intento anterior, se va
  if (str(formData, 'conAviso')) redirect('/perfil#cumple')
}

/**
 * La bienvenida, una sola pantalla: su cumple, o "Ahora no". De ahí va a anotar su primer deseo (o a su lista, si ya tenía
 * alguno: lo compartió a GiftR desde una tienda antes de pasar por acá). Por los avisos se le pregunta después, cuando ya
 * anotó algo (ver preguntarAvisos).
 */
export async function bienvenidaAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  if (!formData.has('ahoraNo')) {
    // los dos vacíos no es un error (lo deja para después); uno sin el otro, o un día que no existe, vuelve con el aviso
    const ok = await guardarCumple(db, session.userId, numero(formData, 'dia'), numero(formData, 'mes'))
    if (!ok) redirect('/bienvenida?cumple=invalido')
    revalidatePath('/perfil')
    revalidatePath('/eventos')
  }
  await saltearBienvenida(db, session.userId)
  revalidatePath('/mi-lista')
  revalidatePath('/inicio')
  redirect(await yaAnotoUnDeseo(db, session.userId) ? '/mi-lista' : '/agregar')
}

/** De dónde se abrió un paso de los gustos, para volver ahí al guardar (ver VolverGustos en BienvenidaForm). */
const VUELTAS_GUSTOS = ['listo', 'listo-perfil', 'lista'] as const

/** Editar un paso de los gustos (desde Tus gustos, "¡Todo listo!" o la tarjeta de Mi lista): guarda lo elegido. */
export async function saveGustosAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const gustos = gustosDesdeForm(formData)
  await guardarGustos(db, session.userId, gustos)
  // los dos vacíos lo borran (los campos vienen con el cumple guardado); uno sin el otro, o uno que no existe, no se guarda
  const cumpleOk = !formData.has('dia') || await guardarCumple(db, session.userId, numero(formData, 'dia'), numero(formData, 'mes'))
  revalidatePath('/perfil')
  revalidatePath('/perfil/gustos')
  revalidatePath('/eventos')
  revalidatePath('/mi-lista')
  // Con el cumple que no se guardó, al mismo paso a avisar.
  const solo = str(formData, 'solo')
  if (esPasoGustos(solo)) {
    const volver = VUELTAS_GUSTOS.find((v) => v === str(formData, 'volver')) ?? null
    if (!cumpleOk) redirect(`/perfil/gustos/${solo}?cumple=invalido${volver ? `&volver=${volver}` : ''}`)
    if (volver === 'lista') {
      // Desde la tarjeta "Contá tus gustos" de Mi lista: sigue por el próximo que falta y, cuando no queda ninguno más
      // adelante, termina en "¡Todo listo!" con todo lo que contó.
      const { siguiente } = gustosPorContar(gustos, solo)
      redirect(siguiente ? `/perfil/gustos/${siguiente}?volver=lista` : '/bienvenida/listo')
    }
    redirect(volver === 'listo' ? '/bienvenida/listo' : volver === 'listo-perfil' ? '/bienvenida/listo?desde=perfil' : `/perfil/gustos?guardado=${solo}`)
  }
  // Sin un paso: el formulario entero de la bienvenida de antes (los ocho pasos), de una pestaña que quedó abierta. Ya se
  // guardó todo: sigue como la bienvenida de ahora, a su primer deseo o a su lista (volver=perfil: la había abierto desde
  // Perfil). Con el cumple que no se guardó, a Perfil, que avisa al lado de su cumple.
  if (!cumpleOk) redirect('/perfil?cumple=invalido#cumple')
  if (str(formData, 'volver') === 'perfil') redirect('/perfil/gustos')
  redirect(await yaAnotoUnDeseo(db, session.userId) ? '/mi-lista' : '/agregar')
}

export async function joinGroupAction(formData: FormData) {
  const invite = str(formData, 'invite') ?? ''
  // una invitación que no puede ser no es de ningún grupo (y no se arma una dirección con lo que vino)
  if (!esToken(invite)) redirect('/mi-lista')
  const session = await auth()
  if (!session?.userId) redirect(`/grupos/unirme/${invite}`)
  const id = await unirseAGrupo(db, invite, session.userId)
  if (!id) redirect('/mi-lista')
  // qué es la lista para él, si lo dijo al sumarse
  const parentesco = parentescoDelForm(str(formData, 'parentesco'), str(formData, 'parentescoOtro'))
  if (parentesco) await guardarParentesco(db, id, session.userId, parentesco)
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  redirect(`/grupos/${id}`)
}

export async function leaveGroupAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await salirDeGrupo(db, str(formData, 'grupoId') ?? '', session.userId)
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  redirect('/mi-lista')
}

/** "Se sumó por error": un dueño saca a alguien que se sumó después que él (deja de editar y sigue ciego) y cambia la invitación. */
export async function removeMemberAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const id = str(formData, 'grupoId') ?? ''
  const sacado = await sacarDelGrupo(db, id, session.userId, str(formData, 'userId') ?? '')
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  if (sacado) redirect(`/grupos/${id}?nuevo=sacado`)
}

/** "Generar un link de invitación nuevo": el anterior deja de servir para sumarse al grupo. */
export async function newInviteAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const id = str(formData, 'grupoId') ?? ''
  const nuevo = await nuevaInvitacion(db, id, session.userId)
  revalidatePath(`/grupos/${id}`)
  if (nuevo) redirect(`/grupos/${id}?nuevo=invitacion`)
}

/**
 * "Cambiar el link para regalar" de la lista personal (desde Perfil) o de un grupo (con grupoId): el anterior deja de
 * andar y hay que volver a compartirlo.
 */
export async function newShareLinkAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const grupoId = str(formData, 'grupoId')
  const listId = grupoId ?? (await asegurarListaPropia(db, session.userId))?.id
  const nuevo = listId ? await cambiarLinkParaRegalar(db, listId, session.userId) : null
  revalidatePath('/mi-lista')
  revalidatePath('/perfil')
  revalidatePath('/grupos', 'layout')
  revalidatePath('/l', 'layout')
  if (nuevo) redirect(grupoId ? `/grupos/${grupoId}?nuevo=regalar` : '/perfil?nuevo=regalar')
}

/**
 * "Solo con cuenta se ve quién reservó", de la lista personal (desde Mi lista) o de una en común (con grupoId): prendida
 * (prendida=1), quien entra sin cuenta ve qué está ocupado pero no por quién.
 */
export async function nombresSoloConCuentaAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const listId = str(formData, 'grupoId') ?? (await asegurarListaPropia(db, session.userId))?.id
  if (listId) await guardarNombresSoloConCuenta(db, listId, session.userId, str(formData, 'prendida') === '1')
  revalidatePath('/mi-lista')
  revalidatePath('/grupos', 'layout')
  revalidatePath('/l', 'layout')
}

/** Saca una lista de Tu gente (y su cumple o fecha de Eventos). */
export async function unfollowAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await dejarDeSeguir(db, session.userId, str(formData, 'listId') ?? '')
  revalidatePath('/gente')
  revalidatePath('/eventos')
}

/**
 * El que mira. Si no se sabe quién es y el formulario trae un nombre, lo anota como invitado
 * (con la cookie firmada). Un nombre vacío o muy largo vuelve con el motivo, para mostrárselo.
 * Anotarse con su nombre en una lista es decir que no es suya: ve lo que reservaron los demás ahí (y solo ahí).
 * nuevo: se anotó recién, con este mismo envío (hasta ahora no veía qué estaba reservado).
 * Un navegador que ya tiene su invitado sigue con ese (no se anota otro), y los nuevos tienen tope: por navegador
 * (INVITADOS_POR_NAVEGADOR) y por lista (ver anotarInvitado). Si no, cada nombre inventado eran 10 reservas más.
 */
async function viewerIdentificandoGuest(
  formData: FormData, listId: string,
): Promise<{ ok: true; viewer: Viewer; nuevo: boolean } | { ok: false; motivo: 'vacio' | 'largo' | 'tope'; error: string }> {
  const viewer = await getViewer()
  if (identificado(viewer) || !formData.has('nombre')) return { ok: true, viewer, nuevo: false }
  const v: NombreValidado = validarNombre(formData.get('nombre'))
  if (!v.ok) return v
  const jar = await cookies()
  // el día de acá: a la medianoche de Argentina la cuenta del navegador empieza de nuevo
  const hoy = hoyLocal().toISOString().slice(0, 10)
  if (anotadosHoy(jar.get(ANOTADOS_COOKIE)?.value, hoy) >= INVITADOS_POR_NAVEGADOR) {
    return { ok: false, motivo: 'tope', error: 'Hoy ya se anotó mucha gente desde este dispositivo: entrá con Google para reservar.' }
  }
  const guest = await anotarInvitado(db, v.nombre, listId)
  if (!guest) return { ok: false, motivo: 'tope', error: 'Hoy ya se anotó mucha gente en esta lista: entrá con Google para reservar.' }
  jar.set(GUEST_COOKIE, firmarInvitado(guest.id), OPCIONES_COOKIE_INVITADO)
  jar.set(ANOTADOS_COOKIE, sumarAnotado(jar.get(ANOTADOS_COOKIE)?.value, hoy), OPCIONES_COOKIE_INVITADO)
  // las cuentas anotadas duran desde ahora, como la cookie nueva: si vencieran antes, la dueña sin su sesión volvería a
  // ver como regaladora la lista que este invitado abrió
  renovarCuentas(jar)
  // con las cuentas que tuvieron sesión acá: en sus listas, este invitado nuevo tampoco ve nada
  return { ok: true, viewer: viewerSinSesion(guest.id, jar.get(CUENTAS_COOKIE)?.value), nuevo: true }
}

export async function reserveAction(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const token = str(formData, 'token') ?? ''
  const itemId = str(formData, 'itemId') ?? ''
  const listId = await listaDelItem(itemId, token)
  if (!listId) return null
  const quien = await viewerIdentificandoGuest(formData, listId)
  if (!quien.ok) return { error: quien.error }
  // ¿Veía qué estaba reservado cuando tocó "Reservar"? La abuela abre el link sin anotarse y ve todos los deseos como
  // libres (puede ser la dueña sin su sesión); elige el Termo, que Rodri reservó la semana pasada, y pone su nombre. Lo
  // mismo un invitado que todavía no dijo que esta lista no es suya. Se mira antes de reservar: reservar ya le abre la lista.
  const veia = !!quien.viewer.userId || (!quien.nuevo && (await accesoALista(db, listId, quien.viewer)) === 'regalador')
  const r = await reserveItem(db, itemId, quien.viewer)
  revalidatePath(`/l/${token}`)
  revalidatePath(`/l/${token}/item/${itemId}`)
  const volver = volverALista(formData, token)
  // Un doble toque manda el segundo envío con la reserva del primero ya hecha: reserveItem le devuelve esa.
  if (r.ok) {
    // Desde la lista (avisar): vuelve parado en ese deseo, con el cartel de hasta cuándo es suyo y qué sigue (y sin el de
    // una reserva anterior que no salió). Sin sumar una página al historial: reservar no es ir a otro lado.
    if (str(formData, 'avisar')) redirect(`${conParametro(volver, 'reservado', itemId)}#deseo-${itemId}`)
    // si arriba quedó el cartel de una reserva anterior que no salió (?reserva=), se va
    if (str(formData, 'conCartel')) redirect(volver)
    return null
  }
  // Por qué no se pudo va en la página (?reserva=…), no en el formulario: al recargar, ese deseo ya no tiene
  // el botón (lo agarró otro, o recién ahora se ven los estados) y el mensaje se iría con él.
  // Sin lugar: si no veía los estados, no se lo ganó nadie de mano (decirle "recién lo reservó otra persona" sería mentirle):
  // ya estaba elegido y recién ahora lo ve. Si los veía, sí: se lo reservaron mientras miraba.
  const motivo = r.reason === 'sin_stock' && !veia ? 'ya_elegido' : r.reason
  // Se vuelve a la misma página, con sus filtros; del detalle, a la lista si el deseo ya no está.
  const sigue = r.reason === 'sin_stock' || r.reason === 'sin_identidad' || r.reason === 'muchas'
  redirect(conParametro(sigue || !volver.startsWith(`/l/${token}/item/`) ? volver : `/l/${token}`, 'reserva', motivo))
}

/** "¿Quién sos?" arriba de una lista: se anota con su nombre (sin reservar nada) y pasa a ver la coordinación. */
export async function identificarseAction(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const token = str(formData, 'token') ?? ''
  const listId = await listaDeToken(token)
  if (!listId) return null
  const quien = await viewerIdentificandoGuest(formData, listId)
  if (!quien.ok) return { error: quien.error }
  revalidatePath(`/l/${token}`, 'layout')
  return null
}

/** "No es mía: ver lo reservado": un invitado que se anotó en otra lista dice que esta tampoco es suya. */
export async function verLoReservadoAction(formData: FormData) {
  const token = str(formData, 'token') ?? ''
  const [listId, viewer] = await Promise.all([listaDeToken(token), getViewer()])
  if (!listId || !viewer.guestId) return
  await abrirListaAInvitado(db, viewer.guestId, listId)
  revalidatePath(`/l/${token}`, 'layout')
}

/** "Entrar con Google" desde una lista o un deseo: vuelve a la misma página. */
export async function entrarConGoogleAction(formData: FormData) {
  await signIn('google', { redirectTo: rutaPropia(str(formData, 'volver')) })
}

/**
 * "Cerrar sesión" (Perfil) o "¿No sos X?" (en una lista): este navegador se olvida del que está ahora.
 * Con sesión de Google, la cierra y nada más: la cookie de un invitado que no se unió a la cuenta es de otra persona
 * (o de la misma, que todavía no dijo que era ella) y borrarla dejaría sus reservas sin nadie que las maneje.
 * Queda anotado que esta cuenta usó el navegador: en sus listas, ese invitado ya no ve la capa oculta.
 * Sin sesión (o con la de un usuario que ya no existe), borra la cookie de invitado (la pantalla pide confirmarlo antes).
 */
export async function salirAction(formData: FormData) {
  const volver = rutaPropia(str(formData, 'volver'))
  const [session, jar] = await Promise.all([auth(), cookies()])
  if (session?.userId) {
    // los avisos de esta cuenta dejan de llegar a este dispositivo (ver PUSH_COOKIE)
    const push = jar.get(PUSH_COOKIE)?.value
    if (push) {
      await borrarSuscripcion(db, session.userId, push)
      jar.delete(PUSH_COOKIE)
    }
    if (await existeUsuario(db, session.userId)) anotarCuenta(jar, session.userId)
    else {
      // la sesión de un usuario que ya no está en la base: la pantalla lo mostraba como el invitado (ver getViewer) y
      // le ofrecía "Salir igual"; si solo se cerrara la sesión vieja, el primer toque parecería no hacer nada
      jar.delete(GUEST_COOKIE)
      jar.delete(NO_SOY_COOKIE)
    }
    await signOut({ redirectTo: volver })
    return
  }
  jar.delete(GUEST_COOKIE)
  jar.delete(NO_SOY_COOKIE)
  revalidatePath(volver, 'layout')
  redirect(volver)
}

/**
 * "Borrar mi cuenta" (Perfil → /perfil/borrar): con la palabra escrita (no alcanza un toque de más), borra todo lo suyo
 * (ver borrarCuenta), cierra la sesión y lo deja en la portada. No se anota la cuenta en este navegador como al cerrar
 * sesión (ver salirAction): ya no hay listas suyas que cuidar, y su id no queda en ningún lado.
 */
export async function borrarCuentaAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  if ((str(formData, 'confirmar') ?? '').toUpperCase() !== 'BORRAR') redirect('/perfil/borrar?aviso=palabra#confirmar')
  let borrada = false
  try {
    borrada = await borrarCuenta(db, session.userId)
  } catch (e) {
    console.error('No se pudo borrar la cuenta:', e)
  }
  // no se borró nada (va todo junto o nada): que lo sepa y pueda probar de nuevo. Si ya no existía (la borró recién
  // desde otro dispositivo), solo queda cerrar esta sesión.
  if (!borrada && await existeUsuario(db, session.userId)) redirect('/perfil/borrar?aviso=error#confirmar')
  revalidatePath('/', 'layout')
  await signOut({ redirectTo: '/?cuenta=borrada' })
}

/**
 * Al abrir la app con una sesión que todavía no está anotada en este navegador (la de antes de que se anotaran, que
 * nunca pasó por el login de ahora): se anota, así cuando venza la sesión sus listas siguen protegidas (ver accesoALista).
 */
export async function anotarCuentaAction() {
  const session = await auth()
  if (!session?.userId) return
  const jar = await cookies()
  if (!cuentaAnotada(jar, session.userId)) anotarCuenta(jar, session.userId)
}

/** "Sí, soy yo": el invitado de este navegador se une a la cuenta (sus reservas, comentarios y avisos pasan a ella). */
export async function unirInvitadoAction() {
  const session = await auth()
  if (!session?.userId) return
  const jar = await cookies()
  anotarCuenta(jar, session.userId)
  const guestId = leerInvitado(jar.get(GUEST_COOKIE)?.value)
  // si falla, la cookie queda y la pregunta sigue ahí para volver a intentar
  if (guestId) await unirInvitadoACuenta(db, guestId, session.userId)
  jar.delete(GUEST_COOKIE)
  jar.delete(NO_SOY_COOKIE)
  revalidatePath('/', 'layout')
}

/** "No soy yo": el invitado queda como estaba (es de otra persona que usa este navegador) y no se pregunta más. */
export async function noSoyElInvitadoAction() {
  const session = await auth()
  if (!session?.userId) return
  const jar = await cookies()
  // la cookie del invitado sigue, pero en las listas de esta cuenta ya no ve nada (puede ser ella, después de salir)
  anotarCuenta(jar, session.userId)
  const guestId = leerInvitado(jar.get(GUEST_COOKIE)?.value)
  if (guestId) jar.set(NO_SOY_COOKIE, sumarNoSoy(jar.get(NO_SOY_COOKIE)?.value, guestId, session.userId), OPCIONES_COOKIE_INVITADO)
  revalidatePath('/', 'layout')
}

/**
 * Lo que cambió una reserva. Sin token viene del cartel "¿Conseguiste…?" de alguien que no tiene el link de ahora (está en
 * Mi lista, en el grupo o en otra lista): que el cartel se vaya donde esté.
 */
function revalidarReserva(token: string, itemId: string) {
  if (!token) return revalidatePath('/', 'layout')
  revalidatePath(`/l/${token}`)
  revalidatePath(`/l/${token}/item/${itemId}`)
}

export async function boughtAction(formData: FormData) {
  const viewer = await getViewer()
  const [token, itemId] = [str(formData, 'token') ?? '', str(formData, 'itemId') ?? '']
  // Volver a reservar una que venció pide lo mismo que reservar: el deseo, con el link para regalar de ahora (ver markBought).
  const conLink = esUuid(itemId) && !!(await listaDelItem(itemId, token))
  const r = await markBought(db, str(formData, 'claimId') ?? '', viewer, str(formData, 'nota'), conLink ? itemId : undefined)
  revalidarReserva(token, itemId)
  // la reserva había vencido y el lugar ya lo tomó otro: que se entere, en vez de que no pase nada
  if (!r.ok && r.reason === 'sin_lugar') redirect(`/l/${token}/item/${itemId}?reserva=vencida`)
}

const ERRORES_APORTE = {
  propio: 'En tu propia lista no podés anotar un aporte.',
  archivado: 'Ese deseo ya no está en la lista.',
  no_existe: 'Ese deseo ya no está en la lista.',
  sin_identidad: 'Para anotarlo, decinos quién sos.',
  monto: 'Poné cuánto aportaste en pesos, por ejemplo $20.000. Si preferís no decirlo, dejalo vacío.',
} as const

/**
 * "Ya aporté", en un deseo de aporte en plata (ver aportar): queda anotado para él (en Tus regalos) y para los demás que
 * regalan; al dueño no le llega nada. Con cuánto, si lo quiso decir. Sin nombre todavía, lo pide el mismo formulario y lo
 * anota como invitado, como al reservar.
 */
export async function aportarAction(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const token = str(formData, 'token') ?? ''
  const itemId = str(formData, 'itemId') ?? ''
  const listId = await listaDelItem(itemId, token)
  if (!listId) return null
  const monto = montoDelAporte(formData.get('monto'))
  if (monto === undefined) return { error: ERRORES_APORTE.monto }
  const quien = await viewerIdentificandoGuest(formData, listId)
  if (!quien.ok) return { error: quien.error }
  const r = await aportar(db, itemId, quien.viewer, monto)
  revalidatePath(`/l/${token}`)
  revalidatePath(`/l/${token}/item/${itemId}`)
  revalidatePath('/regalos')
  return r.ok ? null : { error: ERRORES_APORTE[r.reason] }
}

/** "Me equivoqué, no aporté": el aporte propio deja de figurar (ver deshacerAporte). */
export async function deshacerAporteAction(formData: FormData) {
  const viewer = await getViewer()
  const [token, itemId] = [str(formData, 'token') ?? '', str(formData, 'itemId') ?? '']
  await deshacerAporte(db, str(formData, 'claimId') ?? '', viewer)
  revalidatePath(`/l/${token}`)
  revalidatePath(`/l/${token}/item/${itemId}`)
  revalidatePath('/regalos')
}

/** "Me equivoqué, no lo compré": la compra suelta vuelve a ser una reserva (si no tiene ya el tope de reservas en la lista). */
export async function unboughtAction(formData: FormData) {
  const viewer = await getViewer()
  const [token, itemId] = [str(formData, 'token') ?? '', str(formData, 'itemId') ?? '']
  const r = await desmarcarComprado(db, str(formData, 'claimId') ?? '', viewer)
  revalidatePath(`/l/${token}`)
  revalidatePath(`/l/${token}/item/${itemId}`)
  if (!r.ok && r.reason === 'muchas' && (await listaDelItem(itemId, token))) redirect(`/l/${token}/item/${itemId}?reserva=muchas_deshacer`)
}

export async function releaseAction(formData: FormData) {
  const viewer = await getViewer()
  await releaseClaim(db, str(formData, 'claimId') ?? '', viewer)
  revalidarReserva(str(formData, 'token') ?? '', str(formData, 'itemId') ?? '')
}

export async function commentAction(formData: FormData) {
  const viewer = await getViewer()
  const token = str(formData, 'token')!
  const itemId = str(formData, 'itemId')!
  const listId = await listaDelItem(itemId, token)
  // el hilo es de los que lo ven: un invitado sin cuenta en una lista que muestra los nombres solo con cuenta no lo lee,
  // así que tampoco escribe en él (la sorpresa, siempre con cuenta, tiene su propio control en addComment)
  if (!listId || !(viewer.userId || (await veQuienReservo(db, listId, viewer)))) return
  await addComment(db, itemId, viewer, str(formData, 'texto') ?? '')
  revalidatePath(`/l/${token}/item/${itemId}`)
  revalidatePath(`/sorpresa/${token}`)
}

export async function markNotifsReadAction() {
  await markNotificationsRead(db, await getViewer())
  revalidatePath('/', 'layout')
}

// ---------- Regalo grupal y cuentas (solo con cuenta de Google: las deudas tienen que tener dueño) ----------

async function usuarioRegalador() {
  const session = await auth()
  if (!session?.userId) redirect('/')
  return session.userId
}

function revalidarRegalo(fd: FormData) {
  const token = str(fd, 'token')
  const itemId = str(fd, 'itemId')
  if (token) revalidatePath(`/l/${token}`)
  if (token && itemId) revalidatePath(`/l/${token}/item/${itemId}`)
  // el regalo de una sorpresa está en su página (con el mismo token)
  if (token) revalidatePath(`/sorpresa/${token}`)
  revalidatePath('/cuentas')
  revalidatePath('/perfil')
  revalidatePath('/eventos')
}

export async function startGroupGiftAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const token = str(formData, 'token') ?? ''
  const itemId = str(formData, 'itemId') ?? ''
  if (!(await listaDelItem(itemId, token))) return
  const r = await iniciarRegaloGrupal(db, itemId, userId)
  revalidarRegalo(formData)
  // un regalo en el que está solo cuenta para el tope de reservas (ver tomadasEnLista): que sepa por qué no se armó
  // también el amigo invisible del dueño, que no arma un regalo grupal en su lista (ver iniciarRegaloGrupal)
  if (!r.ok && (r.reason === 'muchas' || r.reason === 'amigo_invisible')) redirect(`/l/${token}/item/${itemId}?reserva=${r.reason}`)
}

/** Los amigos que tildó en el formulario ("amigo", uno por casilla). */
const amigosDelForm = (fd: FormData) => fd.getAll('amigo').filter((v): v is string => typeof v === 'string')

/**
 * "Lo dividimos": arma el regalo grupal (como "Armar regalo grupal") y les propone dividirlo a los amigos que eligió (ver
 * invitarARegalo). Vuelve al deseo, que ya muestra el regalo con a quiénes invitó.
 */
export async function dividirRegaloAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const token = str(formData, 'token') ?? ''
  const itemId = str(formData, 'itemId') ?? ''
  if (!(await listaDelItem(itemId, token))) return
  const r = await iniciarRegaloGrupal(db, itemId, userId)
  if (r.ok) await invitarARegalo(db, r.giftId, userId, amigosDelForm(formData))
  revalidarRegalo(formData)
  // también el amigo invisible del dueño, que no arma un regalo grupal en su lista (ver iniciarRegaloGrupal)
  if (!r.ok && (r.reason === 'muchas' || r.reason === 'amigo_invisible')) redirect(`/l/${token}/item/${itemId}?reserva=${r.reason}`)
}

/** El que organiza les propone dividirlo a más amigos (desde el regalo). */
export async function invitarAmigosAction(formData: FormData) {
  const userId = await usuarioRegalador()
  if (!(await listaDelItem(str(formData, 'itemId') ?? '', str(formData, 'token') ?? ''))) return
  await invitarARegalo(db, str(formData, 'giftId') ?? '', userId, amigosDelForm(formData))
  revalidarRegalo(formData)
}

/** Contestar una propuesta de dividir un regalo (Inicio). Si se suma, va al deseo a ver el regalo. */
export async function responderInvitacionAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const acepta = str(formData, 'acepta') === '1'
  const r = await responderInvitacion(db, userId, str(formData, 'id') ?? '', acepta)
  revalidatePath('/inicio')
  revalidatePath('/regalos')
  revalidatePath('/avisos')
  if (r.ok && acepta) {
    revalidatePath(r.href)
    redirect(`${r.href}?regalo=sumado#regalo`, 'push')
  }
  const desde = str(formData, 'volver') === 'avisos' ? '/avisos' : '/inicio'
  if (!r.ok && r.reason === 'no_se_pudo') redirect(`${desde}?invitacion=no_se_pudo#invitaciones`)
}

/**
 * "Proponerles la sorpresa": un regalo para alguien que no está en su lista (ver crearSorpresa). Para quién: el dueño del
 * link de su lista (se armó desde ahí), un amigo, o alguien sin GiftR (su nombre y, si la saben, la fecha). Va a la sorpresa.
 */
export async function crearSorpresaAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const [lista, amigo, nombre] = [str(formData, 'paraLista'), str(formData, 'paraAmigo'), str(formData, 'paraNombre')]
  const para: ParaElegido | null = lista ? { token: lista } : amigo ? { amigo } : nombre ? { nombre, fecha: str(formData, 'paraFecha') ?? null } : null
  const deseo = deseoDesdeForm(formData, true)
  const r = para && deseo ? await crearSorpresa(db, userId, { para, deseo: paraAgregar(deseo), invitar: amigosDelForm(formData) }) : null
  if (!r?.ok) {
    const volver = lista ? `?para=${encodeURIComponent(lista)}` : amigo ? `?amigo=${encodeURIComponent(amigo)}` : '?sin=1'
    redirect(`/sorpresa/nueva${volver}&error=1`)
  }
  revalidatePath('/inicio')
  revalidatePath('/regalos')
  revalidatePath('/cuentas')
  if (lista) revalidatePath(`/l/${lista}`)
  redirect(`/sorpresa/${r.token}`)
}

/** "Guardar cambios" de una sorpresa: solo quien la armó (ver editarSorpresa). Vuelve a la sorpresa. */
export async function editarSorpresaAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const token = str(formData, 'token') ?? ''
  const deseo = deseoDesdeForm(formData)
  // para alguien sin GiftR vienen su nombre y la fecha (vacía, la saca)
  const deAfuera = formData.has('paraNombre')
  const ok = !!deseo && await editarSorpresa(db, token, userId, {
    deseo, ...(deAfuera && { nombre: str(formData, 'paraNombre') ?? '', fecha: str(formData, 'paraFecha') ?? null }),
  })
  if (!ok) redirect(`/sorpresa/${encodeURIComponent(token)}/editar?error=1`)
  revalidatePath(`/sorpresa/${token}`)
  revalidatePath('/regalos')
  revalidatePath('/inicio')
  redirect(`/sorpresa/${token}`)
}

export async function joinGroupGiftAction(formData: FormData) {
  const userId = await usuarioRegalador()
  // Pide lo mismo que armar uno: el deseo, con el link para regalar de ahora (y el regalo, de ese deseo). Si no, a quien le
  // cambiaron el link para sacarle la lista se sumaría desde la página que le quedó abierta.
  const itemId = str(formData, 'itemId') ?? ''
  if (!(await listaDelItem(itemId, str(formData, 'token') ?? ''))) return
  await sumarseARegalo(db, str(formData, 'giftId') ?? '', userId, itemId)
  revalidarRegalo(formData)
}

export async function leaveGroupGiftAction(formData: FormData) {
  await salirDeRegalo(db, str(formData, 'giftId') ?? '', await usuarioRegalador())
  revalidarRegalo(formData)
}

export async function cancelGroupGiftAction(formData: FormData) {
  await cancelarRegalo(db, str(formData, 'giftId') ?? '', await usuarioRegalador())
  revalidarRegalo(formData)
}

/** "Sacar" a alguien del regalo: solo el encargado (el de la sesión, nunca uno que venga en el formulario). */
export async function removeGroupGiftMemberAction(formData: FormData) {
  await sacarDeRegalo(db, str(formData, 'giftId') ?? '', str(formData, 'miembroId') ?? '', await usuarioRegalador())
  revalidarRegalo(formData)
}

/** "Dejar que vuelva" a alguien que sacó: también solo el encargado de la sesión. */
export async function letBackGroupGiftMemberAction(formData: FormData) {
  await dejarVolverARegalo(db, str(formData, 'giftId') ?? '', str(formData, 'miembroId') ?? '', await usuarioRegalador())
  revalidarRegalo(formData)
}

/** "Sigue en pie" en el recordatorio de cerrar un regalo abierto. */
export async function postponeGroupGiftReminderAction(formData: FormData) {
  await posponerRecordatorio(db, str(formData, 'giftId') ?? '', await usuarioRegalador())
  revalidatePath('/', 'layout')
}

/** Lo que manda CompraGrupalForm: el total, con quiénes vio la división el encargado y, "A mano", la parte de cada uno. */
function compraDesdeForm(formData: FormData): DatosCompra {
  let partes: Record<string, number> | undefined
  if (str(formData, 'modo') === 'manual') {
    partes = {}
    // vacía o en 0 es que no pone, igual que en la pantalla (ver partePesos)
    for (const [k, v] of formData.entries()) {
      if (k.startsWith('parte:') && typeof v === 'string') partes[k.slice(6)] = partePesos(v) ?? Number.NaN
    }
  }
  const moneda = str(formData, 'moneda')
  return {
    total: parsePesos(str(formData, 'total')) ?? 0,
    miembros: formData.getAll('miembro').filter((v): v is string => typeof v === 'string'),
    partes, nota: str(formData, 'nota'), moneda: esMoneda(moneda) ? moneda : 'ARS',
  }
}

const ERRORES_COMPRA = {
  monto_invalido: 'Revisá los montos: tienen que ser números enteros. Si alguien no pone, dejá su parte vacía o en 0.',
  cambiaron: 'Se sumó o se bajó alguien, revisá la división.',
  moneda_pagada: 'Alguien ya te dio plata en la moneda de antes: para cambiarla, primero deshacé ese pago.',
  nada_que_corregir: 'Ya nadie te debe nada de este regalo: no hay nada que corregir.',
  no_permitido: 'No se pudo: puede que ya se haya comprado o cancelado. Recargá la página.',
}

/** Qué no cierra, para el formulario: con las partes, cuánto falta o cuánto sobra. */
function errorDeCompra(r: Exclude<CompraResult, { ok: true }>, p: DatosCompra): string {
  if (r.reason === 'de_la_lista') {
    return `${r.nombre} se sumó a la lista en común después de la compra y ya no ve este regalo: su parte no se puede cambiar. Corregilo "A mano" dejándole ${plata(r.monto, p.moneda)}.`
  }
  if (r.reason !== 'no_suma') return ERRORES_COMPRA[r.reason]
  const suma = Object.values(p.partes ?? {}).reduce((a, b) => a + b, 0)
  return suma < p.total
    ? `Las partes suman ${plata(suma, p.moneda)}: faltan ${plata(p.total - suma, p.moneda)} para llegar a ${plata(p.total, p.moneda)}.`
    : `Las partes suman ${plata(suma, p.moneda)}: te pasaste ${plata(suma - p.total, p.moneda)} de ${plata(p.total, p.moneda)}.`
}

/**
 * "Lo compré" (en el deseo o desde Cuentas). Si no sale, el mensaje va en el formulario, que se queda con lo cargado; la
 * página se vuelve a armar igual (si se sumó alguien, ya aparece en la división).
 */
export async function buyGroupGiftAction(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const p = compraDesdeForm(formData)
  const r = await comprarRegalo(db, str(formData, 'giftId') ?? '', await usuarioRegalador(), p)
  revalidarRegalo(formData)
  return r.ok ? null : { error: errorDeCompra(r, p) }
}

/**
 * "Corregir la compra": lo mismo, sobre un regalo ya comprado (ver corregirCompra). Si sale, o si ya no se puede corregir
 * (se saldó todo mientras tanto), el formulario se va al volver a armar la página y con él su mensaje: cómo salió va en la
 * página (?correccion=, ver CartelCorreccion), como el de una reserva que no sale.
 */
export async function fixGroupGiftAction(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const p = compraDesdeForm(formData)
  const r = await corregirCompra(db, str(formData, 'giftId') ?? '', await usuarioRegalador(), p)
  revalidarRegalo(formData)
  if (r.ok || r.reason === 'nada_que_corregir') {
    const token = str(formData, 'token')
    const itemId = str(formData, 'itemId')
    redirect(`${token && itemId && esUuid(itemId) ? `/l/${encodeURIComponent(token)}/item/${itemId}` : '/cuentas'}?correccion=${r.ok ? 'ok' : r.reason}`)
  }
  return { error: errorDeCompra(r, p) }
}

/** monto: la parte que mostraba la pantalla (ver marcarPagado). */
export async function markPaidAction(formData: FormData) {
  const userId = await usuarioRegalador()
  await marcarPagado(db, str(formData, 'giftId') ?? '', str(formData, 'deudorId') ?? '', userId, str(formData, 'pagado') !== '0', entero(formData, 'monto'))
  revalidarRegalo(formData)
}

/** neto: lo que decía el botón (ver saldarCon), en la moneda de esa tarjeta. */
export async function settleUpAction(formData: FormData) {
  const moneda = str(formData, 'moneda')
  await saldarCon(db, await usuarioRegalador(), str(formData, 'otroId') ?? '', entero(formData, 'neto'), esMoneda(moneda) ? moneda : 'ARS')
  revalidarRegalo(formData)
}

/**
 * "Le pagué una parte" / "Me pagó una parte" (ver pagarParte): monto es lo que escribió, de lo que decía la tarjeta (neto,
 * en su moneda). Si no sale, el mensaje queda en el formulario.
 */
export async function payPartAction(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const userId = await usuarioRegalador()
  const enForm = str(formData, 'moneda')
  const moneda = esMoneda(enForm) ? enForm : 'ARS'
  const neto = entero(formData, 'neto')
  const monto = parsePesos(str(formData, 'monto')) ?? 0
  const r = await pagarParte(db, userId, str(formData, 'otroId') ?? '', monto, neto, moneda)
  revalidarRegalo(formData)
  if (r.ok) return null
  if (r.reason === 'cambiaron') return { error: 'Las cuentas cambiaron mientras tanto: fijate cuánto es ahora y anotalo de nuevo.' }
  if (r.reason === 'no_permitido') return { error: 'Ya no hay nada para saldar acá.' }
  const todo = Math.abs(neto ?? 0)
  return { error: monto > todo && todo ? `Es más de ${neto! < 0 ? 'lo que le debés' : 'lo que te debe'} (${plata(todo, moneda)}).` : 'Poné cuánto fue.' }
}

/** "Marcar como saldado" una ronda (ver saldarRonda): clave y monto, los que mostraba la pantalla. */
export async function settleRoundAction(formData: FormData) {
  const moneda = str(formData, 'moneda')
  await saldarRonda(db, await usuarioRegalador(), str(formData, 'clave') ?? '', entero(formData, 'monto') ?? 0, esMoneda(moneda) ? moneda : 'ARS')
  revalidarRegalo(formData)
}

// ---------- Avisos push y codazos ----------

export async function suscribirAvisosAction(suscripcion: unknown): Promise<boolean> {
  const session = await auth()
  if (!session?.userId) return false
  const ok = await guardarSuscripcion(db, session.userId, suscripcion)
  if (ok) await anotarSuscripcion(suscripcion)
  return ok
}

/** Anota en este navegador cuál es su suscripción, para soltarla al cerrar sesión (ver PUSH_COOKIE). */
async function anotarSuscripcion(suscripcion: unknown) {
  const endpoint = (suscripcion as { endpoint?: unknown } | null)?.endpoint
  if (typeof endpoint === 'string' && endpoint.length < 1000) (await cookies()).set(PUSH_COOKIE, endpoint, OPCIONES_COOKIE_INVITADO)
}

/** El cartel de los avisos ya se mostró (o ya los tenía activados): no se vuelve a mostrar. */
export async function avisosPreguntadosAction() {
  const session = await auth()
  if (session?.userId) await avisosPreguntados(db, session.userId)
}

/** Al abrir Perfil: si los avisos de este navegador están a nombre de uno (y si faltaban, los vuelve a guardar). */
export async function confirmarAvisosAction(suscripcion: unknown): Promise<boolean> {
  const session = await auth()
  if (!session?.userId) return false
  const ok = await confirmarSuscripcion(db, session.userId, suscripcion)
  if (ok) await anotarSuscripcion(suscripcion)
  return ok
}

export async function desuscribirAvisosAction(endpoint: string) {
  const session = await auth()
  if (session?.userId) await borrarSuscripcion(db, session.userId, endpoint)
}

/** Un aviso de prueba a los dispositivos de uno mismo. Devuelve a cuántos llegó, o 'espera' si probó hace menos de un minuto. */
export async function probarAvisoAction(): Promise<number | 'espera'> {
  const session = await auth()
  if (!session?.userId) return 0
  const r = await probarAviso(db, session.userId)
  return r.ok ? r.llegaron : r.reason
}

export async function codazoAction(formData: FormData) {
  const token = str(formData, 'token') ?? ''
  if (!(await listaDeToken(token))) redirect('/')
  // Sin decir quién es no hay codazo, y acá no se anota a nadie: se anota arriba ("¿Quién sos?") o entra con Google.
  const viewer = await getViewer()
  const r = await mandarCodazo(db, token, viewer, (await nombreDeViewer(db, viewer)) ?? 'Alguien')
  redirect(`/l/${token}?codazo=${r.ok ? (r.avisados ? 'avisado' : 'cartel') : r.reason}#codazo`)
}

/** Abrió Avisos: lo que había cuando se armó la pantalla deja de ser nuevo (ver marcarBandejaVista). */
export async function vistaBandejaAction(hasta: string) {
  const viewer = await getViewer()
  if (!viewer.userId || typeof hasta !== 'string') return
  await marcarBandejaVista(db, { ...viewer, userId: viewer.userId }, new Date(hasta))
}

/** Para vos: deslizar un aviso y "Archivar" (o deslizarlo hasta el final) lo saca de ahí (ver marcarAvisoVisto). */
export async function archivarAvisoAction(formData: FormData) {
  const session = await auth()
  const id = str(formData, 'id')
  if (!session?.userId || !id) return
  await marcarAvisoVisto(db, session.userId, id)
  revalidatePath('/', 'layout')
}

/** Para vos: tocar un aviso (o "Ver" al deslizarlo) lleva adonde dice y lo saca de ahí. Si no es suyo, a la campanita. */
export async function abrirAvisoAction(formData: FormData) {
  const session = await auth()
  const id = str(formData, 'id')
  const url = session?.userId && id ? await marcarAvisoVisto(db, session.userId, id) : null
  if (url) revalidatePath('/', 'layout')
  redirect(url ? rutaPropia(url) : '/avisos', url ? 'push' : 'replace')
}

export async function vistoCodazosAction() {
  const session = await auth()
  if (!session?.userId) return
  await marcarCodazosVistos(db, session.userId)
  revalidatePath('/', 'layout')
}

// ---------------------------------------------------------------- amigos

/**
 * Mandar una solicitud de amistad: a un usuario por su id (desde su lista o Tu gente), o por lo que escribió en Agregar
 * amigo (su @usuario o su mail). Vuelve a donde estaba con ?amigo=<cómo salió>.
 */
export async function pedirAmistadAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const volver = rutaPropia(str(formData, 'volver') ?? '/gente')
  const para = str(formData, 'para')
  const quien = str(formData, 'quien') ?? ''
  let r
  if (para) r = await pedirAmistad(db, session.userId, para)
  else if (normalizarEmail(quien)) r = await pedirAmistadPorMail(db, session.userId, quien)
  else {
    const p = await buscarPorUsuario(db, quien)
    r = p ? await pedirAmistad(db, session.userId, p.id) : { ok: false as const, reason: 'no_existe' as const }
  }
  revalidatePath('/gente')
  redirect(conParametro(volver, 'amigo', r.ok ? r.estado : r.reason))
}

export type EstadoSugerencia = { ok: true; amigos: boolean } | { ok: false; texto: string } | null

/** Sumar a alguien de "Gente que quizás conocés": contesta en su fila, sin irse ni volver arriba de todo. */
export async function sumarSugerenciaAction(_: EstadoSugerencia, formData: FormData): Promise<EstadoSugerencia> {
  const session = await auth()
  if (!session?.userId) return { ok: false, texto: 'Entrá con tu cuenta.' }
  const r = await pedirAmistad(db, session.userId, str(formData, 'para') ?? '')
  if (!r.ok) return { ok: false, texto: r.reason === 'muchas' ? 'Mandaste muchas solicitudes hoy. Probá mañana.' : 'No se pudo mandar.' }
  // ya me la había mandado: somos amigos, y aparece en Tu gente
  if (r.estado === 'amigos') revalidatePath('/', 'layout')
  return { ok: true, amigos: r.estado === 'amigos' }
}

/** "Ahora no" en Gente que quizás conocés: a esa persona no se la sugiere más (en Inicio ni en Tu gente) en este navegador. */
export async function noSugerirAction(formData: FormData) {
  const session = await auth()
  const otro = str(formData, 'para')
  if (!session?.userId || !otro || !esUuid(otro)) return
  const jar = await cookies()
  jar.set(NO_SUGERIR_COOKIE, sumarNoSugerir(jar.get(NO_SUGERIR_COOKIE)?.value, session.userId, otro), OPCIONES_COOKIE_INVITADO)
  revalidatePath('/', 'layout')
}

export async function responderSolicitudAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const acepta = str(formData, 'acepta') === '1'
  const ok = await responderSolicitud(db, session.userId, str(formData, 'id') ?? '', acepta)
  revalidatePath('/', 'layout')
  // desde Avisos, sigue ahí
  if (str(formData, 'volver') === 'avisos') redirect('/avisos')
  redirect(ok && acepta ? '/gente?amigo=aceptada' : '/gente')
}

export async function cancelarSolicitudAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await cancelarSolicitud(db, session.userId, str(formData, 'id') ?? '')
  revalidatePath('/gente')
}

export async function dejarDeSerAmigosAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  await dejarDeSerAmigos(db, session.userId, str(formData, 'userId') ?? '')
  revalidatePath('/gente')
  revalidatePath('/eventos')
}

/** El link de amigo de alguien: quedan amigos y va a Tu gente, donde ya está. */
export async function aceptarLinkDeAmigoAction(formData: FormData) {
  const session = await auth()
  const token = str(formData, 'token') ?? ''
  if (!session?.userId || !(await existeUsuario(db, session.userId))) redirect(`/amigo/${encodeURIComponent(token)}`)
  const r = await aceptarLinkDeAmigo(db, session.userId, token)
  revalidatePath('/', 'layout')
  redirect(r.ok ? '/gente?amigo=link' : `/amigo/${encodeURIComponent(token)}`)
}

/** Perfil: cambiar el @usuario. */
/** "Tu nombre" en Perfil: el que ven los demás (ver cambiarNombre). */
export async function cambiarNombreAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const r = await cambiarNombre(db, session.userId, formData.get('nombre'))
  revalidatePath('/', 'layout')
  redirect(`/perfil?nombre=${r.ok ? 'ok' : r.error}#nombre`)
}

export async function cambiarUsuarioAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const r = await cambiarUsuario(db, session.userId, formData.get('usuario'))
  revalidatePath('/perfil')
  redirect(`/perfil?usuario=${r.ok ? 'ok' : r.error}#usuario`)
}

/**
 * "Tu alias o CVU" en Perfil (ver guardarAliasPago): vacío lo borra. Cuentas se vuelve a armar: ahí deja de invitarlo a
 * cargarlo, y los que le deben ya lo ven.
 */
export async function guardarAliasAction(formData: FormData) {
  const session = await auth()
  if (!session?.userId) redirect('/')
  const r = await guardarAliasPago(db, session.userId, formData.get('alias'))
  revalidatePath('/perfil')
  revalidatePath('/cuentas')
  redirect(`/perfil?alias=${!r.ok ? r.error : r.alias ? 'ok' : 'borrado'}#alias`)
}

// ---------------------------------------------------------------- lo nuevo de tus amigos y "Me lo robo"

/** Lo que muestra la tarjeta de una novedad (con el "hace 3 h" ya escrito: así el servidor y el teléfono dicen lo mismo). */
export type NovedadVista = Novedad & { hace: string }

/** La página siguiente de lo nuevo de tus amigos (el scroll infinito de /novedades). */
export async function masNovedadesAction(despues: string): Promise<{ novedades: NovedadVista[]; siguiente: string | null }> {
  const session = await auth()
  if (!session?.userId) return { novedades: [], siguiente: null }
  const r = await novedadesDeAmigos(db, session.userId, { despues, limite: 8 })
  return { novedades: r.novedades.map((n) => ({ ...n, hace: hace(n.creado) })), siguiente: r.siguiente }
}

/** n: para que el aviso de la tarjeta vuelva a aparecer aunque el resultado sea el mismo. */
export type EstadoRobo =
  | { ok: true; itemId: string; yaLoTenias: boolean; n: number }
  | { ok: false; texto: string; n: number }
  | null

/** "Me lo robo": el deseo de otro pasa a tu lista (ver robarDeseo). Contesta en la tarjeta, sin irse de donde está. */
export async function robarDeseoAction(_: EstadoRobo, formData: FormData): Promise<EstadoRobo> {
  const session = await auth()
  if (!session?.userId || !(await existeUsuario(db, session.userId))) return { ok: false, texto: 'Entrá con tu cuenta para sumarlo a tu lista.', n: Date.now() }
  const r = await robarDeseo(db, session.userId, str(formData, 'token') ?? '', str(formData, 'itemId') ?? '')
  if (r.ok) {
    revalidatePath('/mi-lista')
    return { ok: true, itemId: r.itemId, yaLoTenias: r.yaLoTenias, n: Date.now() }
  }
  return { ok: false, texto: r.reason === 'propio' ? 'Ese ya es tuyo 🙂' : 'Ese deseo ya no está en la lista.', n: Date.now() }
}

// ---------------------------------------------------------------- amigo invisible

/** Lo cargado en el formulario de un amigo invisible (el presupuesto, en pesos como se escriba: "$25.000", "25 mil"). */
function datosJuego(fd: FormData): DatosJuego {
  const f = str(fd, 'fechaEspecial')
  return {
    nombre: str(fd, 'nombre') ?? '', descripcion: str(fd, 'descripcion') ?? null, regla: str(fd, 'regla') ?? null,
    reglaPropia: str(fd, 'reglaPropia') ?? null, presupuesto: parsePesos(str(fd, 'presupuesto')),
    fecha: str(fd, 'fecha') ?? '', fechaEspecial: esFechaEspecial(f) ? f : null,
    // la portada: el campo va siempre en el formulario (vacío, sin foto); si no vino, queda la que tenía
    foto: fd.has('foto') ? str(fd, 'foto') ?? null : undefined,
  }
}

const rutaJuego = (id: string) => `/invisible/${encodeURIComponent(id)}`

/** Lo que cambia en un juego se ve en su pantalla, en Regalos, en Inicio y en las fechas especiales. */
function revalidarJuego(id: string) {
  revalidatePath(rutaJuego(id))
  revalidatePath('/regalos')
  revalidatePath('/inicio')
  revalidatePath('/avisos')
  revalidatePath('/fechas', 'layout')
}

/** "Armarlo": el juego, con los amigos que eligió si eligió alguno (ver crearAmigoInvisible). Va al juego, donde está el link para invitar. */
export async function crearAmigoInvisibleAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const datos = datosJuego(formData)
  const r = await crearAmigoInvisible(db, userId, datos, amigosDelForm(formData))
  if (!r.ok) redirect(`/invisible/nuevo?${datos.fechaEspecial ? `fecha=${datos.fechaEspecial}&` : ''}error=1`)
  revalidarJuego(r.id)
  redirect(rutaJuego(r.id))
}

/**
 * "Guardar cambios" en Editar: los datos del juego y, antes del sorteo, quiénes juegan (ver cambiarGenteDelJuego). Si
 * los datos no van, no se toca nada y vuelve a Editar diciéndolo.
 */
export async function editarAmigoInvisibleAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  if (!(await editarAmigoInvisible(db, id, userId, datosJuego(formData)))) redirect(`${rutaJuego(id)}/editar?error=1`)
  const lista = (k: string) => formData.getAll(k).filter((v): v is string => typeof v === 'string')
  const cambios = { sacar: lista('sacar'), volver: lista('volver'), invitar: amigosDelForm(formData) }
  if (cambios.sacar.length || cambios.volver.length || cambios.invitar.length) await cambiarGenteDelJuego(db, id, userId, cambios)
  revalidarJuego(id)
  redirect(rutaJuego(id))
}

export async function borrarAmigoInvisibleAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await borrarAmigoInvisible(db, id, userId)
  revalidarJuego(id)
  redirect('/regalos')
}

/** "Juego" o "No juego" (desde Inicio o desde el juego). Al decir que sí, va al juego. */
export async function responderJuegoAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  const juega = str(formData, 'juega') === '1'
  await responderJuego(db, id, userId, juega)
  revalidarJuego(id)
  if (juega || str(formData, 'desde') === 'juego') redirect(rutaJuego(id))
}

export async function invitarAlJuegoAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await invitarAlJuego(db, id, userId, amigosDelForm(formData))
  revalidarJuego(id)
}

/**
 * "Sumarme", en la pantalla del link del juego (ver unirsePorLink). Pide un toque (POST): WhatsApp abre los links solo
 * para armar la vista previa, y eso no tiene que sumar a nadie. Si no entra (cambió el link, cerraron las altas, se
 * llenó), vuelve a la invitación, que dice por qué.
 */
export async function unirseAlJuegoAction(formData: FormData) {
  const token = str(formData, 'token') ?? ''
  if (!esToken(token)) redirect('/regalos')
  const session = await auth()
  if (!session?.userId || !(await existeUsuario(db, session.userId))) redirect(`/invisible/unirme/${token}`)
  const r = await unirsePorLink(db, token, session.userId)
  if (!r.ok) redirect(`/invisible/unirme/${token}`)
  revalidarJuego(r.id)
  redirect(rutaJuego(r.id))
}

/** "Cambiar el link": el de antes deja de servir (ver cambiarLinkDelJuego). */
export async function cambiarLinkDelJuegoAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await cambiarLinkDelJuego(db, id, userId)
  revalidatePath(rutaJuego(id))
  redirect(`${rutaJuego(id)}#invitar`)
}

/** "Cerrar las altas" (cerrar=1) o abrirlas de nuevo: si el link suma gente o no. */
export async function cerrarAltasAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await cerrarAltas(db, id, userId, str(formData, 'cerrar') === '1')
  revalidatePath(rutaJuego(id))
  redirect(`${rutaJuego(id)}#invitar`)
}

/** El que organiza saca a alguien del juego (ver sacarDelJuego). */
export async function sacarDelJuegoAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await sacarDelJuego(db, id, userId, str(formData, 'userId') ?? '')
  revalidarJuego(id)
  redirect(rutaJuego(id))
}

/** "Dejar que vuelva": el que había sacado puede sumarse otra vez. */
export async function dejarVolverAlJuegoAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await dejarVolverAlJuego(db, id, userId, str(formData, 'userId') ?? '')
  revalidatePath(rutaJuego(id))
}

/**
 * "Que no se toquen" (excluir=1) o volver a dejar que se toquen. Con alReves=si, para un solo lado: a "a" no le toca
 * "b", pero al revés sí (sin el campo, como en un formulario de antes, es para los dos lados).
 */
export async function cambiarExcluidosAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  const ok = await cambiarExcluidos(db, id, userId, str(formData, 'a') ?? '', str(formData, 'b') ?? '', str(formData, 'excluir') === '1',
    str(formData, 'alReves') === 'si')
  revalidatePath(rutaJuego(id))
  if (!ok) redirect(`${rutaJuego(id)}?excluir=error#no-se-tocan`)
}

/** "Sortear" (o "Volver a sortear", si después alguien se bajó o se sumó): si no alcanza o no hay forma, vuelve diciendo por qué. */
export async function sortearAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  // "Sortear igual": el que organiza ya vio el aviso de que alguno se daría cuenta de quién le regala (ver seDeduce)
  const r = await sortear(db, id, userId, undefined, undefined, str(formData, 'igual') === '1')
  revalidarJuego(id)
  redirect(r.ok ? rutaJuego(id) : `${rutaJuego(id)}?sorteo=${r.reason}#sortear`)
}

export async function verAQuienLeRegaloAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await verAQuienLeRegalo(db, id, userId)
  revalidarJuego(id)
  redirect(`${rutaJuego(id)}#te-toco`)
}

export async function preguntarAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  const ok = await preguntar(db, id, userId, str(formData, 'texto') ?? '')
  revalidatePath(rutaJuego(id))
  redirect(`${rutaJuego(id)}${ok ? '' : '?pregunta=error'}#preguntas`)
}

export async function responderPreguntaAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = await responderPregunta(db, str(formData, 'pregunta') ?? '', userId, str(formData, 'respuesta') ?? '')
  if (!id) return
  revalidatePath(rutaJuego(id))
  redirect(`${rutaJuego(id)}#preguntas`)
}

/** "Ya tengo el regalo" (tengo=1) o todavía no: desde Regalos o desde el juego, se queda donde está. */
export async function yaLoTengoAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await marcarYaLoTengo(db, id, userId, str(formData, 'tengo') === '1')
  revalidatePath(rutaJuego(id))
  revalidatePath('/regalos')
}

/** "¿Quién me regaló?": solo si lo pide (ver revelarQuienMeRegalo). */
export async function revelarQuienMeRegaloAction(formData: FormData) {
  const userId = await usuarioRegalador()
  const id = str(formData, 'id') ?? ''
  await revelarQuienMeRegalo(db, id, userId)
  revalidarJuego(id)
  redirect(`${rutaJuego(id)}#me-regalo`)
}
