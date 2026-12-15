import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { db } from '@/db'
import { pedirAmistadAction } from '@/app/actions'
import {
  asegurarUsuario, buscarPorMail, buscarPorUsuario, miAmigoToken, normalizarEmail, normalizarUsuario, relacionCon,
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

/** Alguien que se encontró (por @usuario o por mail): quién es, y qué se puede hacer con él. */
function Encontrado({ p, relacion, volver }: { p: Persona; relacion: Relacion; volver: string }) {
  return (
    <section className="gr-card flex flex-col gap-3 p-4">
      <PersonaFila p={p} size={56} />
      {relacion === 'yo' ? <p className="text-sm font-medium">Ese sos vos 🙂</p>
        : relacion === 'amigos' ? <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="check" size={18} strokeWidth={2.6} />Ya son amigos</p>
        : relacion === 'enviada' ? <p className="flex items-center gap-2 text-sm font-medium"><Icon name="clock" size={18} />Ya le mandaste una solicitud</p>
        : (
          <form action={pedirAmistadAction}>
            <input type="hidden" name="para" value={p.id} />
            <input type="hidden" name="volver" value={volver} />
            <BotonEnviar className="gr-btn-primary gr-btn--sm w-full">{relacion === 'recibida' ? 'Aceptar su solicitud' : 'Mandar solicitud'}</BotonEnviar>
          </form>
        )}
    </section>
  )
}

/**
 * Agregar un amigo: se busca por su @usuario o por su mail, y antes de mandarle nada se ve quién es (foto, nombre y
 * @usuario). Si nadie entró a GiftR con ese mail, se lo invita por WhatsApp con el link de amigo (al entrar ya quedan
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
  const usuario = email ? null : normalizarUsuario(q)
  const [porUsuario, porMail, miUsuario, token] = await Promise.all([
    usuario ? buscarPorUsuario(db, usuario) : null, email ? buscarPorMail(db, email) : [], asegurarUsuario(db, yo), miAmigoToken(db, yo),
  ])
  const encontrados = porUsuario ? [porUsuario] : porMail
  const relaciones = await Promise.all(encontrados.map((p) => relacionCon(db, yo, p.id)))
  const volver = `/gente/agregar?q=${encodeURIComponent(q)}`
  const linkAmigo = token ? `${process.env.NEXT_PUBLIC_BASE_URL ?? ''}/amigo/${token}` : null
  // se la dejó a un mail sin cuenta: se le dice lo que pasa de verdad (no le llega un mail)
  const esperando = !!email && !encontrados.length && amigo === 'enviada'
  // la invitación ya está arriba (nadie con ese mail): abajo no se repite
  const invitaArriba = !!email && !encontrados.length && (!amigo || esperando)

  return (
    <Seccion className="flex flex-col gap-5 pb-36 pt-2">
      <PageHeader title="Agregar amigo" back="/gente" backLabel="Volver a tu gente" />

      <form action="/gente/agregar" className="flex flex-col gap-2">
        <label htmlFor="quien" className="text-sm font-semibold">Su @usuario o su mail</label>
        <div className="flex gap-2">
          <input id="quien" name="q" defaultValue={q} required maxLength={254} autoComplete="off" autoCapitalize="none"
                 spellCheck={false} placeholder="@usuario o nombre@mail.com" className="gr-input min-w-0 flex-1" />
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

      {q && !amigo && (
        encontrados.length ? (
          encontrados.map((p, i) => <Encontrado key={p.id} p={p} relacion={relaciones[i]} volver={volver} />)
        ) : email ? (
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
            {usuario ? <>No hay nadie con <span className="font-semibold">@{usuario}</span>. Fijate cómo lo escribió, o mandale tu link de amigo.</>
              : 'Escribí su @usuario (letras, números, punto o guión bajo) o su mail.'}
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
