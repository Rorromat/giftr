// "Volver" lleva a donde la persona estaba. La campanita y tu foto están en las cuatro secciones, y la lista de alguien se
// abre desde Inicio, Tu gente o Todo el año: con un destino fijo, quien abría Avisos desde Tu gente volvía a Inicio y
// perdía el lugar. El origen viaja en ?volver= (como lo compartido desde otra app, ver esRutaAgregar) y se usa solo si es
// una ruta de GiftR; si no (entró por un link, o lo que llegó no es nuestro), vale el destino de siempre.

/** Lo más largo que se acepta: una ruta de GiftR con su búsqueda entra de sobra. */
export const VOLVER_MAX = 200

/**
 * Si es una ruta de GiftR a la que se puede volver: empieza con una sola barra y no trae nada que un navegador pueda leer
 * como otro sitio ("//otro.com", "/\otro.com") ni caracteres raros. No alcanza con que empiece con "/".
 */
export function esRutaInterna(v: unknown): v is string {
  return typeof v === 'string' && v.length <= VOLVER_MAX && /^\/(?![/\\])[A-Za-z0-9/_\-.~%?&=#+]*$/.test(v)
}

/** Adónde vuelve: el origen si es una ruta de GiftR; si no, el destino de siempre. */
export const rutaParaVolver = (v: unknown, respaldo: string): string => (esRutaInterna(v) ? v : respaldo)

/** El mismo link, avisando desde dónde se abre (para que su "Volver" traiga de vuelta acá). */
export function conVolver(href: string, desde: string): string {
  const [sinAncla, ancla] = href.split('#', 2)
  return `${sinAncla}${sinAncla.includes('?') ? '&' : '?'}volver=${encodeURIComponent(desde)}${ancla ? `#${ancla}` : ''}`
}

const NOMBRES: Record<string, string> = {
  '/inicio': 'Volver a Inicio', '/gente': 'Volver a tu gente', '/regalos': 'Volver a tus regalos', '/cuentas': 'Volver a Cuentas',
  '/mi-lista': 'Volver a tu lista', '/avisos': 'Volver a Avisos', '/eventos': 'Volver a Todo el año', '/novedades': 'Volver a lo nuevo de tus amigos',
  '/perfil': 'Volver a tu perfil', '/perfil/gustos': 'Volver a tus gustos',
}

/** Las pantallas que no tienen un nombre fijo, por su forma: la lista de alguien, un deseo, una lista en común… */
const NOMBRES_POR_FORMA: [RegExp, string][] = [
  [/^\/l\/[^/]+\/item\/[^/]+$/, 'Volver al deseo'],
  [/^\/l\/[^/]+\/perfil$/, 'Volver al perfil'],
  [/^\/l\/[^/]+$/, 'Volver a la lista'],
  [/^\/deseo\/[^/]+$/, 'Volver al deseo'],
  // (no los de armar uno nuevo)
  [/^\/grupos\/(?!nuevo$)[^/]+$/, 'Volver a la lista en común'],
  [/^\/invisible\/(?!nuevo$)[^/]+$/, 'Volver al amigo invisible'],
  [/^\/sorpresa\/(?!nueva$)[^/]+$/, 'Volver a la sorpresa'],
  [/^\/fechas\/[^/]+$/, 'Volver a la fecha'],
]

/** Cómo se llama el botón para quien no lo ve: "Volver a tu gente" si se sabe adónde va; si no, "Volver". */
export function nombreDeVolver(ruta: string): string {
  const camino = ruta.split(/[?#]/)[0]
  return NOMBRES[camino] ?? NOMBRES_POR_FORMA.find(([forma]) => forma.test(camino))?.[1] ?? 'Volver'
}

// Atrás (el gesto de deslizar, o el botón del celu) y la flecha "Volver" llevan al mismo lugar: a donde la persona estaba,
// salteando lo que ya no tiene sentido volver a ver. Un formulario que ya se mandó (Agregar, Editar, armar una sorpresa…)
// no es un lugar donde estaba: se lo deja atrás. Y la misma pantalla dos veces seguidas (Mi lista, Agregar, y de vuelta
// en Mi lista con lo recién agregado) es una sola: atrás desde ahí va a donde estaba antes de Mi lista. Ver Pila y Volver.

/**
 * Qué pantalla es, para saber si dos entradas del historial son la misma: el camino, sin la búsqueda (?agregado=,
 * ?volver=, un filtro) ni el ancla. Salvo donde la búsqueda cambia de pantalla: el mes y el día de Todo el año, y el paso
 * de una lista en común nueva (?ocasion=, después de elegir para qué es) y el de una sorpresa (para quién es).
 */
export function pantallaDe(ruta: string): string {
  const url = new URL(ruta, 'https://giftr.invalid')
  const camino = url.pathname.replace(/\/+$/, '') || '/'
  const vista = (claves: string[]) => claves.map((c) => url.searchParams.get(c)).filter(Boolean).join('/')
  if (camino === '/eventos') return [camino, vista(['mes', 'dia'])].filter(Boolean).join('?')
  if (camino === '/grupos/nuevo') return [camino, vista(['ocasion'])].filter(Boolean).join('?')
  if (camino === '/sorpresa/nueva') return [camino, vista(['para', 'amigo', 'sin'])].filter(Boolean).join('?')
  return camino
}

/**
 * Las pantallas que son un paso de algo que se hace una vez (un formulario, entrar, sumarse con un link): al terminar se
 * sigue de largo, y para atrás no se vuelve a ellas.
 */
const PASOS = [
  /^\/$/, /^\/bienvenida(\/avisos)?$/, /^\/agregar$/, /^\/editar\/[^/]+$/, /^\/grupos\/nuevo$/, /^\/grupos\/unirme\/[^/]+$/,
  /^\/sorpresa\/nueva$/, /^\/sorpresa\/[^/]+\/editar$/, /^\/invisible\/nuevo$/, /^\/invisible\/[^/]+\/editar$/,
  /^\/invisible\/unirme\/[^/]+$/, /^\/amigo\/[^/]+$/, /^\/perfil\/gustos\/[^/]+$/, /^\/perfil\/borrar$/, /^\/l\/[^/]+\/volver(\/.*)?$/,
]
export const esPaso = (ruta: string) => PASOS.some((p) => p.test(pantallaDe(ruta).split('?')[0]))

/**
 * Si, yendo para atrás desde `desde`, la entrada `hasta` se saltea: es la misma pantalla (lo que quedó de antes de mandar un
 * formulario, o de antes de tocar un ancla), o es el paso de un formulario y se viene de afuera de él (ya se mandó). Entre
 * pasos sí se vuelve: del segundo paso de una lista en común nueva, al primero.
 */
export const seSaltea = (desde: string, hasta: string) => pantallaDe(desde) === pantallaDe(hasta) || (esPaso(hasta) && !esPaso(desde))

/**
 * A cuál de las entradas de abajo (la más cercana primero) se vuelve desde `actual`: la primera que no se saltea. -1 si
 * no hay ninguna (se entró directo, por un link o una notificación): ahí "Volver" va al destino de siempre.
 */
export const aDondeVolver = (actual: string, debajo: string[]) => debajo.findIndex((ruta) => esRutaInterna(ruta) && !seSaltea(actual, ruta))

/** Dónde se recuerda, mientras dura la pestaña, desde dónde se abrió cada pantalla (ver VolverAOrigen). */
export const claveDeVolver = (pantalla: string) => `gr-volver:${pantalla}`
