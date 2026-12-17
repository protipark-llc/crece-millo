"use server";

import { z } from "zod";
import { withUser, type Tx } from "@/lib/db/client";
import { documentoSchema, fichaProveedorSchema, marcaSchema } from "@/lib/flujos/tipos";
import { todayIn } from "@/lib/finance/dates";
import { getCurrentUser } from "@/server/session";
import { cuentaConFlujos } from "@/lib/flujos/acceso";
import { getSettings } from "@/server/services/settings";
import { UserFacingError } from "@/server/services/errors";
import * as F from "@/server/services/flujos";

/** Acciones de los flujos visuales: sesión → interruptor → tamaño → zod → withUser (RLS). */
export type Respuesta<T> = { ok: true; data: T } | { ok: false; error: string };

const MAX_JSON = 300_000;
const id = z.string().min(1).max(64);
const uuid = z.uuid();

async function run<S extends z.ZodTypeAny, T>(schema: S, input: unknown, fn: (c: { tx: Tx; userId: string; d: z.output<S>; today: string }) => Promise<T>): Promise<Respuesta<T>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Tu sesión expiró. Vuelve a ingresar." };
  if (!cuentaConFlujos(user.email)) return { ok: false, error: "Los flujos no están activos en tu cuenta." };
  if (JSON.stringify(input ?? null).length > MAX_JSON) return { ok: false, error: "El flujo es demasiado grande para guardarlo." };
  const p = schema.safeParse(input);
  if (!p.success) {
    // Los mensajes propios están en español; los genéricos de zod, no.
    const propio = p.error.issues.find((i) => /^(Escribe|Usa|El enlace)/.test(i.message));
    return { ok: false, error: propio?.message ?? "Hay un dato no válido. Revísalo e inténtalo de nuevo." };
  }
  try {
    const data = await withUser(user.id, async (tx) => {
      const { timezone } = await getSettings(tx, user.id);
      return fn({ tx, userId: user.id, d: p.data, today: todayIn(timezone) });
    });
    return { ok: true, data };
  } catch (e) {
    if (e instanceof UserFacingError) return { ok: false, error: e.message };
    console.error("[flujos]", e);
    return { ok: false, error: "No pudimos completar la operación. Inténtalo de nuevo." };
  }
}

export async function crearFlujoAction(input: { plantilla: string; nombre: string }) {
  return run(z.object({ plantilla: id, nombre: z.string().max(120) }), input, ({ tx, userId, d }) => F.crearFlujo(tx, userId, d));
}
export async function duplicarFlujoAction(flujoId: string) {
  return run(id, flujoId, ({ tx, userId, d }) => F.duplicarFlujo(tx, userId, d));
}
export async function eliminarFlujoAction(flujoId: string) {
  return run(id, flujoId, ({ tx, userId, d }) => F.eliminarFlujo(tx, userId, d));
}
export async function guardarFlujoAction(input: { id: string; revision: number; nombre: string; doc: z.input<typeof documentoSchema> }) {
  return run(z.object({ id, revision: z.number().int().positive(), nombre: z.string().trim().min(1, "Escribe un nombre para el flujo").max(120), doc: documentoSchema }), input, ({ tx, userId, d }) =>
    F.guardarFlujo(tx, userId, d),
  );
}
export async function guardarVersionAction(input: { flujoId: string; nota: string }) {
  return run(z.object({ flujoId: id, nota: z.string().trim().max(200) }), input, ({ tx, userId, d }) => F.asegurarVersion(tx, userId, d.flujoId, d.nota));
}
export async function versionesAction(flujoId: string) {
  return run(id, flujoId, ({ tx, userId, d }) => F.listarVersiones(tx, userId, d));
}
export async function iniciarCorridaAction(input: { flujoId: string; alcance: "todo" | "desde" | "nodo"; nodoId?: string }) {
  return run(z.object({ flujoId: id, alcance: z.enum(["todo", "desde", "nodo"]), nodoId: id.optional() }), input, ({ tx, userId, d }) => F.iniciarCorrida(tx, userId, d));
}
export async function correrOlaAction(input: { flujoId: string; corridaId: string; nodos: string[] }) {
  return run(z.object({ flujoId: id, corridaId: uuid, nodos: z.array(id).min(1).max(80) }), input, ({ tx, userId, d }) => F.correrOla(tx, userId, d));
}
export async function terminarCorridaAction(input: { corridaId: string; estado: "terminada" | "detenida" }) {
  return run(z.object({ corridaId: uuid, estado: z.enum(["terminada", "detenida"]) }), input, ({ tx, userId, d }) => F.terminarCorrida(tx, userId, d));
}
export async function decidirAction(input: F.Decision) {
  return run(
    z.object({ flujoId: id, nodoId: id, huella: z.string().max(80), decision: z.enum(["aprobada", "rechazada"]), nota: z.string().trim().max(500), guardarPrecio: z.boolean() }),
    input,
    ({ tx, userId, d, today }) => F.decidir(tx, userId, d, today),
  );
}
export async function historialAction(input: { flujoId: string; nodoId: string }) {
  return run(z.object({ flujoId: id, nodoId: id }), input, ({ tx, userId, d }) => F.historialNodo(tx, userId, d));
}
export async function guardarMarcaAction(input: { id: string | null; datos: z.input<typeof marcaSchema> }) {
  return run(z.object({ id: id.nullable(), datos: marcaSchema }), input, ({ tx, userId, d }) => F.guardarMarca(tx, userId, d));
}
export async function guardarProductoAction(input: { id: string | null; cambios: z.input<typeof fichaProveedorSchema> }) {
  return run(z.object({ id: id.nullable(), cambios: fichaProveedorSchema }), input, ({ tx, userId, d, today }) => F.guardarProducto(tx, userId, d, today));
}
