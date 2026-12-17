import { notFound, redirect } from 'next/navigation'
import { auth } from '@/auth'
import { db } from '@/db'
import { amigoInvisibleParaViewer, linkDelJuego, propuestasDeFechas } from '@/lib/amigo-invisible'
import { misAmigos, personas } from '@/lib/amigos'
import { hoyLocal } from '@/lib/events'
import { pesos } from '@/lib/pesos'
import { BorrarJuego, FormJuego } from '@/components/AmigoInvisible'
import { PageHeader } from '@/components/ui'

/**
 * Editar el amigo invisible, solo el que lo organiza: nombre, temática, regla, presupuesto y fecha y, antes del sorteo y
 * mientras no pasó la fecha, quiénes juegan (sacar, dejar volver, invitar a sus amigos o mandar el link). Abajo, borrarlo.
 */
export default async function EditarAmigoInvisible({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string | string[] }>
}) {
  const [session, { id }, q] = await Promise.all([auth(), params, searchParams])
  if (!session?.userId) redirect('/')
  const v = await amigoInvisibleParaViewer(db, id, session.userId)
  if (!v?.soyOrganizador) notFound()
  // sorteado y con la fecha pasada ya no se edita (ver sePuedeEditar)
  if (v.sorteado && v.dias < 0) redirect(`/invisible/${v.id}`)
  const gente = !v.sorteado && v.dias >= 0
  const estan = new Set([...v.gente.map((g) => g.persona.id), ...v.sacados.map((p) => p.id)])
  const [paraInvitar, token] = gente
    ? await Promise.all([
      personas(db, [...await misAmigos(db, session.userId)].filter((a) => !estan.has(a))).then((p) => p.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))),
      linkDelJuego(db, id, session.userId),
    ])
    : [[], null]
  const link = token ? `${process.env.NEXT_PUBLIC_BASE_URL ?? ''}/invisible/unirme/${token}` : null

  return (
    <main className="gr-hoja flex flex-col gap-1 pt-2 pb-8">
      <PageHeader title="Editar amigo invisible" back={`/invisible/${v.id}`} backLabel="Volver" />
      <FormJuego fechaEspecial={v.fechaEspecial} propuestas={propuestasDeFechas()} amigos={[]} hoy={hoyLocal().toISOString().slice(0, 10)} error={q.error === '1'}
                 editar={{ id: v.id, gente: gente ? { v, paraInvitar, link } : undefined, sorteado: v.sorteado && v.dias >= 0 }}
                 inicial={{ nombre: v.nombre, descripcion: v.descripcion ?? '', presupuesto: v.presupuesto ? pesos(v.presupuesto) : '', fecha: v.fecha, regla: v.regla, foto: v.foto }} />
      <BorrarJuego id={v.id} />
    </main>
  )
}
