import { sql, type SQL } from 'drizzle-orm'
import { pgTable, uuid, text, integer, smallint, boolean, doublePrecision, timestamp, date, jsonb, primaryKey, index, uniqueIndex, check, customType, type AnyPgColumn } from 'drizzle-orm/pg-core'
import type { Gustos } from '@/lib/gustos'
import type { Ocasion } from '@/lib/ocasiones'

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  googleId: text('google_id').notNull().unique(),
  nombre: text('nombre').notNull(),
  // El último email que dio Google para esta cuenta, solo como dato. No es único ni identifica a nadie (eso es google_id):
  // si Google le da ese email a otra cuenta (una de trabajo que se borró y se volvió a crear, o una dirección que pasó a
  // otra persona), entra como alguien nuevo. Unirla a la vieja por el email le daría las reservas y listas del otro.
  email: text('email').notNull(),
  avatarUrl: text('avatar_url'),
  // Cumpleaños sin año (alimenta Eventos de la gente que sigue su lista).
  cumpleDia: smallint('cumple_dia'),
  cumpleMes: smallint('cumple_mes'),
  // Gustos de la bienvenida (deportes, club, marcas, talles…): pistas para los que regalan.
  gustos: jsonb('gustos').$type<Gustos>(),
  // Cuándo pasó por la bienvenida (la completó o la salteó). Vacío: se la mostramos al entrar.
  bienvenidaAt: timestamp('bienvenida_at', { withTimezone: true }),
  // Cuándo subió su foto de perfil (versiona la URL /foto/:id). Vacío: se usa la de Google o las iniciales.
  fotoAt: timestamp('foto_at', { withTimezone: true }),
  // Cuándo tocó "Probar" en Avisos por última vez: uno por minuto (ver probarAviso).
  avisoProbadoAt: timestamp('aviso_probado_at', { withTimezone: true }),
  // Cuándo le preguntamos si quería avisos: en la bienvenida o, a los que ya estaban, con el cartel de una sola vez (ver
  // preguntarAvisos). Vacío: todavía no.
  avisosPreguntadosAt: timestamp('avisos_preguntados_at', { withTimezone: true }),
  // El nombre de usuario ("euge.mateus", sin la @), para que lo encuentren y lo agreguen como amigo. Se le sugiere uno al
  // entrar (ver asegurarUsuario) y lo cambia en Perfil. En minúsculas, único.
  usuario: text('usuario').unique(),
  // El link para sumarse como amigo (/amigo/<token>): quien lo abre y acepta queda amigo sin otra solicitud. Se crea la
  // primera vez que se comparte.
  amigoToken: text('amigo_token').unique(),
  // Cuándo eligió su nombre en Perfil (vacío: usa el de Google, que se pone al día al entrar). Con uno elegido, entrar con
  // Google no se lo pisa (ver upsertUserFromGoogle).
  nombreElegidoAt: timestamp('nombre_elegido_at', { withTimezone: true }),
  // Cuándo abrió Avisos por última vez: los de después son nuevos (la campanita los cuenta).
  avisosVistosAt: timestamp('avisos_vistos_at', { withTimezone: true }),
  // Su alias o CVU/CBU, para que le transfieran su parte de un regalo grupal (lo carga en Perfil; ver validarAliasPago).
  // No es parte del perfil: solo le llega a quien le debe plata en Cuentas (ver misCuentas y avisarCompra).
  aliasPago: text('alias_pago'),
  // Solo en la fila que queda en lugar de una cuenta borrada ("Cuenta eliminada", ver borrarCuenta): la que sostiene lo
  // que esa persona compartía con otros (un regalo grupal ya comprado, un amigo invisible sorteado). No es de nadie: sin
  // mail ni foto, con un google_id que Google no da, y no aparece en búsquedas ni se le manda nada.
  eliminadaAt: timestamp('eliminada_at', { withTimezone: true }),
}, (t) => [
  // las solicitudes de amistad por mail: a quién le llegan (el mail de Google, sin importar mayúsculas)
  index('users_email_lower_idx').on(sql`lower(${t.email})`),
])

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (v) => Buffer.from(v),
})

// Foto de perfil subida por el usuario: JPEG chico (400x400, sin metadatos). Aparte de users para no traerla en cada consulta.
export const fotosPerfil = pgTable('fotos_perfil', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  datos: bytea('datos').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * El id de la foto subida que usa un foto_url (/foto/deseo/:id, o un link entero a esa ruta, con lo que siga), en
 * minúsculas; null si no usa ninguna. La limpieza de fotos (guardarFotoDeseo) busca con esto, y el índice de items es
 * sobre esto mismo: si no, para cada foto recorría todos los deseos de la base.
 */
export const idDeFotoDeseo = (fotoUrl: AnyPgColumn): SQL => sql`lower(substring(${fotoUrl} from '/foto/deseo/([0-9A-Fa-f-]{36})'))`

// Foto de un deseo subida desde el teléfono (galería, cámara o pegada): JPEG de hasta 1200px, sin metadatos.
// El deseo la usa como /foto/deseo/:id; se sube antes de guardar el deseo, por eso no apunta a items.
// Índice por usuario y fecha: el cupo de subidas por día y la limpieza de las que nadie usa (ver guardarFotoDeseo).
export const fotosDeseo = pgTable('fotos_deseo', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  datos: bytea('datos').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('fotos_deseo_user_id_created_at_idx').on(t.userId, t.createdAt)])

// Cada vez que un usuario nos hace pedir algo afuera (leer la página del link de un producto, traer su foto): solo
// para el tope por día y por rato (ver anotarPedidoAfuera). No se guarda el link. Índice por usuario y fecha: el conteo
// y la limpieza de las de más de un día.
export const pedidosAfuera = pgTable('pedidos_afuera', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('pedidos_afuera_user_id_created_at_idx').on(t.userId, t.createdAt)])

// Tres tipos de lista:
// - personal: una por usuario, su dueño es owner_id (único).
// - grupo: una lista en común ("Nuestra casa"); owner_id queda vacío y sus dueños están en list_members.
//   Los que regalan la ven como una sola lista por share_token; invite_token suma co-dueños.
// - sorpresa: un regalo que alguien le arma a otro y no está en su lista (ver sorpresas.ts). Sin dueños: un solo deseo,
//   el regalo grupal que lo divide y su link (share_token), que solo se abre con sesión. Para quién: un usuario
//   (para_user_id), que para todo lo de la capa oculta cuenta como dueño y nunca la ve, o alguien sin GiftR (su nombre,
//   en nombre, y la fecha si la saben, en evento_fecha).
export const lists = pgTable('lists', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').references(() => users.id).unique(),
  shareToken: text('share_token').notNull().unique(),
  tipo: text('tipo', { enum: ['personal', 'grupo', 'sorpresa'] }).notNull().default('personal'),
  nombre: text('nombre'),
  descripcion: text('descripcion'),
  inviteToken: text('invite_token').unique(),
  // Cuándo se cambió el link para regalar por última vez (vacío: nunca). Lo de antes de esa fecha no lleva al link nuevo.
  shareTokenAt: timestamp('share_token_at', { withTimezone: true }),
  // Fecha del grupo ("cumplen el 12/10"); anual se repite todos los años, si no es una sola vez.
  eventoFecha: date('evento_fecha'),
  eventoAnual: boolean('evento_anual').notNull().default(true),
  // Al cambiar o quitar la fecha del grupo, desde cuándo lo comprado era para el evento que venía (vacío: sin corte): lo
  // de antes es del que ya pasó aunque la fecha nueva no lo encuentre (ver desdeElUltimoEvento).
  corteEvento: timestamp('corte_evento', { withTimezone: true }),
  // Solo en una sorpresa: para quién es (vacío si no usa GiftR) y quién la armó.
  paraUserId: uuid('para_user_id').references(() => users.id),
  creadaPor: uuid('creada_por').references(() => users.id),
  // Solo en una sorpresa para una lista en común (Bauti): esa lista. Los que la arman (o la armaron) no la ven, como el que
  // recibe una sorpresa (ver esOFueDuenoSql). Vacío en todas las demás.
  paraListId: uuid('para_list_id').references((): AnyPgColumn => lists.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Un grupo que es el cumple de alguien (la lista de Juancito): su fecha es la del cumple, todos los años (ver
  // ANIO_DE_CUMPLE), y en Eventos y en el link dice "Cumple de…".
  esCumple: boolean('es_cumple').notNull().default(false),
  // La foto de un grupo (la cara de Juancito), subida como la de un deseo: /foto/deseo/:id (ver guardarFotoDeseo).
  fotoUrl: text('foto_url'),
  // "Solo con cuenta se ve quién reservó": quien entra sin cuenta (un invitado, con el nombre que quiera) ve qué está
  // ocupado pero no por quién (ver veQuienReservo). Sin esto, la dueña abría su link en una ventana privada, se anotaba como
  // "Tía" y veía todo. Prendida por defecto. Las listas de antes de que existiera (que nacieron apagadas sin que nadie lo
  // eligiera) se prendieron después (0051); las que alguien apagó a mano siguen apagadas.
  nombresSoloConCuenta: boolean('nombres_solo_con_cuenta').notNull().default(true),
  // De qué evento ya cerró "¿Qué te regalaron?" (la fecha de ese cumple): marcó lo que recibió o tocó "Ahora no", y la
  // tarjeta no vuelve hasta el evento que viene (ver post-evento.ts). Vacío: nunca la cerró.
  postEventoHecho: date('post_evento_hecho'),
  // Solo en una lista en común: para qué es (un casamiento, un baby shower, la casa nueva…), elegida al crearla. De ahí
  // salen el nombre que se sugiere, la tapa, los deseos para empezar y lo que se manda por WhatsApp (ver ocasiones.ts).
  // Que es un cumple lo sigue diciendo es_cumple, que se cambia con la fecha: para leerla, siempre ocasionDeLista.
  ocasion: text('ocasion').$type<Ocasion>().notNull().default('otra'),
}, (t) => [
  // las sorpresas para alguien: en su lista, para los que le regalan (ver sorpresasPara)
  index('lists_para_user_id_idx').on(t.paraUserId).where(sql`${t.paraUserId} is not null`),
  // y las de una lista en común, en esa lista
  index('lists_para_list_id_idx').on(t.paraListId).where(sql`${t.paraListId} is not null`),
  // la limpieza de fotos subidas que nadie usa (ver guardarFotoDeseo) también mira las de los grupos
  index('lists_foto_deseo_idx').on(idDeFotoDeseo(t.fotoUrl)).where(sql`${t.fotoUrl} is not null`),
])

// Listas que un usuario abrió como regalador: su gente. Sus cumples y fechas aparecen en Eventos.
// Índice por lista: al cambiar el link para regalar se borran los que la seguían (la clave empieza por el usuario).
export const listFollows = pgTable('list_follows', {
  userId: uuid('user_id').notNull().references(() => users.id),
  listId: uuid('list_id').notNull().references(() => lists.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.listId] }), index('list_follows_list_id_idx').on(t.listId)])

export const listMembers = pgTable('list_members', {
  listId: uuid('list_id').notNull().references(() => lists.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Cuándo salió del grupo. La fila queda: ya no edita, pero sigue sin ver la capa oculta de lo que armó (ver acceso.ts).
  salioAt: timestamp('salio_at', { withTimezone: true }),
  // La última vez que se sumó (o volvió) al grupo. created_at no cambia al volver (y da la antigüedad, ver sacarDelGrupo).
  // Lo que un invitado dijo de esta lista antes de esa fecha ya no vale: puede ser este mismo, ahora dueño (ver accesoALista).
  unidoAt: timestamp('unido_at', { withTimezone: true }).notNull().defaultNow(),
  // Qué es la lista para este dueño ("Hijo", "Abuela", "Tío abuelo" o lo que escribió): cada uno el suyo, porque la abuela
  // de uno es la madre de otro (ver PARENTESCOS). Vacío: no lo dijo, o la lista no es de una persona ("Nuestra casa").
  parentesco: text('parentesco'),
},(t) => [primaryKey({ columns: [t.listId, t.userId] }), index('list_members_user_id_idx').on(t.userId)])

export const items = pgTable('items', {
  id: uuid('id').defaultRandom().primaryKey(),
  listId: uuid('list_id').notNull().references(() => lists.id),
  // aporte: plata y no un objeto ("Luna de miel", "Cochecito"): no se reserva, aportan todos los que quieran, por
  // transferencia al alias del deseo (ver aportar, en claims.ts). Se elige al cargarlo y no cambia.
  tipo: text('tipo', { enum: ['exacto', 'idea', 'aporte'] }).notNull(),
  titulo: text('titulo').notNull(),
  notas: text('notas'),
  fotoUrl: text('foto_url'),
  precio: text('precio'),
  rangoPrecio: text('rango_precio'),
  // El precio en número, al lado del texto (que es lo que se muestra, tal cual lo escribió): quien abre la lista con un
  // presupuesto filtra "hasta $X". Se lee del texto al guardar (ver leerPrecio y numerosDelPrecio): el piso, el techo si es
  // un rango ("$20.000 a $40.000") y la moneda. Null: sin precio, o uno que no se pudo leer ("a consultar").
  precioMin: integer('precio_min'),
  precioMax: integer('precio_max'),
  precioMoneda: text('precio_moneda', { enum: ['ARS', 'USD'] }),
  // Cuándo se cargó o cambió el precio (o el dueño dijo que sigue igual): con inflación, uno de hace cuatro meses ya no es
  // el de hoy, y se le avisa a quien regala (ver antiguedadDelPrecio).
  precioAt: timestamp('precio_at', { withTimezone: true }),
  // La categoría: una de las sugeridas (ver CATEGORIAS) o la que escriba el dueño.
  categoria: text('categoria'),
  // Dónde lo puso el dueño al ordenar su lista (arrastrando, ver ordenarDeseos): de menor a mayor. Null: nunca la ordenó,
  // o lo agregó después; va al final, por fecha de carga (ver ORDEN_DE_LISTA).
  orden: doublePrecision('orden'),
  prioridad: text('prioridad', { enum: ['mucho', 'gustaria', 'suelta'] }).notNull().default('gustaria'),
  cantidad: integer('cantidad').notNull().default(1),
  repetible: boolean('repetible').notNull().default(false),
  // me_lo_regalaron: lo marcó recibido después del evento (ver post-evento.ts). Sale de la lista como los otros dos, pero
  // va a "Recibidos" y a los que regalan no les libera nada: lo reservado queda como comprado.
  estadoDueno: text('estado_dueno', { enum: ['activo', 'lo_tengo', 'no_lo_quiero', 'me_lo_regalaron'] }).notNull().default('activo'),
  // "Eliminar" (ver borrarDeseo): para los que regalan es "Ya no lo quiero" (estadoDueno), así nadie pierde lo que ya
  // compró ni el dueño se entera de si alguien lo había reservado; para el dueño desaparece, también de los archivados.
  borradoAt: timestamp('borrado_at', { withTimezone: true }),
  linkTienda: text('link_tienda'),
  // Un video del producto (YouTube, TikTok, Instagram, Vimeo…): se ve en el deseo (ver VideoDeseo).
  videoUrl: text('video_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Al volverlo a poner (ver restoreItem), lo comprado para un evento anterior ya se regaló: lo de antes de esta fecha no
  // ocupa (ver ocupaSql). Null: nunca volvió, ocupa todo lo comprado (salvo en una idea que se puede repetir).
  ocupaDesde: timestamp('ocupa_desde', { withTimezone: true }),
  // Solo en uno que le regalaron (estado_dueno me_lo_regalaron): cuándo lo marcó y para qué evento fue (la fecha de ese
  // cumple: "Recibidos · cumple 2026"). Las reservas que ese toque dejó como compradas llevan esa misma hora (ver
  // archiveItem): con "Me equivoqué" vuelven a ser reservas.
  recibidoAt: timestamp('recibido_at', { withTimezone: true }),
  recibidoEvento: date('recibido_evento'),
  // Solo en un aporte en plata: el alias o CVU a donde transferir y, si quiso, cuánto quiere juntar (en pesos). El alias
  // es de este deseo y no el del perfil (users.alias_pago, que solo ve quien le debe plata): este lo ve cualquiera que
  // tenga el link de la lista, y lo carga quien crea el deseo sabiéndolo (ver validarAliasPago).
  aporteAlias: text('aporte_alias'),
  aporteMeta: integer('aporte_meta'),
}, (t) => [
  index('items_foto_deseo_idx').on(idDeFotoDeseo(t.fotoUrl)),
  // los deseos de una lista, en el orden en que se cargaron: cada vista de lista, la vista previa y Eventos
  index('items_list_id_created_at_idx').on(t.listId, t.createdAt),
])

// Un invitado por link: solo su nombre. Su credencial es la cookie con el id firmado (src/lib/cookie-invitado.ts).
export const guestIdentities = pgTable('guest_identities', {
  id: uuid('id').defaultRandom().primaryKey(),
  nombre: text('nombre').notNull(),
  // De antes: ya no se pide ni se usa para unirlo a una cuenta (nadie lo verificaba).
  email: text('email'),
  promotedToUserId: uuid('promoted_to_user_id').references(() => users.id),
  // En qué lista se anotó con su nombre y cuándo: para el tope de invitados nuevos por lista y por día (ver
  // anotarInvitado). Vacío en los de antes de que hubiera tope (no cuentan).
  anotadoEn: uuid('anotado_en').references(() => lists.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // contar los que se anotaron hoy en una lista, antes de anotar a otro
  index('guest_identities_anotado_en_idx').on(t.anotadoEn, t.createdAt).where(sql`${t.anotadoEn} is not null`),
])

// Listas donde un invitado dijo que no son suyas (se anotó ahí, reservó o tocó "Ver lo reservado"): solo en esas ve
// la capa oculta. Su nombre vale para todo el navegador, y en otra lista puede ser el dueño sin su sesión.
export const listasDeInvitado = pgTable('listas_de_invitado', {
  guestId: uuid('guest_id').notNull().references(() => guestIdentities.id),
  listId: uuid('list_id').notNull().references(() => lists.id),
  // La última vez que lo dijo, siempre con el link para regalar de ahora (ver abrirListaAInvitado).
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.guestId, t.listId] })])

export const claims = pgTable('claims', {
  id: uuid('id').defaultRandom().primaryKey(),
  itemId: uuid('item_id').notNull().references(() => items.id),
  claimerUserId: uuid('claimer_user_id').references(() => users.id),
  claimerGuestId: uuid('claimer_guest_id').references(() => guestIdentities.id),
  estado: text('estado', { enum: ['reservado', 'comprado', 'liberado', 'expirado'] }).notNull().default('reservado'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  notaQueCompre: text('nota_que_compre'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  // Cuándo quien lo compró eligió contarle al dueño que fue suyo (ver revelarRegalo): solo después del evento, solo si lo
  // elige y regalo por regalo. Es lo único de una reserva que le llega al dueño, y solo con esto puesto. En un regalo
  // grupal no se usa: cada uno se revela por su cuenta (ver group_gift_members).
  reveladoAt: timestamp('revelado_at', { withTimezone: true }),
  // Cuándo el dueño le mandó las gracias por ese regalo revelado: una vez por regalo (ver agradecer).
  agradecidoAt: timestamp('agradecido_at', { withTimezone: true }),
  // Solo en el aporte a un deseo de aporte en plata (un claim que nace comprado: "Ya aporté"): cuánto dijo que aportó, en
  // pesos; vacío si no lo dijo. Lo ve quien lo anotó y nadie más: al dueño no le llega ni esto ni que existe.
  aporteMonto: integer('aporte_monto'),
  // La hizo el amigo invisible del dueño (con el juego sorteado y antes de la fecha, ver esSuAmigoInvisible): a los demás
  // que regalan no les llega quién fue, solo "su amigo invisible". Si no, los que juegan veían "Reservado por Rorro" en la
  // lista de Facu y sabían quién le regalaba. Se decide al reservar y no cambia más: una reserva de antes del sorteo sigue
  // con nombre (taparla justo después del sorteo lo delataría) y una que nació así no lo muestra nunca, aunque después
  // se sortee de nuevo, se baje o pase la fecha.
  anonima: boolean('anonima').notNull().default(false),
}, (t) => [
  // lo reservado de un deseo (cada vista, y el conteo de reserveItem con el deseo bloqueado)
  index('claims_item_id_estado_idx').on(t.itemId, t.estado),
  // lo de cada persona: los carteles de "¿Lo conseguiste?" en cada pantalla y la unión del invitado a su cuenta
  index('claims_claimer_user_id_idx').on(t.claimerUserId),
  index('claims_claimer_guest_id_idx').on(t.claimerGuestId),
  // expireStaleClaims sin deseo corre en cada pantalla: solo mira las reservadas que tienen vencimiento
  index('claims_vencen_idx').on(t.expiresAt).where(sql`${t.estado} = 'reservado'`),
])

export const comments = pgTable('comments', {
  id: uuid('id').defaultRandom().primaryKey(),
  itemId: uuid('item_id').notNull().references(() => items.id),
  authorUserId: uuid('author_user_id').references(() => users.id),
  authorGuestId: uuid('author_guest_id').references(() => guestIdentities.id),
  texto: text('texto').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('comments_item_id_created_at_idx').on(t.itemId, t.createdAt)])

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id),
  guestId: uuid('guest_id').references(() => guestIdentities.id),
  // regalo_encargo: ahora organiza un regalo grupal. regalo_cancelado: el regalo grupal en el que estaba se canceló.
  // regalo_sacado: el encargado lo sacó del regalo grupal. compra_corregida: el encargado corrigió la compra y le cambió la parte.
  // regalo_redividido: ya comprado, se sumó o se bajó alguien y le cambió la parte; regalo_a_mano: lo mismo en uno que el
  // encargado dividió a mano (al que llega no le pone parte: la corrige él).
  // item_baja_comprado: ya lo había comprado y el dueño dijo "Ya no lo quiero". regalo_baja: estaba en un regalo grupal
  // abierto de un deseo que el dueño ya no quiere (el regalo se canceló); regalo_lo_tiene: el dueño dijo "Ya lo tengo" y el
  // regalo sigue abierto para dividirlo o cancelarlo desde Cuentas. Cuando el dueño lo vuelve a poner: item_vuelve, se le
  // había liberado la reserva; compra_vuelve / regalo_vuelve, lo había comprado (suelto o en un regalo grupal).
  tipo: text('tipo', {
    enum: [
      'item_baja', 'item_editado', 'regalo_encargo', 'regalo_cancelado', 'item_baja_comprado', 'regalo_baja', 'regalo_lo_tiene',
      'item_vuelve', 'compra_vuelve', 'regalo_vuelve', 'regalo_sacado', 'compra_corregida', 'regalo_redividido', 'regalo_a_mano',
    ],
  }).notNull(),
  itemId: uuid('item_id').notNull().references(() => items.id),
  leida: boolean('leida').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // los avisos de cada uno (Banners: en Inicio, y sin cuenta en la lista) y los de un deseo (al editarlo o volver a ponerlo)
  index('notifications_user_id_idx').on(t.userId),
  index('notifications_guest_id_idx').on(t.guestId),
  index('notifications_item_id_idx').on(t.itemId),
])

// Regalo grupal: un encargado (organizer) lo compra y paga; los demás se suman y le deben su parte.
// Reserva el deseo con un claim propio (sin vencimiento) para que nadie lo duplique.
export const groupGifts = pgTable('group_gifts', {
  id: uuid('id').defaultRandom().primaryKey(),
  itemId: uuid('item_id').notNull().references(() => items.id),
  claimId: uuid('claim_id').notNull().references(() => claims.id).unique(),
  organizerUserId: uuid('organizer_user_id').notNull().references(() => users.id),
  estado: text('estado', { enum: ['abierto', 'comprado', 'cancelado'] }).notNull().default('abierto'),
  montoTotal: integer('monto_total'), // en su moneda; se fija al comprar
  // en qué se cuenta: el total, las partes de los miembros y lo de Cuentas (enteros: pesos o dólares)
  moneda: text('moneda', { enum: ['ARS', 'USD'] }).notNull().default('ARS'),
  compradoAt: timestamp('comprado_at', { withTimezone: true }),
  // el encargado dijo "Sigue en pie" al recordatorio de cerrarlo: el próximo cuenta desde acá (ver regalosParaCerrar)
  recordatorioAt: timestamp('recordatorio_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // los regalos de un deseo (su detalle) y los que organiza cada uno (Cuentas)
  index('group_gifts_item_id_idx').on(t.itemId),
  index('group_gifts_organizer_user_id_idx').on(t.organizerUserId),
])

export const groupGiftMembers = pgTable('group_gift_members', {
  giftId: uuid('gift_id').notNull().references(() => groupGifts.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  monto: integer('monto'), // su parte en pesos; el encargado también tiene la suya
  // Lo que ya le dio al encargado (el encargado, su parte: la puso él). saldo = monto - pagado_monto: positivo, le debe;
  // negativo, el encargado le devuelve (pagó y después se volvió a dividir entre más, ver redividir).
  pagadoMonto: integer('pagado_monto').notNull().default(0),
  // lo que había puesto antes de quedar saldado: "Deshacer" vuelve a eso
  pagadoAntes: integer('pagado_antes'),
  // saldado: ni le debe ni le deben (monto = pagado_monto)
  pagado: boolean('pagado').notNull().default(false),
  pagadoAt: timestamp('pagado_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Como en claims, pero de cada uno: en un regalo grupal el dueño ve solo el nombre de quien eligió contárselo.
  reveladoAt: timestamp('revelado_at', { withTimezone: true }),
  agradecidoAt: timestamp('agradecido_at', { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.giftId, t.userId] }), index('group_gift_members_user_id_idx').on(t.userId)])

// A quién sacó el encargado de un regalo grupal: no se vuelve a sumar con un toque (ver sacarDeRegalo), salvo que el
// encargado lo deje volver. Aparte de los miembros: el que sacan no está en el regalo, para ninguna cuenta ni vista.
export const groupGiftSacados = pgTable('group_gift_sacados', {
  giftId: uuid('gift_id').notNull().references(() => groupGifts.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.giftId, t.userId] })])

// Invitaciones a dividir un regalo grupal: el que lo arma ("Lo dividimos") elige amigos y a cada uno le llega la propuesta
// (un aviso y la tarjeta en Inicio), que acepta (se suma al regalo, ver sumarseARegalo) o no. Una por regalo y persona.
export const invitacionesRegalo = pgTable('invitaciones_regalo', {
  id: uuid('id').defaultRandom().primaryKey(),
  giftId: uuid('gift_id').notNull().references(() => groupGifts.id),
  deUserId: uuid('de_user_id').notNull().references(() => users.id),
  paraUserId: uuid('para_user_id').notNull().references(() => users.id),
  estado: text('estado', { enum: ['pendiente', 'aceptada', 'rechazada'] }).notNull().default('pendiente'),
  respondidaAt: timestamp('respondida_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('invitaciones_regalo_par_idx').on(t.giftId, t.paraUserId),
  // las que le esperan a cada uno (Inicio)
  index('invitaciones_regalo_para_user_id_idx').on(t.paraUserId),
])

// Configuración que genera la app sola (las claves VAPID de los avisos push): nadie las carga a mano.
export const config = pgTable('config', {
  clave: text('clave').primaryKey(),
  valor: text('valor').notNull(),
})

// Dispositivos donde un usuario activó los avisos (Web Push). Uno por navegador/teléfono, como mucho 10 por usuario.
// created_at: cuándo se activó o se confirmó por última vez (al abrir Perfil); con el tope se van las más viejas.
export const pushSubs = pgTable('push_subs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('push_subs_user_id_idx').on(t.userId)])

// Amigos: una solicitud de uno a otro y, si la acepta, se ven mutuamente (cada uno sigue la lista personal del otro, ver
// amigos.ts). Una fila por par: la misma pasa de pendiente a aceptada o rechazada. Por mail, si nadie entró todavía con
// ese mail, para_user_id queda vacío hasta que entre (ver reclamarSolicitudesPorMail).
export const amistades = pgTable('amistades', {
  id: uuid('id').defaultRandom().primaryKey(),
  deUserId: uuid('de_user_id').notNull().references(() => users.id),
  paraUserId: uuid('para_user_id').references(() => users.id),
  // el mail que escribió el que la mandó, en minúsculas: lo que ve en sus enviadas (no el nombre de la cuenta de ese mail)
  paraEmail: text('para_email'),
  estado: text('estado', { enum: ['pendiente', 'aceptada', 'rechazada'] }).notNull().default('pendiente'),
  // el que la mandó la sacó de sus enviadas cuando ya estaba rechazada: queda, así no le vuelve a llegar al otro
  ocultaAt: timestamp('oculta_at', { withTimezone: true }),
  respondidaAt: timestamp('respondida_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // una por par, sin importar quién la mandó
  uniqueIndex('amistades_par_idx').on(sql`least(${t.deUserId}, ${t.paraUserId})`, sql`greatest(${t.deUserId}, ${t.paraUserId})`)
    .where(sql`${t.paraUserId} is not null`),
  // y una por mail que todavía no es de nadie
  uniqueIndex('amistades_mail_idx').on(t.deUserId, t.paraEmail).where(sql`${t.paraUserId} is null`),
  index('amistades_para_user_id_idx').on(t.paraUserId),
  index('amistades_de_user_id_created_at_idx').on(t.deUserId, t.createdAt),
  index('amistades_para_email_idx').on(t.paraEmail).where(sql`${t.paraUserId} is null`),
])

// Los mails enteros que alguien buscó en Agregar amigo, en las últimas 24 horas, para el tope (ver anotarBusquedaPorMail):
// buscar un mail dice si tiene cuenta, y sin tope se podía probar una lista entera de mails. No se guarda el mail: su
// huella (un HMAC con el secreto de las sesiones), que alcanza para no contar dos veces el mismo.
export const busquedasPorMail = pgTable('busquedas_por_mail', {
  userId: uuid('user_id').notNull().references(() => users.id),
  huella: text('huella').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.huella] })])

// Codazos: alguien que regala le pide a un dueño que cargue su lista. Uno por persona y lista cada 24 h.
export const codazos = pgTable('codazos', {
  id: uuid('id').defaultRandom().primaryKey(),
  listId: uuid('list_id').notNull().references(() => lists.id),
  paraUserId: uuid('para_user_id').notNull().references(() => users.id),
  deUserId: uuid('de_user_id').references(() => users.id),
  deGuestId: uuid('de_guest_id').references(() => guestIdentities.id),
  deNombre: text('de_nombre').notNull(),
  visto: boolean('visto').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('codazos_para_user_id_idx').on(t.paraUserId),
  // los topes del codazo: los de una lista en las últimas 24 horas
  index('codazos_list_id_created_at_idx').on(t.listId, t.createdAt),
])

/**
 * La bandeja de Avisos: cada aviso que le mandamos a alguien (codazos, solicitudes de amistad, propuestas de dividir, el
 * amigo invisible, las cuentas de los regalos grupales), tal como le llegó al celular, haya activado los avisos o no. De
 * quién es (para su foto), salvo que sea anónimo (las preguntas del amigo invisible) o de un invitado.
 */
export const avisos = pgTable('avisos', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  deUserId: uuid('de_user_id').references(() => users.id, { onDelete: 'set null' }),
  // qué es: de esto sale si va en "Para vos", en Inicio (ver PARA_VOS). Los de antes de la migración 0034 no lo tienen.
  // regalo_comprado: el que organiza un regalo grupal lo compró y te toca tu parte. pago: te pagaron tu parte de uno.
  // lista_en_comun: te sumaron a una lista en común (ver invitarAGrupo).
  tipo: text('tipo', {
    enum: [
      'codazo', 'amistad_pedida', 'amistad_aceptada', 'propuesta_regalo', 'respuesta_propuesta', 'regalo_comprado', 'pago',
      'invisible_invitacion', 'invisible_sorteo', 'invisible_pregunta', 'invisible_respuesta', 'lista_en_comun',
    ],
  }),
  titulo: text('titulo').notNull(),
  cuerpo: text('cuerpo').notNull(),
  url: text('url').notNull(),
  // lo limpió de "Para vos", en Inicio: ya no es nuevo, aunque no haya abierto la campanita (ver limpiarParaVos)
  vistoAt: timestamp('visto_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('avisos_user_id_created_at_idx').on(t.userId, t.createdAt)])

// Los recordatorios programados que ya salieron (ver recordatorios.ts): uno por persona, tipo y motivo. clave es el
// motivo (la reserva y la fecha del evento, el cumple de ese año…): si el cron del día corre dos veces, o al otro día el
// motivo sigue siendo el mismo, no se repite.
export const recordatoriosEnviados = pgTable('recordatorios_enviados', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tipo: text('tipo').notNull(),
  clave: text('clave').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.tipo, t.clave] })])

// Amigo invisible: alguien arma el juego (con un nombre, una temática, presupuesto y la fecha en que se dan los regalos;
// puede ser de una fecha especial, ver fechas-especiales.ts), invita amigos suyos y, cuando están, lo sortea. Cada uno ve
// solo a quién le regala (ver amigo-invisible.ts).
export const amigosInvisibles = pgTable('amigos_invisibles', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizadorId: uuid('organizador_id').notNull().references(() => users.id),
  nombre: text('nombre').notNull(),
  // la temática o lo que quieran decir ("algo hecho a mano", "todo de la Selección")
  descripcion: text('descripcion'),
  // la regla con la que juegan, si eligieron una ("de-tu-casa", "robo"…, ver lib/reglas-invisible.ts); vacío: sin regla
  regla: text('regla'),
  presupuesto: integer('presupuesto'), // en pesos; vacío: sin tope
  // cuándo se dan los regalos
  fecha: date('fecha').notNull(),
  // de qué fecha especial es (navidad, amigo, padre, madre, ninos); vacío: de ninguna
  fechaEspecial: text('fecha_especial'),
  // la foto de portada que le puso el que organiza: una subida (/foto/deseo/:id, ver fotos-deseo.ts); vacío: sin foto
  fotoUrl: text('foto_url'),
  // el último sorteo (se puede volver a sortear si después alguien se bajó o se sumó)
  sorteadoAt: timestamp('sorteado_at', { withTimezone: true }),
  // el link para sumarse (/invisible/unirme/…): lo manda el que organiza por WhatsApp y entra cualquiera con cuenta, sin
  // ser su amigo. Lo puede cambiar (el anterior deja de servir). Vacío en los juegos de antes, hasta que lo pide.
  inviteToken: text('invite_token').unique(),
  // el que organiza cerró las altas: el link no suma a nadie más (hasta que las abra de nuevo)
  altasCerradasAt: timestamp('altas_cerradas_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('amigos_invisibles_organizador_id_idx').on(t.organizadorId),
  // para la limpieza de fotos subidas (ver guardarFotoDeseo): la portada de un juego sigue en uso
  index('amigos_invisibles_foto_deseo_idx').on(idDeFotoDeseo(t.fotoUrl)).where(sql`${t.fotoUrl} is not null`),
])

// Los que juegan (o los invitados que todavía no contestaron). regalaA: a quién le regala, desde el sorteo; solo lo ve él.
// sacado: lo sacó el que organiza; no ve el juego ni vuelve a entrar con el link.
export const amigoInvisibleGente = pgTable('amigo_invisible_gente', {
  amigoInvisibleId: uuid('amigo_invisible_id').notNull().references(() => amigosInvisibles.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id),
  estado: text('estado', { enum: ['invitado', 'juega', 'no_juega', 'sacado'] }).notNull().default('invitado'),
  regalaA: uuid('regala_a').references(() => users.id),
  // se sumó con el sorteo ya hecho: juega, pero no le toca nadie (ni él a nadie) hasta que se sortee de nuevo
  esperaSorteo: boolean('espera_sorteo').notNull().default(false),
  // se bajó (o lo sacaron) con el sorteo ya hecho: para decírselo al que organiza. Se limpia al sortear de nuevo
  salioAt: timestamp('salio_at', { withTimezone: true }),
  // cuándo vio a quién le regala (para que el que organiza sepa si falta alguien)
  vioAt: timestamp('vio_at', { withTimezone: true }),
  // cuándo pidió saber quién le regaló (solo después de la fecha, y solo si lo pide)
  reveladoAt: timestamp('revelado_at', { withTimezone: true }),
  // "Ya tengo el regalo": lo marca él, para no perderse entre varios (no lo ve nadie más)
  yaLoTengoAt: timestamp('ya_lo_tengo_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.amigoInvisibleId, t.userId] }),
  index('amigo_invisible_gente_user_id_idx').on(t.userId),
])

// "Que no se toquen": dos que no pueden regalarse entre sí (parejas, hermanos), o solo para un lado (a Juan no le toca
// Ana, pero a Ana Juan sí). El par va ordenado (a < b): una fila por par.
export const amigoInvisibleExcluidos = pgTable('amigo_invisible_excluidos', {
  amigoInvisibleId: uuid('amigo_invisible_id').notNull().references(() => amigosInvisibles.id, { onDelete: 'cascade' }),
  a: uuid('a').notNull().references(() => users.id),
  b: uuid('b').notNull().references(() => users.id),
  // vacío: ninguno de los dos le regala al otro; uno de los dos (a o b): solo ese no le regala al otro (el otro a él sí)
  soloDe: uuid('solo_de'),
}, (t) => [
  primaryKey({ columns: [t.amigoInvisibleId, t.a, t.b] }),
  check('amigo_invisible_excluidos_solo_de_check', sql`${t.soloDe} is null or ${t.soloDe} = ${t.a} or ${t.soloDe} = ${t.b}`),
])

// Preguntas anónimas: el que regala (de) le pregunta algo al que le toca (para), que contesta sin saber quién es.
export const amigoInvisiblePreguntas = pgTable('amigo_invisible_preguntas', {
  id: uuid('id').defaultRandom().primaryKey(),
  amigoInvisibleId: uuid('amigo_invisible_id').notNull().references(() => amigosInvisibles.id, { onDelete: 'cascade' }),
  deUserId: uuid('de_user_id').notNull().references(() => users.id),
  paraUserId: uuid('para_user_id').notNull().references(() => users.id),
  texto: text('texto').notNull(),
  respuesta: text('respuesta'),
  respondidaAt: timestamp('respondida_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('amigo_invisible_preguntas_juego_idx').on(t.amigoInvisibleId, t.createdAt)])
