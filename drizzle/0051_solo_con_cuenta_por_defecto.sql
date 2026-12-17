ALTER TABLE "lists" ALTER COLUMN "nombres_solo_con_cuenta" SET DEFAULT true;--> statement-breakpoint
-- Las listas de antes de "Solo con cuenta se ve quién reservó" (0042, en producción el 11/11/2026) nacieron con el ajuste
-- apagado sin que nadie lo eligiera: cualquiera que abría el link sin cuenta y ponía un nombre veía quién reservó cada
-- cosa (la dueña también, desde una ventana privada). Se prenden. Las de después nacieron prendidas: si están apagadas,
-- alguien lo apagó a mano, y quedan así.
UPDATE "lists" SET "nombres_solo_con_cuenta" = true
WHERE "nombres_solo_con_cuenta" = false AND "created_at" < '2026-11-12 00:00:00+00';
