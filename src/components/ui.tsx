import Link from 'next/link'
import { FotoConRespaldo } from '@/components/FotoConRespaldo'
import { VolverAOrigen } from '@/components/Volver'
import { conVolver } from '@/lib/volver'
import { PARTES_MONO, type TonosMono } from '@/lib/mono'
import { ONDAS } from '@/lib/ondas'

// Piezas base del sistema visual. Server components puros (sin estado); la foto que no carga cae al placeholder
// desde un componente cliente (FotoConRespaldo).

export const PRIORIDADES = {
  mucho: { label: 'Lo quiero mucho', corazones: 3 },
  gustaria: { label: 'Me gustaría', corazones: 2 },
  suelta: { label: 'Idea suelta', corazones: 1 },
} as const

export type Prioridad = keyof typeof PRIORIDADES

/**
 * La insignia: el círculo verde ondulado del sello (sin el moño), con algo adentro ("!", "¡Listo!") o sola, de fondo de un
 * ícono. `label` la vuelve accesible; sin label es decorativa.
 */
export function Insignia({ children, label, size = 62, fontSize = 40, className = '', style }: {
  children?: React.ReactNode
  label?: string
  size?: number
  fontSize?: number
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <svg
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      width={size} height={size} viewBox="0 0 100 100" className={className} style={style}
    >
      <path d={ONDAS} fill="var(--gr-acento)" />
      {children != null && (
        <text x="50" y="50" dy="0.35em" textAnchor="middle" fontSize={fontSize} fontWeight={900}
              fill="var(--gr-on-acento)" style={{ fontFamily: 'var(--gr-font-display)' }}>
          {children}
        </text>
      )}
    </svg>
  )
}

export function Heart({ size = 11 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 22">
      <path d="M12 20.5s-9.5-5.7-9.5-12.3A5.2 5.2 0 0 1 12 5.2a5.2 5.2 0 0 1 9.5 3C21.5 14.8 12 20.5 12 20.5z" fill="currentColor" />
    </svg>
  )
}

export function Hearts({ n, className = '' }: { n: number; className?: string }) {
  return (
    <span className={`flex gap-0.5 ${className}`}>
      {Array.from({ length: n }, (_, i) => <Heart key={i} />)}
    </span>
  )
}

/** Etiqueta de prioridad: en tinta con los corazones en el acento si es "mucho", blanca si no (con una sombrita, sobre la foto). */
export function PriorityTag({ prioridad, children, className = '' }: {
  prioridad: Prioridad
  children?: React.ReactNode
  className?: string
}) {
  const { label, corazones } = PRIORIDADES[prioridad]
  const dark = prioridad === 'mucho'
  return (
    <span
      role="img" aria-label={label}
      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold shadow-[0_1px_4px_rgb(20_20_20/0.14)] ${
        dark ? 'bg-gr-brand text-gr-acento-sobre-tinta' : 'bg-white/95 text-[#121216]'} ${className}`}
    >
      <Hearts n={corazones} />
      {children && <span className={dark ? 'text-gr-on-brand' : ''}>{children}</span>}
    </span>
  )
}

/** Foto del deseo a sangre; sin foto (o si no carga), un regalito gris sobre la superficie suave (como en Arte). */
export function ItemPhoto({ src, titulo, height, dimmed = false, pronto = false, className = '' }: {
  src: string | null
  titulo: string
  height: number
  dimmed?: boolean
  /** está en lo primero que se ve: que cargue ya, sin esperar a que se acerque (ver FotoConRespaldo) */
  pronto?: boolean
  className?: string
}) {
  const placeholder = (
    <div className={`flex items-center justify-center bg-gr-soft text-gr-line-strong ${dimmed ? 'opacity-45' : ''} ${className}`} style={{ height }}>
      <Icon name="gift" size={Math.min(64, Math.round(height * 0.3))} strokeWidth={1.6} />
    </div>
  )
  if (!src) return placeholder
  return (
    <FotoConRespaldo src={src} alt={titulo} respaldo={placeholder} pronto={pronto}
                     className={`gr-sticker__img ${dimmed ? 'opacity-45' : ''} ${className}`} style={{ height }} />
  )
}

/**
 * Avatar redondo: la foto si hay, si no las iniciales sobre la superficie suave (o sobre color, si lo pide: en una tapa).
 * La foto se pide recién cuando se acerca a la pantalla (en Tu gente hay decenas); pronto: la del encabezado, que se ve
 * apenas abre.
 */
export function AvatarSticker({ nombre, foto, size = 56, color, pronto = false, className = '' }: {
  nombre: string; foto?: string | null; size?: number; color?: string; pronto?: boolean; className?: string
}) {
  const iniciales = nombre.trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('')
  return (
    <div aria-hidden
         className={`flex flex-none items-center justify-center overflow-hidden rounded-full font-bold tracking-[-0.02em] ${color ? 'text-white' : 'bg-gr-soft text-gr-ink'} ${className}`}
         style={{ width: size, height: size, fontSize: size * 0.36, background: color }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- foto propia o de Google, ya del tamaño justo */}
      {foto ? <img loading={pronto ? undefined : 'lazy'} decoding="async" src={foto} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : iniciales}
    </div>
  )
}

/** Avatares redondos superpuestos con un aro del color de la tarjeta: la foto de cada dueño o su inicial. */
export function AvatarStack({ nombres, fotos = [], size = 40, className = '' }: {
  nombres: string[]; fotos?: (string | null)[]; size?: number; className?: string
}) {
  return (
    <div aria-hidden className={`flex flex-none ${className}`}>
      {nombres.map((n, i) => (
        <span key={i}
              className="flex items-center justify-center overflow-hidden rounded-full border-2 border-gr-surface bg-gr-soft font-bold"
              style={{ width: size, height: size, fontSize: size * 0.4, marginLeft: i ? -size * 0.3 : 0, zIndex: nombres.length - i }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- foto propia o de Google */}
          {fotos[i] ? <img loading="lazy" decoding="async" src={fotos[i]!} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : n.trim().charAt(0).toUpperCase()}
        </span>
      ))}
    </div>
  )
}

/** Un link si hay adónde ir; si no (cambiaron el link para regalar y no lo tiene), lo mismo sin link. */
export function QuizasLink({ href, className, children }: { href: string | null; className: string; children: React.ReactNode }) {
  return href ? <Link href={href} className={className}>{children}</Link> : <div className={className}>{children}</div>
}

/**
 * "Volver": a donde la persona estaba, igual que atrás al deslizar (ver VolverAOrigen); `href` es adonde va si entró
 * directo (un link, una notificación). origen: en las pantallas a las que se llega desde varios lados (Avisos, Perfil, la
 * lista de alguien), sin historial va al ?volver= con que se abrió. pantalla: su ruta; volver: el ?volver= que le llegó,
 * si la pantalla lo leyó (si no, lo lee el navegador).
 */
export function BackLink({ href, label, vidrio = false, origen }: {
  href: string; label: string
  /** de vidrio: ahumado sobre una tapa o un color; oscuro, más cerrado, sobre una foto (se ve sobre cualquiera) */
  vidrio?: boolean | 'oscuro'
  origen?: { pantalla: string; volver?: unknown }
}) {
  return <VolverAOrigen respaldo={href} label={label} pantalla={origen?.pantalla} volver={origen?.volver} vidrio={vidrio} />
}

/**
 * El moño de la marca (ver lib/mono.ts), en los tonos del acento: si cambia el verde, cambia con él. tonos: otros (la
 * sombra de la animación de inicio va toda en tinta).
 */
export function Mono({ tonos, borde, className = '', style }: {
  tonos?: TonosMono
  /** con un borde de este color alrededor, como pegado (sobre una foto) */
  borde?: string
  className?: string
  style?: React.CSSProperties
}) {
  const t = tonos ?? {
    claro: 'var(--gr-acento)',
    medio: 'color-mix(in oklch, var(--gr-acento) 80%, var(--gr-acento-oscuro))',
    oscuro: 'color-mix(in oklch, var(--gr-acento) 55%, var(--gr-acento-oscuro))',
    nudo: 'var(--gr-acento-oscuro)',
  }
  return (
    <svg aria-hidden viewBox="0 0 100 100" overflow="visible" className={className} style={style}>
      {/* primero el borde de todo el moño junto, después el moño: así el borde queda solo afuera */}
      {borde && (
        <g fill="none" stroke={borde} strokeWidth={13} strokeLinejoin="round">
          {PARTES_MONO.filter((p) => !p.opacidad).map((p) => <path key={p.d} d={p.d} />)}
        </g>
      )}
      {PARTES_MONO.map((p) => <path key={p.d} d={p.d} style={{ fill: t[p.tono] }} opacity={p.opacidad} />)}
    </svg>
  )
}

/**
 * Cuánto falta para una fecha (un cumple, una fecha especial), como una hojita de calendario: arriba la franja verde, el
 * número grande y "días" abajo; el mismo día, "¡Hoy!". Es lo que distingue a las fechas de los regalos (que llevan el moño).
 */
export function Faltan({ dias, className = '' }: { dias: number; className?: string }) {
  return (
    <span role="img" aria-label={dias === 0 ? 'Es hoy' : `Faltan ${dias} ${dias === 1 ? 'día' : 'días'}`}
          className={`flex w-[54px] flex-col overflow-hidden rounded-gr-sm bg-white text-center text-[#121216] shadow-[0_2px_10px_rgb(20_20_20/0.2)] ${className}`}>
      <span className="bg-gr-acento py-[3px] text-[9.5px] leading-none font-extrabold tracking-[0.08em] text-gr-on-acento uppercase">
        {dias === 0 ? 'Es' : 'Faltan'}
      </span>
      {dias === 0
        ? <span className="py-2.5 text-[16px] leading-none font-black tracking-[-0.03em]">¡Hoy!</span>
        : (
          <>
            <span className="pt-1.5 text-[24px] leading-none font-black tracking-[-0.04em] tabular-nums">{dias}</span>
            <span className="pb-1.5 text-[11px] font-semibold text-[#6C6C75]">{dias === 1 ? 'día' : 'días'}</span>
          </>
        )}
    </span>
  )
}

/**
 * El logo: "GiftR" en 900 con el moño al final, un poco torcido. gr-logo: en escritorio, donde hay barra al costado (que
 * ya lo lleva), el de la pantalla no se ve (ver "Pantallas anchas" en tokens.css).
 */
export function LogoSticker({ sobreTapa = false, className = '' }: { sobreTapa?: boolean; className?: string }) {
  return (
    <span className={`gr-logo inline-flex items-start font-brand text-[23px] leading-none font-black tracking-[-0.05em] ${sobreTapa ? 'text-white' : ''} ${className}`}>
      GiftR
      {/* sobre una tapa (que puede ser verde), el moño con borde blanco, como pegado */}
      <Mono borde={sobreTapa ? '#FFFFFF' : undefined} className="-mt-[9px] ml-px size-[24px] flex-none rotate-[14deg]" />
    </span>
  )
}

/**
 * La campanita de Avisos, con cuántos nuevos hay. vidrio: sobre una tapa (y el número en blanco, que el verde no se vería).
 * desde: la sección que la muestra, para que el "Volver" de Avisos traiga de vuelta ahí (ver lib/volver.ts).
 */
export function Campana({ nuevos, vidrio = false, desde }: { nuevos: number; vidrio?: boolean; desde?: string }) {
  return (
    <Link href={desde ? conVolver('/avisos', desde) : '/avisos'} aria-label={nuevos ? `Avisos: ${nuevos} ${nuevos === 1 ? 'nuevo' : 'nuevos'}` : 'Avisos'}
          className={`gr-icon-btn${vidrio ? ' gr-vidrio' : ''}`}>
      <Icon name="bell" size={19} />
      {nuevos > 0 && (
        <span aria-hidden className={`absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-none ${vidrio ? 'bg-white text-[#121216]' : 'bg-gr-acento text-gr-on-acento ring-2 ring-gr-bg'}`}>
          {nuevos > 9 ? '9+' : nuevos}
        </span>
      )}
    </Link>
  )
}

/**
 * Barra de arriba de las secciones del menú: el logo a la izquierda y a la derecha lo que sume la pantalla (accion), la
 * campanita de Avisos (con avisos: cuántos nuevos) y tu foto (lleva a tu perfil). Mide 56 de alto. Sobre una tapa
 * (sobreTapa), el logo va en blanco y la campanita, de vidrio.
 * desde: la sección que la muestra ("/gente"). La campanita y la foto están en las cuatro, y Avisos y Perfil volvían
 * siempre a la misma: con esto vuelven a donde la persona estaba.
 */
export function AppHeader({ accion, nombre, foto, avisos, sobreTapa = false, desde }: {
  accion?: React.ReactNode; nombre: string; foto: string | null; avisos?: number; sobreTapa?: boolean; desde?: string
}) {
  return (
    <header className="flex min-h-14 items-center justify-between gap-3">
      <LogoSticker sobreTapa={sobreTapa} />
      <div className="flex items-center gap-2">
        {accion}
        {avisos !== undefined && <Campana nuevos={avisos} vidrio={sobreTapa} desde={desde} />}
        <Link href={desde ? conVolver('/perfil', desde) : '/perfil'} prefetch aria-label="Tu perfil" className="rounded-full">
          <AvatarSticker nombre={nombre} foto={foto} size={40} pronto className={sobreTapa ? 'ring-2 ring-white/30' : ''} />
        </Link>
      </div>
    </header>
  )
}

/**
 * La tapa de una lista: su color (ver lib/tapas.ts) pinta de arriba, de lado a lado, y se oscurece hasta fundirse con el
 * fondo. Lo de adentro va en blanco (los botones, de vidrio o blancos). Va primero en la pantalla, sin margen arriba.
 */
export function Tapa({ color, className = '', children }: { color: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`gr-tapa ${className}`} style={{ '--c': color } as React.CSSProperties}>
      {children}
    </section>
  )
}

/**
 * La foto de un deseo, a sangre y más alta que ancha (ver .gr-arte); sin foto (o si no carga), un regalito gris sobre la
 * superficie suave. Ocupa el ancho de su lugar; el alto, con style={{ aspectRatio }} si va otra proporción.
 */
export function Arte({ src, titulo, apagado = false, pronto = false, className = '', style }: {
  src: string | null
  titulo: string
  /** lo que ya no se puede reservar */
  apagado?: boolean
  /** está en lo primero que se ve (la foto grande de la ficha): que cargue ya (ver FotoConRespaldo) */
  pronto?: boolean
  className?: string
  style?: React.CSSProperties
}) {
  const sinFoto = (
    <span className="gr-arte__sin-foto text-gr-line-strong">
      <Icon name="gift" size={40} strokeWidth={1.6} className="h-auto w-[30%]" />
    </span>
  )
  return (
    <div className={`gr-arte${apagado ? ' gr-arte--apagado' : ''} ${className}`} style={style}>
      {src ? <FotoConRespaldo src={src} alt={titulo} respaldo={sinFoto} pronto={pronto} className="gr-arte__foto" /> : sinFoto}
    </div>
  )
}

/**
 * Barra de las pantallas de adentro: volver, el título al medio y una acción opcional. El título es el h1 de la
 * pantalla, salvo que la pantalla tenga el suyo más abajo (titulo="p").
 * origen: para las pantallas a las que se llega desde varias secciones (Avisos, Perfil): ver BackLink.
 */
export function PageHeader({ title, back, backLabel = 'Volver', action, titulo: Titulo = 'h1', origen }: {
  title: string
  back?: string
  backLabel?: string
  action?: React.ReactNode
  titulo?: 'h1' | 'p'
  origen?: { pantalla: string; volver?: unknown }
}) {
  return (
    <header className="grid min-h-14 grid-cols-[48px_1fr_48px] items-center gap-2">
      <div>{back && <BackLink href={back} label={backLabel} origen={origen} />}</div>
      <Titulo className="truncate text-center text-[17px] font-bold tracking-[-0.02em]">{title}</Titulo>
      <div className="justify-self-end">{action}</div>
    </header>
  )
}

/** Título de sección con su "Ver más" a la derecha (gr-toque: se ve chico, pero se toca en 44 × 44). */
export function SectionHeader({ title, href, linkLabel = 'Ver más', id }: { title: React.ReactNode; href?: string; linkLabel?: string; id?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 id={id} className="gr-heading">{title}</h2>
      {href && <Link href={href} className="gr-toque flex-none text-sm font-semibold text-gr-acento-texto">{linkLabel}</Link>}
    </div>
  )
}

/** Fila de opciones: ícono en un círculo, título, bajada y flecha (va dentro de una tarjeta `gr-rows`). */
export function Row({ href, icon, title, sub, children }: {
  href?: string
  icon: IconName
  title: React.ReactNode
  sub?: React.ReactNode
  children?: React.ReactNode
}) {
  const adentro = (
    <>
      <span className="gr-row__icon"><Icon name={icon} size={20} /></span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-semibold">{title}</span>
        {sub && <span className="truncate text-[13px] text-gr-muted">{sub}</span>}
      </span>
      {children ?? (href && <Icon name="chevron" size={18} className="flex-none text-gr-muted" />)}
    </>
  )
  return href ? <Link href={href} className="gr-row">{adentro}</Link> : <div className="gr-row">{adentro}</div>
}

const ICONS = {
  back: <path d="M15 18l-6-6 6-6" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  // ver los deseos en cuadrícula o en lista (ver ElegirVista), y la manija para arrastrar uno (ver ListaDelDueno)
  cuadricula: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  filas: <><rect x="4" y="5" width="5" height="5" rx="1.2" /><rect x="4" y="14" width="5" height="5" rx="1.2" /><path d="M12 7.5h8" /><path d="M12 16.5h8" /></>,
  manija: <><circle cx="9" cy="6" r="1.2" /><circle cx="15" cy="6" r="1.2" /><circle cx="9" cy="12" r="1.2" /><circle cx="15" cy="12" r="1.2" /><circle cx="9" cy="18" r="1.2" /><circle cx="15" cy="18" r="1.2" /></>,
  close: <><path d="M6 6l12 12" /><path d="M18 6L6 18" /></>,
  expandir: <><path d="M14 4h6v6" /><path d="M10 20H4v-6" /><path d="M20 4l-6.5 6.5" /><path d="M4 20l6.5-6.5" /></>,
  home: <path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  wallet: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M16 12.5h2.5" /><path d="M6 6l9-3 1.5 3" /></>,
  gift: <><rect x="3" y="8" width="18" height="13" rx="2" /><path d="M12 8v13" /><path d="M3 12h18" /><path d="M12 8c-2-4-6-4-6-1.5S9 8 12 8c3 0 6-.5 6-1.5S14 4 12 8z" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14.5c2.4 0 4 1.6 4.5 4.5" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  camera: <><rect x="3" y="6" width="18" height="14" rx="3" /><circle cx="12" cy="13" r="3.5" /><path d="M9 6l1.5-2h3L15 6" /></>,
  paste: <><rect x="5" y="4.5" width="14" height="16.5" rx="2.5" /><path d="M9 4.5V3h6v1.5" /><path d="M9 11h6M9 15h4" /></>,
  // el agregado: una foto de la galería y escribirlo
  foto: <><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="M4 18l5-5 4 4 2.5-2.5L21 19" /></>,
  lapiz: <path d="M4 20h4L19.5 8.5a2.8 2.8 0 0 0-4-4L4 16z" />,
  chat: <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  more: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>,
  external: <><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  heart: <path d="M12 20s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.6C20 15.2 12 20 12 20z" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  play: <><circle cx="12" cy="12" r="9" /><path d="M10 8.5l5.5 3.5-5.5 3.5z" /></>,
  // Secciones de gustos y del perfil
  cake: <><path d="M4 21h16" /><rect x="5" y="12" width="14" height="9" rx="2" /><path d="M5 16c2 1.5 4.5 1.5 7 0s5-1.5 7 0" /><path d="M12 12V9" /><path d="M12 6.5c-1.1-1-1.1-2.6 0-3.8 1.1 1.2 1.1 2.8 0 3.8z" /></>,
  ball: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5l4 2.9-1.5 4.6h-5L8 10.4z" /><path d="M12 3v4.5M16 10.4l4.3-1.5M14.5 15l2.7 3.9M9.5 15l-2.7 3.9M8 10.4L3.7 8.9" /></>,
  shield: <><path d="M12 3l8 3v6c0 4.5-3.4 7.6-8 9-4.6-1.4-8-4.5-8-9V6z" /><path d="M9.3 4.1v14.6M14.7 4.1v14.6" /></>,
  star: <path d="M12 3l2.3 5.7L20 11l-5.7 2.3L12 19l-2.3-5.7L4 11l5.7-2.3z" />,
  paw: <><circle cx="6.5" cy="10.5" r="1.7" /><circle cx="10" cy="6.5" r="1.7" /><circle cx="14.5" cy="6.5" r="1.7" /><circle cx="18" cy="10.5" r="1.7" /><path d="M12.3 11.5c-3 0-6 4-6 6.5 0 2 2 2.5 3.5 2 1-.3 1.6-.6 2.5-.6s1.5.3 2.5.6c1.5.5 3.5 0 3.5-2 0-2.5-3-6.5-6-6.5z" /></>,
  bag: <><path d="M5 8h14l-1.2 13H6.2z" /><path d="M9 10V6.5a3 3 0 0 1 6 0V10" /></>,
  hanger: <><path d="M10 5.5a2 2 0 1 1 2 2v1.5" /><path d="M12 9L3.4 15.6c-.8.6-.4 1.9.6 1.9h16c1 0 1.4-1.3.6-1.9z" /></>,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.9s-1-1.6-1-2.6 1-1.5 2-1.5h2a4 4 0 0 0 4-4C21 6.5 17 3 12 3z" /><circle cx="7.5" cy="11.5" r="1.2" /><circle cx="10" cy="7.2" r="1.2" /><circle cx="15" cy="7.5" r="1.2" /></>,
  shirt: <path d="M8.5 3L3 6.2l2 4.3 2.2-1V21h9.6V9.5l2.2 1 2-4.3L15.5 3c-.6 1.5-1.9 2.4-3.5 2.4S9.1 4.5 8.5 3z" />,
  cup: <><path d="M4.5 9h12v4.5a6 6 0 0 1-12 0z" /><path d="M16.5 10h1.3a2.5 2.5 0 0 1 0 5h-1.6" /><path d="M8.5 2.8c-.8 1 .8 2 0 3.2M12.5 2.8c-.8 1 .8 2 0 3.2" /></>,
  ban: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>,
  note: <><path d="M5 4h14v11l-5 5H5z" /><path d="M14 20v-5h5" /><path d="M8 9h8M8 12.5h5" /></>,
  // eliminar
  basura: <><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 12.4a2 2 0 0 0 2 1.6h6a2 2 0 0 0 2-1.6L18 7" /><path d="M9 7V4.5h6V7" /></>,
  // un secreto (el amigo invisible): un antifaz
  antifaz: <><path d="M2.5 11c0-3.2 4.6-4.4 9.5-1.9 4.9-2.5 9.5-1.3 9.5 1.9 0 3.9-4.6 5.2-7.3 2.7-1.2-1.1-3.2-1.1-4.4 0C7.1 16.2 2.5 14.9 2.5 11z" /><ellipse cx="7.6" cy="11.3" rx="1.9" ry="1.3" /><ellipse cx="16.4" cy="11.3" rx="1.9" ry="1.3" /></>,
  // compartir: tres puntos unidos
  compartir: <><circle cx="17.5" cy="5.5" r="2.5" /><circle cx="6.5" cy="12" r="2.5" /><circle cx="17.5" cy="18.5" r="2.5" /><path d="M8.7 10.7l6.6-3.9M8.7 13.3l6.6 3.9" /></>,
  // "Me lo robo": copiarlo a tu lista
  copiar: <><rect x="8.5" y="8.5" width="12" height="12" rx="3" /><path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5" /></>,
  // La ficha del deseo: tiene que ser este mismo (una mira), sirve algo parecido (≈), se puede repetir
  mira: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="0.6" /></>,
  parecido: <><path d="M5 9.5c2.3-2 4.5-2 7 0s4.7 2 7 0" /><path d="M5 15.5c2.3-2 4.5-2 7 0s4.7 2 7 0" /></>,
  repetir: <><path d="M4.5 11.5A7 7 0 0 1 17 7.5l1.5 1.5" /><path d="M18.5 4.5V9H14" /><path d="M19.5 12.5A7 7 0 0 1 7 16.5L5.5 15" /><path d="M5.5 19.5V15H10" /></>,
  // Las categorías (Casa, Ropa y Hobbies usan home, shirt y palette)
  celu: <><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18h3" /></>,
  libro: <><path d="M5 19V5.5A2.5 2.5 0 0 1 7.5 3H19v13.5H7.5A2.5 2.5 0 0 0 5 19a2.5 2.5 0 0 0 2.5 2.5H19" /><path d="M9 7.5h6" /></>,
  entrada: <><path d="M3.5 9V7a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1v2a3 3 0 0 0 0 6v2a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-2a3 3 0 0 0 0-6z" /><path d="M14.5 6v2.5M14.5 10.75v2.5M14.5 15.5V18" /></>,
} as const

export type IconName = keyof typeof ICONS

export function Icon({ name, size = 22, strokeWidth = 2, className = '' }: {
  name: IconName
  size?: number
  strokeWidth?: number
  className?: string
}) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className}>
      {ICONS[name]}
    </svg>
  )
}

/** El <main> de una sección del menú: aparece con un fundido corto al llegar (la anterior ya se fue, no se superponen). */
export function Seccion({ className = '', ...props }: React.ComponentProps<'main'>) {
  return <main {...props} className={`gr-seccion ${className}`} />
}
