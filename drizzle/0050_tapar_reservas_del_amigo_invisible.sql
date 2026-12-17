-- Las reservas (y aportes) que el amigo invisible hizo en la lista del que le tocó antes de que existiera claims.anonima:
-- desde ahora tampoco muestran su nombre. Los que ya lo vieron, ya lo vieron; esto evita que se entere alguien más.
-- Las mismas condiciones que esSuAmigoInvisible (src/lib/reserva-anonima.ts), con el sorteo de ahora: juega, ya vio a quién
-- le toca, la fecha no pasó, y la reserva es de después de que lo vio. Las de un regalo grupal no: ahí se ve quién está.
UPDATE "claims" AS c SET "anonima" = true
FROM "items" AS i, "lists" AS l, "amigo_invisible_gente" AS g, "amigos_invisibles" AS j
WHERE i."id" = c."item_id"
  AND l."id" = i."list_id"
  AND g."user_id" = c."claimer_user_id"
  AND j."id" = g."amigo_invisible_id"
  AND g."estado" = 'juega'
  AND g."regala_a" IS NOT NULL
  AND g."vio_at" IS NOT NULL
  AND j."sorteado_at" IS NOT NULL
  AND j."fecha" >= (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
  AND c."created_at" >= greatest(j."sorteado_at", g."vio_at")
  AND c."estado" IN ('reservado', 'comprado')
  AND NOT c."anonima"
  AND NOT EXISTS (SELECT 1 FROM "group_gifts" AS gg WHERE gg."claim_id" = c."id")
  AND (
    l."owner_id" = g."regala_a"
    OR l."para_user_id" = g."regala_a"
    OR EXISTS (
      SELECT 1 FROM "list_members" AS m
      WHERE m."list_id" = l."id" AND m."user_id" = g."regala_a" AND m."salio_at" IS NULL
    )
  );
