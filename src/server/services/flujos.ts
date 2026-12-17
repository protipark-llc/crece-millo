/**
 * Flujos visuales: guardado, versiones, ejecución y aprobaciones.
 *
 * El navegador solo pide qué correr. Los resultados siempre se calculan aquí, con el documento,
 * la marca y los productos guardados: nunca se acepta un número calculado en el navegador.
 * Todo corre dentro de withUser (RLS); los filtros por user_id se mantienen igual.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Tx } from "@/lib/db/client";
import { copilotoProducts, flujoAprobaciones, flujoCorridas, flujoMarcas, flujoPasos, flujoVersiones, flujos } from "@/lib/db/schema";
import { editField, fijar } from "@/lib/copiloto/autoficha";
import { blankProduct } from "@/lib/copiloto/productos";
import type { Product } from "@/lib/copiloto/state";
import { correrNodo, crearMundo, huellaDe, orden, validarGrafo, type Alcance, type Mundo } from "@/lib/flujos/motor";
import { plantilla } from "@/lib/flujos/plantillas";
import {
  documentoSchema,
  dropiSchema,
  marcaSchema,
  type Aprobacion,
  type CambiosFicha,
  type Datos,
  type DatosMarca,
  type Documento,
  type EstadoGuardado,
  type Marca,
  type ProductoProveedor,
  type Recursos,
  type Resultado,
  type Salida,
} from "@/lib/flujos/tipos";
import { audit } from "./audit";
import { loadState, putProduct } from "./copiloto";
import { UserFacingError } from "./errors";

const MAX_FLUJOS = 100;
const noExiste = () => new UserFacingError("Este flujo ya no existe.");
const json = (v: unknown) => v as Record<string, unknown>;

/* ───────────── Lectura ───────────── */

export interface ResumenFlujo {
  id: string;
  nombre: string;
  bloques: number;
  actualizado: string;
}

export async function listarFlujos(tx: Tx, userId: string): Promise<ResumenFlujo[]> {
  const rows = await tx.select().from(flujos).where(eq(flujos.userId, userId)).orderBy(desc(flujos.updatedAt));
  return rows.map((r) => ({ id: r.id, nombre: r.nombre, bloques: (r.documento as unknown as Documento).nodos.length, actualizado: r.updatedAt.toISOString() }));
}

const texto = (v: unknown) => (typeof v === "string" ? v : "");
const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function comoProveedor(p: Record<string, unknown>): ProductoProveedor {
  const d = dropiSchema.safeParse(p.dropi ?? {});
  return {
    id: texto(p.id),
    nombre: texto(p.nombre),
    proveedor: texto(p.proveedor),
    costo: numero(p.costo),
    stock: numero(p.stock),
    linkDropi: texto(p.linkDropi),
    precioFicha: numero(p.precio),
    dropi: d.success ? d.data : dropiSchema.parse({}),
  };
}

async function leerRecursos(tx: Tx, userId: string): Promise<Recursos> {
  const ms = await tx.selectDistinctOn([flujoMarcas.id]).from(flujoMarcas).where(eq(flujoMarcas.userId, userId)).orderBy(flujoMarcas.id, desc(flujoMarcas.version));
  const ps = await tx.select({ data: copilotoProducts.data }).from(copilotoProducts).where(eq(copilotoProducts.userId, userId)).orderBy(copilotoProducts.position);
  return {
    marcas: ms.map((m): Marca => ({ id: m.id, version: m.version, datos: marcaSchema.parse(m.datos) })),
    productos: ps.map((p) => comoProveedor(p.data)),
  };
}

async function leerFlujo(tx: Tx, userId: string, id: string, bloquear = false) {
  const q = tx
    .select()
    .from(flujos)
    .where(and(eq(flujos.userId, userId), eq(flujos.id, id)));
  const [f] = bloquear ? await q.for("update") : await q;
  if (!f) throw noExiste();
  return { ...f, documento: f.documento as unknown as Documento };
}

async function leerResultados(tx: Tx, userId: string, flujoId: string): Promise<Resultado[]> {
  const rows = await tx
    .selectDistinctOn([flujoPasos.nodoId])
    .from(flujoPasos)
    .where(and(eq(flujoPasos.userId, userId), eq(flujoPasos.flujoId, flujoId)))
    .orderBy(flujoPasos.nodoId, desc(flujoPasos.id));
  return rows.map((r) => ({ nodoId: r.nodoId, tipo: r.tipo, estado: r.estado as EstadoGuardado, huella: r.huella, salida: r.salida as unknown as Salida }));
}

async function leerAprobaciones(tx: Tx, userId: string, flujoId: string): Promise<Aprobacion[]> {
  const rows = await tx
    .selectDistinctOn([flujoAprobaciones.nodoId, flujoAprobaciones.huella])
    .from(flujoAprobaciones)
    .where(and(eq(flujoAprobaciones.userId, userId), eq(flujoAprobaciones.flujoId, flujoId)))
    .orderBy(flujoAprobaciones.nodoId, flujoAprobaciones.huella, desc(flujoAprobaciones.id));
  return rows.map((r) => ({ nodoId: r.nodoId, huella: r.huella, decision: r.decision as Aprobacion["decision"], nota: r.nota, fecha: r.createdAt.toISOString() }));
}

async function leerMundo(tx: Tx, userId: string, flujoId: string): Promise<Mundo> {
  const f = await leerFlujo(tx, userId, flujoId, true);
  return crearMundo(f.documento, await leerRecursos(tx, userId), await leerResultados(tx, userId, flujoId), await leerAprobaciones(tx, userId, flujoId));
}

export interface DatosEditor {
  id: string;
  nombre: string;
  revision: number;
  version: number;
  doc: Documento;
  recursos: Recursos;
  resultados: Resultado[];
  aprobaciones: Aprobacion[];
}

export async function cargarEditor(tx: Tx, userId: string, id: string, today: string): Promise<DatosEditor | null> {
  const [existe] = await tx
    .select({ id: flujos.id })
    .from(flujos)
    .where(and(eq(flujos.userId, userId), eq(flujos.id, id)));
  if (!existe) return null;
  await loadState(tx, userId, today); // crea los productos del Co-Piloto si es la primera visita
  const f = await leerFlujo(tx, userId, id);
  return {
    id,
    nombre: f.nombre,
    revision: f.revision,
    version: (await ultimaVersion(tx, userId, id))?.version ?? 0,
    doc: f.documento,
    recursos: await leerRecursos(tx, userId),
    resultados: await leerResultados(tx, userId, id),
    aprobaciones: await leerAprobaciones(tx, userId, id),
  };
}

/* ───────────── Edición ───────────── */

export async function crearFlujo(tx: Tx, userId: string, d: { plantilla: string; nombre: string }): Promise<string> {
  const p = plantilla(d.plantilla);
  if (!p) throw new UserFacingError("Esa plantilla no existe.");
  const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(flujos).where(eq(flujos.userId, userId));
  if ((n?.n ?? 0) >= MAX_FLUJOS) throw new UserFacingError(`Llegaste a ${MAX_FLUJOS} flujos. Elimina alguno para crear otro.`);
  const id = randomUUID();
  await tx.insert(flujos).values({ userId, id, nombre: d.nombre.trim() || p.nombre, documento: json(p.crear()) });
  await audit(tx, userId, "flujo", id, "crear", { plantilla: d.plantilla });
  return id;
}

export async function duplicarFlujo(tx: Tx, userId: string, id: string): Promise<string> {
  const f = await leerFlujo(tx, userId, id);
  const nuevo = await crearFlujo(tx, userId, { plantilla: "vacio", nombre: `${f.nombre.slice(0, 110)} (copia)` });
  await tx
    .update(flujos)
    .set({ documento: json(f.documento) })
    .where(and(eq(flujos.userId, userId), eq(flujos.id, nuevo)));
  return nuevo;
}

export async function eliminarFlujo(tx: Tx, userId: string, id: string) {
  await tx.delete(flujos).where(and(eq(flujos.userId, userId), eq(flujos.id, id)));
  await audit(tx, userId, "flujo", id, "eliminar");
}

/** Guarda el borrador. Si otra pestaña guardó antes, no pisa su trabajo. */
export async function guardarFlujo(tx: Tx, userId: string, d: { id: string; revision: number; nombre: string; doc: Documento }): Promise<number> {
  const [r] = await tx
    .update(flujos)
    .set({ nombre: d.nombre, documento: json(d.doc), revision: d.revision + 1 })
    .where(and(eq(flujos.userId, userId), eq(flujos.id, d.id), eq(flujos.revision, d.revision)))
    .returning({ revision: flujos.revision });
  if (r) return r.revision;
  await leerFlujo(tx, userId, d.id);
  throw new UserFacingError("Este flujo cambió en otra pestaña o dispositivo. Recarga la página para ver lo último.");
}

/* ───────────── Versiones ───────────── */

async function ultimaVersion(tx: Tx, userId: string, flujoId: string) {
  const [v] = await tx
    .select()
    .from(flujoVersiones)
    .where(and(eq(flujoVersiones.userId, userId), eq(flujoVersiones.flujoId, flujoId)))
    .orderBy(desc(flujoVersiones.version))
    .limit(1);
  return v ?? null;
}

/** Lo que distingue una versión: bloques, configuración y conexiones; no la posición en pantalla. */
const contenido = (d: Documento) => huellaDe([d.nodos.map(({ x: _x, y: _y, ...n }) => n), d.conexiones]);

/** Crea una versión si el flujo cambió desde la última. */
export async function asegurarVersion(tx: Tx, userId: string, flujoId: string, nota = ""): Promise<number> {
  const f = await leerFlujo(tx, userId, flujoId, true);
  const ult = await ultimaVersion(tx, userId, flujoId);
  if (ult && contenido(ult.documento as unknown as Documento) === contenido(f.documento)) {
    if (nota)
      await tx
        .update(flujoVersiones)
        .set({ nota })
        .where(and(eq(flujoVersiones.userId, userId), eq(flujoVersiones.flujoId, flujoId), eq(flujoVersiones.version, ult.version)));
    return ult.version;
  }
  const version = (ult?.version ?? 0) + 1;
  await tx.insert(flujoVersiones).values({ userId, flujoId, version, documento: json(f.documento), nota });
  return version;
}

export interface VersionFlujo {
  version: number;
  nota: string;
  fecha: string;
  doc: Documento;
}
export async function listarVersiones(tx: Tx, userId: string, flujoId: string): Promise<VersionFlujo[]> {
  const rows = await tx
    .select()
    .from(flujoVersiones)
    .where(and(eq(flujoVersiones.userId, userId), eq(flujoVersiones.flujoId, flujoId)))
    .orderBy(desc(flujoVersiones.version))
    .limit(30);
  return rows.map((r) => ({ version: r.version, nota: r.nota, fecha: r.createdAt.toISOString(), doc: documentoSchema.parse(r.documento) }));
}

/* ───────────── Ejecución ───────────── */

export async function iniciarCorrida(tx: Tx, userId: string, d: { flujoId: string; alcance: Alcance | "aprobacion"; nodoId?: string }) {
  const f = await leerFlujo(tx, userId, d.flujoId, true);
  const grave = validarGrafo(f.documento).find((p) => p.grave);
  if (grave) throw new UserFacingError(grave.texto);
  const version = await asegurarVersion(tx, userId, d.flujoId);
  const [c] = await tx
    .insert(flujoCorridas)
    .values({ userId, flujoId: d.flujoId, version, alcance: d.alcance, nodoId: d.nodoId ?? null })
    .returning({ id: flujoCorridas.id });
  return { corridaId: c!.id, version };
}

async function correr(tx: Tx, userId: string, m: Mundo, flujoId: string, corridaId: string, ids: string[]) {
  const pedidos = new Set(ids);
  const resultados: Resultado[] = [];
  const esperan: { id: string; motivo: string }[] = [];
  for (const id of orden(m.doc)) {
    if (!pedidos.has(id)) continue;
    const i = correrNodo(m, id);
    if (!i.corrio) {
      esperan.push({ id, motivo: i.motivo });
      continue;
    }
    const r = i.resultado;
    m.resultados.set(id, r);
    resultados.push(r);
    await tx.insert(flujoPasos).values({
      userId,
      flujoId,
      corridaId,
      nodoId: id,
      tipo: r.tipo,
      estado: r.estado,
      huella: r.huella,
      entradas: json(i.entradas),
      config: m.doc.nodos.find((n) => n.id === id)!.config,
      salida: json(r.salida),
    });
  }
  return { resultados, esperan };
}

/** Corre una ola de bloques dentro de una ejecución abierta. */
export async function correrOla(tx: Tx, userId: string, d: { flujoId: string; corridaId: string; nodos: string[] }) {
  const [c] = await tx
    .select({ estado: flujoCorridas.estado })
    .from(flujoCorridas)
    .where(and(eq(flujoCorridas.userId, userId), eq(flujoCorridas.id, d.corridaId), eq(flujoCorridas.flujoId, d.flujoId)));
  if (c?.estado !== "en_curso") throw new UserFacingError("Esta ejecución ya terminó. Dale Play de nuevo.");
  return correr(tx, userId, await leerMundo(tx, userId, d.flujoId), d.flujoId, d.corridaId, d.nodos);
}

export async function terminarCorrida(tx: Tx, userId: string, d: { corridaId: string; estado: "terminada" | "detenida" }) {
  await tx
    .update(flujoCorridas)
    .set({ estado: d.estado, terminadaEl: new Date() })
    .where(and(eq(flujoCorridas.userId, userId), eq(flujoCorridas.id, d.corridaId), eq(flujoCorridas.estado, "en_curso")));
}

export interface Decision {
  flujoId: string;
  nodoId: string;
  huella: string;
  decision: Aprobacion["decision"];
  nota: string;
  guardarPrecio: boolean;
}

/**
 * Aprueba o rechaza lo que la persona vio (`huella`). Si algo cambió mientras tanto, no vale.
 * Con `guardarPrecio`, el precio aprobado pasa a la ficha del Co-Piloto: es el único camino por
 * el que un flujo cambia un precio.
 */
export async function decidir(tx: Tx, userId: string, d: Decision, today: string) {
  const m = await leerMundo(tx, userId, d.flujoId);
  const nodo = m.doc.nodos.find((n) => n.id === d.nodoId);
  if (nodo?.tipo !== "aprobacion") throw new UserFacingError("Ese bloque no pide aprobación.");
  const previo = correrNodo(m, d.nodoId);
  if (m.huellas.get(d.nodoId) !== d.huella || !previo.corrio) throw new UserFacingError("Algo cambió desde que lo viste. Corre el flujo otra vez y decide con los datos nuevos.");
  const visto = Object.values(previo.entradas).flat()[0] as Datos | undefined;
  if (!visto) throw new UserFacingError("No hay nada que aprobar todavía. Conecta este bloque y corre el flujo.");

  const ap: Aprobacion = { nodoId: d.nodoId, huella: d.huella, decision: d.decision, nota: d.nota, fecha: new Date().toISOString() };
  await tx.insert(flujoAprobaciones).values({ userId, flujoId: d.flujoId, nodoId: d.nodoId, huella: d.huella, decision: d.decision, nota: d.nota });
  m.aprobaciones.push(ap);
  const { corridaId } = await iniciarCorrida(tx, userId, { flujoId: d.flujoId, alcance: "aprobacion", nodoId: d.nodoId });
  const { resultados } = await correr(tx, userId, m, d.flujoId, corridaId, [d.nodoId]);
  await terminarCorrida(tx, userId, { corridaId, estado: "terminada" });

  let producto: ProductoProveedor | null = null;
  if (d.decision === "aprobada" && d.guardarPrecio && visto.clase === "precio" && visto.productoId) {
    const p = await leerProducto(tx, userId, visto.productoId);
    const nuevo = {
      ...p,
      ...fijar(p, ["precio"]),
      precio: visto.precio,
      precioFlujo: { precio: visto.precio, costo: visto.costo, queda: Math.round(visto.queda), sinPauta: visto.sinPauta, fecha: today },
    } as Product;
    await putProduct(tx, userId, nuevo);
    producto = comoProveedor(nuevo);
  }
  await audit(tx, userId, "flujo", d.flujoId, d.decision === "aprobada" ? "aprobar" : "rechazar", { nodoId: d.nodoId, precioGuardado: producto ? producto.precioFicha : null });
  return { aprobacion: ap, resultado: resultados[0]!, producto };
}

export interface PasoHistorial {
  id: number;
  fecha: string;
  version: number;
  alcance: string;
  estado: EstadoGuardado;
  salida: Salida;
  entradas: Record<string, Datos[]>;
  config: Record<string, unknown>;
  modelo: string | null;
  costoMicroUsd: number;
}

export async function historialNodo(tx: Tx, userId: string, d: { flujoId: string; nodoId: string }): Promise<PasoHistorial[]> {
  const rows = await tx
    .select()
    .from(flujoPasos)
    .where(and(eq(flujoPasos.userId, userId), eq(flujoPasos.flujoId, d.flujoId), eq(flujoPasos.nodoId, d.nodoId)))
    .orderBy(desc(flujoPasos.id))
    .limit(20);
  if (!rows.length) return [];
  const cs = await tx
    .select({ id: flujoCorridas.id, version: flujoCorridas.version, alcance: flujoCorridas.alcance })
    .from(flujoCorridas)
    .where(and(eq(flujoCorridas.userId, userId), inArray(flujoCorridas.id, [...new Set(rows.map((r) => r.corridaId))])));
  const por = new Map(cs.map((c) => [c.id, c]));
  return rows.map((r) => ({
    id: r.id,
    fecha: r.createdAt.toISOString(),
    version: por.get(r.corridaId)?.version ?? 0,
    alcance: por.get(r.corridaId)?.alcance ?? "todo",
    estado: r.estado as EstadoGuardado,
    salida: r.salida as unknown as Salida,
    entradas: r.entradas as unknown as Record<string, Datos[]>,
    config: r.config,
    modelo: r.modelo,
    costoMicroUsd: r.costoMicroUsd,
  }));
}

/* ───────────── Marca y producto ───────────── */

/** Cada cambio agrega una versión; las ejecuciones viejas conservan la que usaron. */
export async function guardarMarca(tx: Tx, userId: string, d: { id: string | null; datos: DatosMarca }): Promise<Marca> {
  const id = d.id ?? randomUUID();
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`marca:${userId}:${id}`}))`);
  const [ult] = await tx
    .select()
    .from(flujoMarcas)
    .where(and(eq(flujoMarcas.userId, userId), eq(flujoMarcas.id, id)))
    .orderBy(desc(flujoMarcas.version))
    .limit(1);
  if (d.id && !ult) throw new UserFacingError("Esa marca ya no existe.");
  if (ult && huellaDe(marcaSchema.parse(ult.datos)) === huellaDe(d.datos)) return { id, version: ult.version, datos: d.datos };
  const version = (ult?.version ?? 0) + 1;
  await tx.insert(flujoMarcas).values({ userId, id, version, datos: json(d.datos) });
  return { id, version, datos: d.datos };
}

async function leerProducto(tx: Tx, userId: string, id: string): Promise<Product> {
  const [r] = await tx
    .select({ data: copilotoProducts.data })
    .from(copilotoProducts)
    .where(and(eq(copilotoProducts.userId, userId), eq(copilotoProducts.id, id)))
    .for("update");
  if (!r) throw new UserFacingError("Ese producto ya no existe en el Co-Piloto.");
  return r.data as unknown as Product;
}

/** Crea o cambia un producto del Co-Piloto con las mismas reglas de su ficha. */
export async function guardarProducto(tx: Tx, userId: string, d: { id: string | null; cambios: CambiosFicha }, today: string): Promise<ProductoProveedor> {
  const S = await loadState(tx, userId, today);
  let p = d.id ? await leerProducto(tx, userId, d.id) : blankProduct(today);
  const { dropi, ...campos } = d.cambios;
  for (const [k, v] of Object.entries(campos)) if (v !== undefined) p = editField(S, p, k, v);
  if (dropi) p = { ...p, dropi: { ...dropiSchema.catch(dropiSchema.parse({})).parse(p.dropi ?? {}), ...dropi } } as Product;
  await putProduct(tx, userId, p);
  return comoProveedor(p);
}
