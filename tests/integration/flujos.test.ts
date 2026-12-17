import "./helpers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { closeDb, withUser } from "@/lib/db/client";
import { RLS_TABLES } from "@/lib/db/schema";
import { PARAMETROS_BASE } from "@/lib/flujos/precio";
import { crearMundo, estadoVisual, planear } from "@/lib/flujos/motor";
import { marcaSchema, type Documento } from "@/lib/flujos/tipos";
import * as F from "@/server/services/flujos";
import { loadState } from "@/server/services/copiloto";
import { newUser, TODAY } from "./helpers";

/* Marca y productos FICTICIOS. */
const U = <T>(id: string, fn: Parameters<typeof withUser<T>>[1]) => withUser(id, fn);
const config = (doc: Documento, id: string, c: Record<string, unknown>): Documento => ({ ...doc, nodos: doc.nodos.map((n) => (n.id === id ? { ...n, config: { ...n.config, ...c } } : n)) });

/** Corre como lo hace la pantalla: una ola por llamada. */
async function play(u: string, flujoId: string) {
  const e = (await U(u, (tx) => F.cargarEditor(tx, u, flujoId, TODAY)))!;
  const { olas } = planear(crearMundo(e.doc, e.recursos, e.resultados, e.aprobaciones), "todo");
  const { corridaId, version } = await U(u, (tx) => F.iniciarCorrida(tx, u, { flujoId, alcance: "todo" }));
  const corridos: string[] = [];
  for (const nodos of olas) corridos.push(...(await U(u, (tx) => F.correrOla(tx, u, { flujoId, corridaId, nodos }))).resultados.map((r) => r.nodoId));
  await U(u, (tx) => F.terminarCorrida(tx, u, { corridaId, estado: "terminada" }));
  return { corridos, version, corridaId };
}
async function estados(u: string, flujoId: string) {
  const e = (await U(u, (tx) => F.cargarEditor(tx, u, flujoId, TODAY)))!;
  const m = crearMundo(e.doc, e.recursos, e.resultados, e.aprobaciones);
  return { e, m, de: (id: string) => estadoVisual(m, id) };
}

describe("flujos: guardado y ejecución", () => {
  let u: string, otro: string, flujoId: string, productoId: string;
  beforeAll(async () => {
    u = (await newUser("flujo")).id;
    otro = (await newUser("otro")).id;
    flujoId = await U(u, (tx) => F.crearFlujo(tx, u, { plantilla: "producto-dropi", nombre: "Flujo FICTICIO" }));
    const marca = await U(u, (tx) => F.guardarMarca(tx, u, { id: null, datos: marcaSchema.parse({ nombre: "Marca FICTICIA", parametros: PARAMETROS_BASE }) }));
    productoId = (await U(u, (tx) => F.guardarProducto(tx, u, { id: null, cambios: { nombre: "Producto FICTICIO", costo: 20_000, stock: 12, dropi: { bodega: "Ciudad A" } } }, TODAY))).id;
    const { e } = await estados(u, flujoId);
    await U(u, (tx) => F.guardarFlujo(tx, u, { id: flujoId, revision: e.revision, nombre: e.nombre, doc: config(config(e.doc, "marca", { marcaId: marca.id }), "proveedor", { productoId }) }));
  });
  afterAll(closeDb);

  it("corre la plantilla, da el precio esperado y se detiene en la aprobación", async () => {
    expect((await play(u, flujoId)).corridos.sort()).toEqual(["aprobar", "marca", "precio", "proveedor"]);
    const s = await estados(u, flujoId);
    expect(s.m.resultados.get("precio")!.salida.datos).toMatchObject({ precio: 99_900 });
    expect(Math.round((s.m.resultados.get("precio")!.salida.datos as { queda: number }).queda)).toBe(22_705);
    expect(s.de("aprobar")).toBe("revision");
  });

  it("aprobar guarda el precio en la ficha del Co-Piloto y no desactualiza el flujo", async () => {
    const { m } = await estados(u, flujoId);
    const d = { flujoId, nodoId: "aprobar", decision: "aprobada" as const, nota: "", guardarPrecio: true };
    await expect(U(u, (tx) => F.decidir(tx, u, { ...d, huella: "otra" }, TODAY))).rejects.toThrow(/cambió/);
    await U(u, (tx) => F.decidir(tx, u, { ...d, huella: m.huellas.get("aprobar")! }, TODAY));
    const s = await estados(u, flujoId);
    expect(["marca", "proveedor", "precio", "aprobar"].map(s.de)).toEqual(["listo", "listo", "listo", "listo"]);
    const p = (await U(u, (tx) => loadState(tx, u, TODAY))).products.find((x) => x.id === productoId)!;
    expect(p).toMatchObject({ precio: 99_900, precioFlujo: { precio: 99_900, costo: 20_000 }, manual: ["precio"] });
    expect((await play(u, flujoId)).corridos).toEqual([]);
  });

  it("cambiar el costo desactualiza lo siguiente y vuelve a pedir aprobación", async () => {
    await U(u, (tx) => F.guardarProducto(tx, u, { id: productoId, cambios: { costo: 30_000 } }, TODAY));
    const s = await estados(u, flujoId);
    expect(["marca", "proveedor", "precio", "aprobar"].map(s.de)).toEqual(["listo", "desactualizado", "desactualizado", "desactualizado"]);
    expect(s.e.recursos.productos.find((p) => p.id === productoId)).toMatchObject({ precioFicha: 99_900, dropi: { bodega: "Ciudad A" } });
    await play(u, flujoId);
    expect((await estados(u, flujoId)).de("aprobar")).toBe("revision");
    expect(await U(u, (tx) => F.historialNodo(tx, u, { flujoId, nodoId: "precio" }))).toHaveLength(2);
  });

  it("versiones: solo hay una nueva cuando cambia el contenido", async () => {
    const v1 = (await play(u, flujoId)).version;
    const { e } = await estados(u, flujoId);
    const rev = await U(u, (tx) => F.guardarFlujo(tx, u, { id: flujoId, revision: e.revision, nombre: e.nombre, doc: { ...e.doc, nodos: e.doc.nodos.map((n) => ({ ...n, x: n.x + 9 })) } }));
    expect((await play(u, flujoId)).version).toBe(v1);
    await U(u, (tx) => F.guardarFlujo(tx, u, { id: flujoId, revision: rev, nombre: e.nombre, doc: config(e.doc, "precio", { precioElegido: 119_900 }) }));
    expect((await play(u, flujoId)).version).toBe(v1 + 1);
    expect(await U(u, (tx) => F.listarVersiones(tx, u, flujoId))).toHaveLength(v1 + 1);
    // Una pestaña con la revisión vieja no pisa lo guardado.
    await expect(U(u, (tx) => F.guardarFlujo(tx, u, { id: flujoId, revision: rev, nombre: "x", doc: e.doc }))).rejects.toThrow(/otra pestaña/);
  });

  it("una ejecución terminada no acepta más bloques", async () => {
    const { corridaId } = await play(u, flujoId);
    await expect(U(u, (tx) => F.correrOla(tx, u, { flujoId, corridaId, nodos: ["precio"] }))).rejects.toThrow(/ya terminó/);
  });

  it("otra persona no ve ni corre nada ajeno", async () => {
    expect(await U(otro, (tx) => F.cargarEditor(tx, otro, flujoId, TODAY))).toBeNull();
    await expect(U(otro, (tx) => F.iniciarCorrida(tx, otro, { flujoId, alcance: "todo" }))).rejects.toThrow(/no existe/);
    for (const t of RLS_TABLES.filter((x) => x.startsWith("flujo"))) {
      const r = await U(otro, (tx) => tx.execute(sql.raw(`select count(*)::int as n from "${t}"`)));
      expect(r.rows[0], t).toEqual({ n: 0 });
    }
  });

  it("eliminar el flujo borra su historial, no el producto", async () => {
    const copia = await U(u, (tx) => F.duplicarFlujo(tx, u, flujoId));
    await play(u, copia);
    await U(u, (tx) => F.eliminarFlujo(tx, u, copia));
    const r = await U(u, (tx) => tx.execute(sql`select count(*)::int as n from flujo_pasos where flujo_id = ${copia}`));
    expect(r.rows[0]).toEqual({ n: 0 });
    expect((await U(u, (tx) => loadState(tx, u, TODAY))).products.some((p) => p.id === productoId)).toBe(true);
  });
});
