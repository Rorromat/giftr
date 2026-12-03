import { expect, test } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { aDondeVolver, claveDeVolver, conVolver, esPaso, esRutaInterna, nombreDeVolver, pantallaDe, rutaParaVolver, seSaltea, VOLVER_MAX } from '@/lib/volver'
import { AppHeader, BackLink, PageHeader } from '@/components/ui'

// "Volver" lleva a donde la persona estaba (?volver=), y solo si es una ruta de GiftR: si no, al destino de siempre.

test('vale una ruta de GiftR; otro sitio, un esquema o algo que no es un texto, no', () => {
  for (const ruta of ['/inicio', '/gente', '/gente#sugerencias', '/eventos?mes=10&dia=27', '/l/tok-euge', '/regalos', '/']) {
    expect(esRutaInterna(ruta), ruta).toBe(true)
    expect(rutaParaVolver(ruta, '/inicio')).toBe(ruta)
  }
  const malas = [
    '//otro.com', '/\\otro.com', '\\\\otro.com', 'https://otro.com/inicio', 'javascript:alert(1)', 'inicio', '', ' /inicio', '/ini cio',
    '/inicio\n//otro.com', '/a<b>', `/${'a'.repeat(VOLVER_MAX)}`, undefined, null, 7, ['/gente'], { ruta: '/gente' },
  ]
  for (const mala of malas) {
    expect(esRutaInterna(mala), String(mala).slice(0, 30)).toBe(false)
    expect(rutaParaVolver(mala, '/inicio')).toBe('/inicio')
  }
})

test('el link avisa desde dónde se abre, sin romper su búsqueda ni su ancla', () => {
  expect(conVolver('/avisos', '/gente')).toBe('/avisos?volver=%2Fgente')
  expect(conVolver('/l/tok?disp=1', '/inicio')).toBe('/l/tok?disp=1&volver=%2Finicio')
  expect(conVolver('/perfil#cumple', '/mi-lista')).toBe('/perfil?volver=%2Fmi-lista#cumple')
  // lo que se arma se puede leer de vuelta
  const vuelta = new URL(conVolver('/avisos', '/eventos?mes=10'), 'https://giftr.test').searchParams.get('volver')
  expect(vuelta).toBe('/eventos?mes=10')
  expect(esRutaInterna(vuelta)).toBe(true)
})

test('el botón dice adónde vuelve cuando se sabe', () => {
  expect(nombreDeVolver('/gente')).toBe('Volver a tu gente')
  expect(nombreDeVolver('/inicio#para-vos')).toBe('Volver a Inicio')
  expect(nombreDeVolver('/eventos?mes=10')).toBe('Volver a Todo el año')
  expect(nombreDeVolver('/perfil?volver=%2Fgente')).toBe('Volver a tu perfil')
  // las que tienen un link o un id adentro, por su forma
  expect(nombreDeVolver('/l/tok-euge')).toBe('Volver a la lista')
  expect(nombreDeVolver('/l/tok-euge?volver=%2Finicio')).toBe('Volver a la lista')
  expect(nombreDeVolver('/l/tok-euge/item/abc')).toBe('Volver al deseo')
  expect(nombreDeVolver('/invisible/abc#te-toco')).toBe('Volver al amigo invisible')
  expect(nombreDeVolver('/grupos/abc')).toBe('Volver a la lista en común')
  expect(nombreDeVolver('/l/tok-euge/item/abc/otra')).toBe('Volver')
  expect(nombreDeVolver('/grupos/nuevo')).toBe('Volver')
  expect(claveDeVolver('/avisos')).toBe('gr-volver:/avisos')
})

// Atrás (deslizar, el botón del celu) y la flecha llevan a donde la persona estaba, salteando lo que ya no tiene sentido.

test('la misma pantalla es la misma aunque cambie la búsqueda o el ancla, salvo donde la búsqueda cambia de pantalla', () => {
  expect(pantallaDe('/mi-lista?agregado=abc')).toBe('/mi-lista')
  expect(pantallaDe('/l/tok?disp=1&volver=%2Fgente#deseo-1')).toBe('/l/tok')
  expect(pantallaDe('/perfil/')).toBe('/perfil')
  // el mes y el día de Todo el año, y el paso de una lista en común o de una sorpresa nueva
  expect(pantallaDe('/eventos?mes=10&dia=27')).toBe('/eventos?10/27')
  expect(pantallaDe('/eventos')).toBe('/eventos')
  expect(pantallaDe('/grupos/nuevo?ocasion=cumple')).not.toBe(pantallaDe('/grupos/nuevo'))
  expect(pantallaDe('/sorpresa/nueva?amigo=abc')).not.toBe(pantallaDe('/sorpresa/nueva'))
  expect(pantallaDe('/sorpresa/nueva?error=1')).toBe(pantallaDe('/sorpresa/nueva'))
})

test('los formularios son pasos; las pantallas donde se está, no', () => {
  for (const paso of ['/agregar', '/editar/abc', '/grupos/nuevo', '/grupos/nuevo?ocasion=cumple', '/sorpresa/nueva?sin=1', '/invisible/nuevo',
    '/invisible/abc/editar', '/perfil/gustos/deportes?volver=lista', '/perfil/borrar', '/bienvenida', '/']) {
    expect(esPaso(paso), paso).toBe(true)
  }
  for (const lugar of ['/inicio', '/mi-lista', '/deseo/abc', '/l/tok', '/l/tok/item/abc', '/invisible/abc', '/sorpresa/abc', '/perfil', '/perfil/gustos']) {
    expect(esPaso(lugar), lugar).toBe(false)
  }
})

test('yendo para atrás se saltea la misma pantalla y el formulario ya mandado, pero no un paso desde otro paso', () => {
  // Mi lista → Agregar → (guardar) Mi lista: atrás no vuelve a Agregar ni a la Mi lista de antes
  expect(seSaltea('/mi-lista?agregado=abc', '/agregar')).toBe(true)
  expect(seSaltea('/mi-lista?agregado=abc', '/mi-lista')).toBe(true)
  expect(seSaltea('/mi-lista', '/inicio')).toBe(false)
  // en el segundo paso de un formulario, atrás es el primero
  expect(seSaltea('/grupos/nuevo?ocasion=cumple', '/grupos/nuevo')).toBe(false)
  expect(seSaltea('/perfil/gustos/futbol', '/perfil/gustos/deportes')).toBe(false)
})

test('a dónde vuelve: la entrada más cercana que no se saltea y es de GiftR', () => {
  // la más cercana primero
  expect(aDondeVolver('/l/tok/item/abc', ['/l/tok?volver=%2Fgente', '/gente'])).toBe(0)
  // guardó un deseo editado: el Editar y el deseo de antes quedan atrás
  expect(aDondeVolver('/deseo/abc', ['/editar/abc', '/deseo/abc', '/mi-lista', '/inicio'])).toBe(2)
  // Agregar desde Mi lista, guardado: a donde estaba antes de Mi lista
  expect(aDondeVolver('/mi-lista?agregado=abc', ['/agregar', '/mi-lista', '/inicio'])).toBe(2)
  // otro sitio (o una que ya no está) no cuenta; sin ninguna, -1 (se entró directo)
  expect(aDondeVolver('/inicio', ['', 'https://otro.com/x', '/gente'])).toBe(2)
  expect(aDondeVolver('/inicio', [])).toBe(-1)
  expect(aDondeVolver('/l/tok', ['/l/tok?disp=1', '/l/tok'])).toBe(-1)
})

test('la campanita y tu foto, en cada sección, llevan a Avisos y a Perfil diciendo desde dónde', () => {
  const header = (desde?: string) => renderToStaticMarkup(createElement(AppHeader, { nombre: 'Euge', foto: null, avisos: 2, desde }))
  expect(header('/gente')).toContain('href="/avisos?volver=%2Fgente"')
  expect(header('/gente')).toContain('href="/perfil?volver=%2Fgente"')
  expect(header('/regalos')).toContain('href="/perfil?volver=%2Fregalos"')
  // sin decir desde dónde, los links de siempre
  expect(header()).toContain('href="/avisos"')
  expect(header()).toContain('href="/perfil"')
})

test('"Volver" con origen: el ?volver= si es de GiftR; si no, el destino de siempre', () => {
  const link = (volver: unknown) => renderToStaticMarkup(createElement(BackLink, { href: '/gente', label: 'Volver a tu gente', origen: { pantalla: '/l/tok', volver } }))
  expect(link('/inicio')).toContain('href="/inicio"')
  expect(link('/inicio')).toContain('aria-label="Volver a Inicio"')
  for (const malo of [undefined, '//otro.com', 'https://otro.com']) {
    expect(link(malo)).toContain('href="/gente"')
    expect(link(malo)).toContain('aria-label="Volver a tu gente"')
  }
  // sin origen, el link fijo de siempre, con su nombre
  expect(renderToStaticMarkup(createElement(BackLink, { href: '/gente', label: 'Volver a tu gente' }))).toContain('href="/gente"')
  const pagina = renderToStaticMarkup(createElement(PageHeader, { title: 'Tu perfil', back: '/mi-lista', origen: { pantalla: '/perfil', volver: '/regalos' } }))
  expect(pagina).toContain('href="/regalos"')
  expect(pagina).toContain('aria-label="Volver a tus regalos"')
})
