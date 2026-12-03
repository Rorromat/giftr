'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

// Sin bajada debajo del título: la de una ocupaba dos renglones y la de la otra uno, y las pestañas se corrían al cambiar.
const PESTANAS = [
  { href: '/regalos', nombre: 'Tus regalos', titulo: 'Tus regalos' },
  { href: '/cuentas', nombre: 'Cuentas', titulo: 'Cuentas' },
]

/**
 * El título y las pestañas de Tus regalos y Cuentas (la pestaña y el título dicen lo mismo: la app le habla de vos). Vive en el layout de las dos (ver (regalos)/layout.tsx), así que al
 * pasar de una a otra no se vuelve a montar: la pastilla negra se desliza y el título cambia desde el toque mismo, como
 * la barra de abajo (ver BottomNav). Las dos se precargan completas, así el cambio suele ser instantáneo; si no, lo de
 * abajo se apaga hasta que llega la otra. Pasar de una a otra no suma una entrada al historial (como las pestañas de una app):
 * atrás va a donde estaba antes de Regalos.
 */
export function PestanasRegalos() {
  const path = usePathname()
  // La pestaña tocada, mientras la navegación todavía no cambió la URL; apenas cambia se olvida (como en BottomNav).
  const [toque, setToque] = useState<{ href: string; desde: string } | null>(null)
  if (toque && toque.desde !== path) setToque(null)
  const pendiente = !!toque && toque.desde === path && toque.href !== path
  const marcada = pendiente ? toque.href : path
  const i = Math.max(0, PESTANAS.findIndex((p) => p.href === marcada))
  return (
    <>
      <h1 className="gr-title">{PESTANAS[i].titulo}</h1>
      {/* pendiente: mientras llega la otra, lo de abajo se apaga (ver .gr-segmented--desliza en tokens.css) */}
      <nav aria-label="Regalos y cuentas" className="gr-segmented gr-segmented--desliza" data-columna={i} data-pendiente={pendiente || undefined}>
        {PESTANAS.map((p) => (
          <Link key={p.href} href={p.href} prefetch replace onNavigate={() => setToque({ href: p.href, desde: path })}
                aria-current={path === p.href ? 'page' : undefined} data-marcado={marcada === p.href || undefined}>
            {p.nombre}
          </Link>
        ))}
      </nav>
    </>
  )
}
