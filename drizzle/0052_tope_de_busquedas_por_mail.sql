CREATE TABLE "busquedas_por_mail" (
	"user_id" uuid NOT NULL,
	"huella" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "busquedas_por_mail_user_id_huella_pk" PRIMARY KEY("user_id","huella")
);
--> statement-breakpoint
ALTER TABLE "busquedas_por_mail" ADD CONSTRAINT "busquedas_por_mail_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;