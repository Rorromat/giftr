// Para saber si hay red antes de pedir lo nuevo (tirar para actualizar, <Refrescar>): sin red, router.refresh recarga la
// página entera y en la app instalada quedaba la pantalla de "sin conexión" del sistema. No toca la base ni pide sesión.
export function GET() {
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
}
