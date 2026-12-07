import { readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { refrescaEn, tironDe } from '@/components/Refrescar'

const APP = join(__dirname, '..', 'src', 'app')

/** Todas las pantallas de la app, como rutas (sin los grupos entre paréntesis; un [segmento] queda como "x"). */
function pantallas(dir = APP): string[] {
  const salen: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name)
    if (e.isDirectory()) salen.push(...pantallas(ruta))
    else if (e.name === 'page.tsx') {
      const partes = relative(APP, dir).split(sep).filter((p) => p && !/^\(.*\)$/.test(p)).map((p) => (/^\[.*\]$/.test(p) ? 'x' : p))
      salen.push(`/${partes.join('/')}`)
    }
  }
  return salen
}

// Tirar para actualizar: donde lo que se ve lo pueden cambiar otros (un sorteo, una reserva, un aviso); nunca en un
// formulario ni en las pantallas de una sola vez.
const SI = ['/inicio', '/novedades', '/gente', '/cuentas', '/regalos', '/mi-lista', '/eventos', '/avisos', '/deseo/x', '/grupos/x',
  '/invisible/x', '/sorpresa/x', '/fechas/x', '/l/x', '/l/x/item/x', '/l/x/perfil']
const NO = ['/', '/agregar', '/privacidad', '/bot', '/perfil', '/perfil/borrar', '/perfil/gustos', '/perfil/gustos/x', '/bienvenida',
  '/bienvenida/avisos', '/bienvenida/listo', '/amigo/x', '/editar/x', '/gente/agregar', '/mi-lista/recibidos', '/grupos',
  '/grupos/nuevo', '/grupos/unirme/x', '/invisible/nuevo', '/invisible/x/editar', '/invisible/unirme/x', '/sorpresa/nueva',
  '/sorpresa/x/editar', '/l/x/volver']

describe('refrescaEn', () => {
  it('en las secciones, un grupo, un deseo, un amigo invisible, una sorpresa y la lista compartida', () => {
    for (const p of SI) expect(refrescaEn(p), p).toBe(true)
    // con el id de verdad, igual
    expect(refrescaEn('/invisible/03265a65-b119-405e-bd5b-2fbbe11c26d3')).toBe(true)
  })
  it('no en los formularios, la portada, la bienvenida ni las de una sola vez', () => {
    for (const p of NO) expect(refrescaEn(p), p).toBe(false)
  })
  it('cada pantalla está decidida: una nueva tiene que ir a SI o a NO (antes el amigo invisible había quedado afuera)', () => {
    const sinDecidir = pantallas().filter((p) => !SI.includes(p) && !NO.includes(p))
    expect(sinDecidir).toEqual([])
    expect(pantallas().length).toBe(SI.length + NO.length)
  })
})

describe('tironDe', () => {
  it('sigue al dedo cada vez menos y nunca pasa el tope', () => {
    expect(tironDe(0)).toBe(0)
    expect(tironDe(-50)).toBe(0)
    expect(tironDe(40)).toBeGreaterThan(20)
    expect(tironDe(200) - tironDe(100)).toBeLessThan(tironDe(100) - tironDe(0))
    expect(tironDe(5000)).toBeLessThanOrEqual(130)
  })
  it('llega al umbral (64) con un tirón decidido, no con un roce', () => {
    expect(tironDe(80)).toBeLessThan(64)
    expect(tironDe(150)).toBeGreaterThanOrEqual(64)
  })
})
