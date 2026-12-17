-- Flujos visuales: solo tablas nuevas. Para deshacer (borra los flujos, no los productos):
--   DROP TABLE flujo_aprobaciones, flujo_pasos, flujo_corridas, flujo_versiones, flujos, flujo_marcas;
--   DELETE FROM drizzle.__drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM drizzle.__drizzle_migrations);
CREATE TABLE "flujo_aprobaciones" (
	"user_id" uuid NOT NULL,
	"id" bigserial NOT NULL,
	"flujo_id" text NOT NULL,
	"nodo_id" text NOT NULL,
	"huella" text NOT NULL,
	"decision" text NOT NULL,
	"nota" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flujo_aprobaciones_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "flujo_aprobaciones_values" CHECK ("flujo_aprobaciones"."decision" IN ('aprobada', 'rechazada'))
);
--> statement-breakpoint
CREATE TABLE "flujo_corridas" (
	"user_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"flujo_id" text NOT NULL,
	"version" integer NOT NULL,
	"alcance" text NOT NULL,
	"nodo_id" text,
	"estado" text DEFAULT 'en_curso' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"terminada_el" timestamp with time zone,
	CONSTRAINT "flujo_corridas_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "flujo_corridas_values" CHECK ("flujo_corridas"."alcance" IN ('todo', 'desde', 'nodo', 'aprobacion') AND "flujo_corridas"."estado" IN ('en_curso', 'terminada', 'detenida'))
);
--> statement-breakpoint
CREATE TABLE "flujo_marcas" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"version" integer NOT NULL,
	"datos" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flujo_marcas_user_id_id_version_pk" PRIMARY KEY("user_id","id","version"),
	CONSTRAINT "flujo_marcas_values" CHECK (char_length("flujo_marcas"."id") BETWEEN 1 AND 64 AND "flujo_marcas"."version" > 0 AND jsonb_typeof("flujo_marcas"."datos") = 'object')
);
--> statement-breakpoint
CREATE TABLE "flujo_pasos" (
	"user_id" uuid NOT NULL,
	"id" bigserial NOT NULL,
	"flujo_id" text NOT NULL,
	"corrida_id" uuid NOT NULL,
	"nodo_id" text NOT NULL,
	"tipo" text NOT NULL,
	"estado" text NOT NULL,
	"huella" text NOT NULL,
	"entradas" jsonb NOT NULL,
	"config" jsonb NOT NULL,
	"salida" jsonb NOT NULL,
	"modelo" text,
	"costo_micro_usd" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flujo_pasos_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "flujo_pasos_values" CHECK ("flujo_pasos"."estado" IN ('listo', 'revision', 'faltan_datos', 'bloqueado', 'error', 'omitido') AND "flujo_pasos"."costo_micro_usd" >= 0)
);
--> statement-breakpoint
CREATE TABLE "flujo_versiones" (
	"user_id" uuid NOT NULL,
	"flujo_id" text NOT NULL,
	"version" integer NOT NULL,
	"documento" jsonb NOT NULL,
	"nota" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flujo_versiones_user_id_flujo_id_version_pk" PRIMARY KEY("user_id","flujo_id","version")
);
--> statement-breakpoint
CREATE TABLE "flujos" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"nombre" text NOT NULL,
	"documento" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flujos_user_id_id_pk" PRIMARY KEY("user_id","id"),
	CONSTRAINT "flujos_values" CHECK (char_length("flujos"."id") BETWEEN 1 AND 64 AND char_length("flujos"."nombre") BETWEEN 1 AND 120 AND jsonb_typeof("flujos"."documento") = 'object')
);
--> statement-breakpoint
ALTER TABLE "flujo_aprobaciones" ADD CONSTRAINT "flujo_aprobaciones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo_aprobaciones" ADD CONSTRAINT "flujo_aprobaciones_flujo_fk" FOREIGN KEY ("user_id","flujo_id") REFERENCES "public"."flujos"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo_corridas" ADD CONSTRAINT "flujo_corridas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo_corridas" ADD CONSTRAINT "flujo_corridas_flujo_fk" FOREIGN KEY ("user_id","flujo_id") REFERENCES "public"."flujos"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo_marcas" ADD CONSTRAINT "flujo_marcas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo_pasos" ADD CONSTRAINT "flujo_pasos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo_pasos" ADD CONSTRAINT "flujo_pasos_corrida_fk" FOREIGN KEY ("user_id","corrida_id") REFERENCES "public"."flujo_corridas"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo_versiones" ADD CONSTRAINT "flujo_versiones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo_versiones" ADD CONSTRAINT "flujo_versiones_flujo_fk" FOREIGN KEY ("user_id","flujo_id") REFERENCES "public"."flujos"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujos" ADD CONSTRAINT "flujos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "flujo_aprobaciones_nodo_idx" ON "flujo_aprobaciones" USING btree ("user_id","flujo_id","nodo_id","id");--> statement-breakpoint
CREATE INDEX "flujo_corridas_flujo_idx" ON "flujo_corridas" USING btree ("user_id","flujo_id","created_at");--> statement-breakpoint
CREATE INDEX "flujo_pasos_nodo_idx" ON "flujo_pasos" USING btree ("user_id","flujo_id","nodo_id","id");
--> statement-breakpoint
ALTER TABLE "flujo_marcas" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "flujo_marcas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "flujo_marcas_owner" ON "flujo_marcas" USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
--> statement-breakpoint
ALTER TABLE "flujos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "flujos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "flujos_owner" ON "flujos" USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
--> statement-breakpoint
ALTER TABLE "flujo_versiones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "flujo_versiones" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "flujo_versiones_owner" ON "flujo_versiones" USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
--> statement-breakpoint
ALTER TABLE "flujo_corridas" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "flujo_corridas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "flujo_corridas_owner" ON "flujo_corridas" USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
--> statement-breakpoint
ALTER TABLE "flujo_pasos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "flujo_pasos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "flujo_pasos_owner" ON "flujo_pasos" USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
--> statement-breakpoint
ALTER TABLE "flujo_aprobaciones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "flujo_aprobaciones" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "flujo_aprobaciones_owner" ON "flujo_aprobaciones" USING ("user_id" = app_current_user_id()) WITH CHECK ("user_id" = app_current_user_id());
--> statement-breakpoint
DO $$
DECLARE r text; t text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      FOREACH t IN ARRAY ARRAY['flujo_marcas', 'flujos', 'flujo_versiones', 'flujo_corridas', 'flujo_pasos', 'flujo_aprobaciones'] LOOP
        EXECUTE format('REVOKE ALL ON %I FROM %I', t, r);
      END LOOP;
    END IF;
  END LOOP;
END $$;
