import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { db } from '@/db'
import { pedirAmistadAction } from '@/app/actions'
import {
  anotarBusquedaPorMail, asegurarUsuario, BUSQUEDAS_POR_MAIL_POR_DIA, buscarGente, buscarPorMail, MINIMO_BUSQUEDA, miAmigoToken, normalizarEmail, palabrasDeBusqueda, relacionCon,
  type Persona, type Relacion,
} from '@/lib/amigos'
import { AvisoAmigo, InvitarAmigos, mensajeDeInvitacion, PersonaFila } from '@/components/Amigos'
import { BotonEnviar } from '@/components/BotonEnviar'
import { Icon, PageHeader, Seccion } from '@/components/ui'

/** El link de amigo por WhatsApp (qué es GiftR y cómo entrar): al abrirlo y entrar, ya quedan amigos, sin solicitud. */
function PorWhatsApp({ link, children, className = 'gr-btn' }: { link: string; children: React.ReactNode; className?: string }) {
  return (
    <a href={`https://wa.me/?text=${encodeURIComponent(mensajeDeInvitacion(link))}`} target="_blank" className={`${className} gr-btn--sm w-full gap-2`}>
      <Icon name="chat" size={18} strokeWidth={2} />{children}
    </a>
  )
}

/** Qué se puede hacer con alguien que se encontró: mandarle la solicitud (o aceptar la suya), o en qué están. */
function Accion({ p, relacion, volver, fila = false }: { p: Persona; relacion: Relacion; volver: string; fila?: boolean }) {
  if (relacion === 'yo') return <p className="flex-none text-sm font-medium">{fila ? 'Vos' : 'Ese sos vos 🙂'}</p>
  if (relacion === 'amigos') {
    return <p className="flex flex-none items-center gap-1.5 text-sm font-semibold"><Icon name="check" size={18} strokeWidth={2.6} />{fila ? 'Amigos' : 'Ya son amigos'}</p>
  }
  if (relacion === 'enviada') {
    return <p className="flex flex-none items-center gap-1.5 text-sm font-medium"><Icon name="clock" size={18} />{fila ? 'Enviada' : 'Ya le mandaste una solicitud'}</p>
  }
  const texto = relacion === 'recibida' ? (fila ? 'Aceptar' : 'Aceptar su solicitud') : (fila ? 'Sumar' : 'Mandar solicitud')
  return (
    <form action={pedirAmistadAction} className="flex-none">
      <input type="hidden" name="para" value={p.id} />
      <input type="hidden" name="volver" value={volver} />
      <BotonEnviar aria-label={fila ? `${texto}: ${p.nombre}` : undefined} className={`gr-btn-primary gr-btn--sm ${fila ? '' : 'w-full'}`}>{texto}</BotonEnviar>
    </form>
  )
}

/**
 * Los que se encontraron, con foto, nombre y @usuario antes de mandarles nada. Uno solo (su @usuario o su mail
 * justo): la tarjeta grande. Varios (una parte del nombre): una fila cada uno, con su botón.
 */
function Encontrados({ gente, volver }: { gente: { p: Persona; relacion: Relacion }[]; volver: string }) {
  if (gente.length === 1) {
    const [{ p, relacion }] = gente
    return (
      <section className="gr-card flex flex-col gap-3 p-4">
        <PersonaFila p={p} size={56} />
        <Accion p={p} relacion={relacion} volver={volver} />
      </section>
    )
  }
  return (
    <ul aria-label="Gente que encontramos" className="gr-card flex flex-col divide-y divide-gr-line px-3.5">
      {gente.map(({ p, relacion }) => (
        <li key={p.id} className="py-3"><PersonaFila p={p} size={44}><Accion p={p} relacion={relacion} volver={volver} fila /></PersonaFila></li>
      ))}
    </ul>
  )
}

/**
 * Agregar un amigo: se busca por una parte de su nombre o su @usuario (ver buscarGente), o por su mail entero
 * (buscarPorMail, con tope por día: ver anotarBusquedaPorMail), y antes de mandarle nada se ve quién es (foto, nombre y @usuario). Si nadie entró a GiftR con ese mail, se lo invita por WhatsApp con el link de amigo (al entrar ya quedan
 * amigos); o se le deja la solicitud esperando a ese mail (no sale ningún mail: la ve cuando entre, ver
 * pedirAmistadPorMail). Abajo, el mismo link de amigo para invitar.
 */
export default async function AgregarAmigo({ searchParams }: { searchParams: Promise<{ q?: string; amigo?: string }> }) {
  const { q: escrito = '', amigo } = await searchParams
  const session = await auth()
  if (!session?.userId) redirect('/')
  const yo = session.userId
  const q = typeof escrito === 'string' ? escrito.trim().slice(0, 254) : ''
  const email = normalizarEmail(q)
  const corto = !email && !palabrasDeBusqueda(q)
  // pasado el tope no se busca: ni "está" ni "todavía no está en GiftR"
  const muchas = !!email && !(await anotarBusquedaPorMail(db, yo, email))
  const [encontrados, miUsuario, token] = await Promise.all([
    email ? (muchas ? [] : buscarPorMail(db, email)) : corto ? [] : buscarGente(db, q), asegurarUsuario(db, yo), miAmigoToken(db, yo),
  ])
  const gente = await Promise.all(encontrados.map(async (p) => ({ p, relacion: await relacionCon(db, yo, p.id) })))
  const volver = `/gente/agregar?q=${encodeURIComponent(q)}`
  const linkAmigo = token ? `${process.env.NEXT_PUBLIC_BASE_URL ?? ''}/amigo/${token}` : null
  // se la dejó a un mail sin cuenta: se le dice lo que pasa de verdad (no le llega un mail)
  const esperando = !!email && !encontrados.length && amigo === 'enviada'
  // la invitación ya está arriba (nadie con ese mail): abajo no se repite
  const invitaArriba = !!email && !encontrados.length && !muchas && (!amigo || esperando)

  return (
    <Seccion className="flex flex-col gap-5 pb-36 pt-2">
      <PageHeader title="Agregar amigo" back="/gente" backLabel="Volver a tu gente" />

      <form action="/gente/agregar" className="flex flex-col gap-2">
        <label htmlFor="quien" className="text-sm font-semibold">Su nombre, @usuario o mail</label>
        <div className="flex gap-2">
          <input id="quien" name="q" defaultValue={q} required maxLength={254} autoComplete="off" autoCapitalize="none"
                 spellCheck={false} placeholder="Nombre, @usuario o mail" className="gr-input min-w-0 flex-1" />
          <button className="gr-btn-primary gr-btn--sm flex-none">Buscar</button>
        </div>
        <p className="text-[13px] text-gr-muted">Si acepta, se ven las listas y los cumples.</p>
      </form>

      {esperando ? (
        <section role="status" className="gr-card flex flex-col gap-3 p-4">
          <p className="flex items-start gap-2.5 text-sm font-semibold">
            <Icon name="check" size={18} strokeWidth={2.6} className="mt-px flex-none" />Listo, la solicitud quedó esperando en GiftR.
          </p>
          <p className="text-[13px] leading-snug text-gr-muted [overflow-wrap:anywhere]">
            No le mandamos ningún mail: la va a ver cuando entre a GiftR con {email}. Para que se entere ya, mandale la invitación.
          </p>
          {linkAmigo && <PorWhatsApp link={linkAmigo}>Invitar por WhatsApp</PorWhatsApp>}
        </section>
      ) : <AvisoAmigo amigo={amigo} />}

      {/* con lo que se encontró, también después de mandar una: se ve en qué quedó cada uno */}
      {q && gente.length > 0 && <Encontrados gente={gente} volver={volver} />}
      {muchas && (
        <p role="status" className="gr-empty px-4 py-5 text-center text-sm">
          Ya buscaste {BUSQUEDAS_POR_MAIL_POR_DIA} mails hoy: para cuidar los mails de todos, mañana podés seguir. Mientras,
          buscalo por su nombre o @usuario, o mandale tu link de amigo.
        </p>
      )}
      {q && !gente.length && !amigo && !muchas && (
        email ? (
          <section className="gr-card flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="gr-row__icon"><Icon name="users" size={20} /></span>
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="text-base leading-tight font-semibold">Todavía no está en GiftR</p>
                <p className="text-[13px] font-medium text-gr-muted [overflow-wrap:anywhere]">{email}</p>
              </div>
            </div>
            <p className="text-[13px] leading-snug text-gr-muted">
              Nadie entró con ese mail. Mandale la invitación: cuando entre con el link, ya quedan amigos. Si capaz usa otro
              mail, probá con su @usuario.
            </p>
            {linkAmigo && <PorWhatsApp link={linkAmigo} className="gr-btn-primary">Invitar por WhatsApp</PorWhatsApp>}
            <form action={pedirAmistadAction} className="text-center">
              <input type="hidden" name="quien" value={email} />
              <input type="hidden" name="volver" value={volver} />
              <BotonEnviar className="text-[13px] font-semibold underline underline-offset-4">O dejale la solicitud para cuando entre</BotonEnviar>
            </form>
          </section>
        ) : (
          <p className="gr-empty px-4 py-5 text-center text-sm">
            {corto ? `Escribí al menos ${MINIMO_BUSQUEDA} letras de su nombre o @usuario, o su mail entero.`
              : <>No encontramos a nadie con <span className="font-semibold [overflow-wrap:anywhere]">«{q}»</span>. Fijate cómo lo escribió, probá con su mail entero, o invitalo con tu link de amigo.</>}
          </p>
        )
      )}

      {miUsuario && (
        <p className="text-center text-[13px] text-gr-muted">
          Tu usuario es <span className="font-semibold text-gr-ink">@{miUsuario}</span> · <Link href="/perfil#usuario" className="font-semibold underline underline-offset-4">Cambiarlo</Link>
        </p>
      )}
      {linkAmigo && !invitaArriba && <InvitarAmigos link={linkAmigo} usuario={null} />}
    </Seccion>
  )
}
