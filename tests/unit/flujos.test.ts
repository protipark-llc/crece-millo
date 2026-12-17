import { describe, expect, it } from "vitest";
import { PARAMETROS_BASE as P, ahorroKit, evaluarPrecio, precioSugerido, puntoDeEquilibrio, redondear9900, revisarCodigo, revisarPrecio } from "@/lib/flujos/precio";
import { BLOQUES, bloque } from "@/lib/flujos/bloques";
import { correrNodo, crearMundo, estadoVisual, huellas, niveles, planear, porQueNoConecta, siguientePendiente, simular, validarGrafo, type Mundo } from "@/lib/flujos/motor";
import { PLANTILLAS, plantilla } from "@/lib/flujos/plantillas";
import { documentoSchema, dropiSchema, marcaSchema, type Documento, type ProductoProveedor, type Recursos } from "@/lib/flujos/tipos";

/* Todos los productos y marcas de este archivo son FICTICIOS. */

describe("fórmula de precio", () => {
  it.each([
    [0, 9_900],
    [9_900, 9_900],
    [9_901, 19_900],
    [96_256.7, 99_900],
    [99_900, 99_900],
    [99_901, 109_900],
  ])("redondea %d hacia arriba a %d", (x, r) => expect(redondear9900(x)).toBe(r));

  it("caso de aceptación: costo 20.000 → $99.900, x5,0 y quedan $22.705", () => {
    const s = precioSugerido(20_000, P);
    expect(s).toMatchObject({ precio: 99_900, manda: "margen" });
    const ev = evaluarPrecio(s.precio, 20_000, P);
    expect(Math.round(ev.queda)).toBe(22_705);
    expect(ev.veces).toBeCloseTo(5, 1);
    expect(Math.round(ev.cpaMax)).toBe(40_164);
    expect(revisarPrecio(ev, P).cumple).toBe(true);
  });

  it("equivale a max(3C, (C + 52.000) / 0,748) en todo el rango", () => {
    for (let c = 1_000; c <= 300_000; c += 1_000) {
      const s = precioSugerido(c, P);
      expect(s.precio).toBe(redondear9900(Math.max(3 * c, (c + 52_000) / 0.748)));
      expect(revisarPrecio(evaluarPrecio(s.precio, c, P), P).cumple).toBe(true);
    }
  });

  it("en costos altos manda x3 y sin pauta solo aplica x3", () => {
    expect(precioSugerido(100_000, P)).toMatchObject({ manda: "costo", precio: 309_900 });
    expect(precioSugerido(5_000, P, { sinPauta: true }).precio).toBe(19_900);
  });

  it("dos envíos repiten flete fijo y devolución", () => {
    const uno = evaluarPrecio(149_900, 30_000, P, 1);
    const dos = evaluarPrecio(149_900, 30_000, P, 2);
    expect(Math.round(uno.queda - dos.queda)).toBe(24_500);
  });

  it("en el punto de equilibrio no queda ni se pierde", () => {
    const be = puntoDeEquilibrio(20_000, P);
    expect(evaluarPrecio(be, 20_000, P).queda).toBeGreaterThanOrEqual(0);
    expect(evaluarPrecio(be - 1, 20_000, P).queda).toBeLessThan(0);
  });

  it("rechaza códigos que bajan de x3 o dejan menos de 10 %", () => {
    expect(revisarCodigo(99_900, 20_000, 0.1, P).permitido).toBe(true);
    expect(revisarCodigo(309_900, 100_000, 0.1, P)).toMatchObject({ x3: false, permitido: false });
    expect(revisarCodigo(79_900, 5_000, 0.2, P)).toMatchObject({ x3: true, margen: false, permitido: false });
  });

  it("rechaza porcentajes imposibles y no inventa ahorro", () => {
    expect(() => precioSugerido(1_000, { ...P, margenMin: 0.95 })).toThrow(RangeError);
    expect(ahorroKit(null, 100_000)).toBeNull();
    expect(ahorroKit(200_000, 150_000)).toBeCloseTo(0.25);
  });
});

/* ───────────── Motor ───────────── */

const producto = (id: string, costo: number, x: Partial<ProductoProveedor["dropi"]> = {}): ProductoProveedor => ({
  id,
  nombre: `Producto FICTICIO ${id}`,
  proveedor: "Proveedor FICTICIO",
  costo,
  stock: 50,
  linkDropi: "",
  precioFicha: 0,
  dropi: dropiSchema.parse(x),
});
const recursos = (...productos: ProductoProveedor[]): Recursos => ({
  marcas: [{ id: "m1", version: 1, datos: marcaSchema.parse({ nombre: "Marca FICTICIA", parametros: P }) }],
  productos,
});
const config = (doc: Documento, id: string, c: Record<string, unknown>): Documento => ({
  ...doc,
  nodos: doc.nodos.map((n) => (n.id === id ? { ...n, config: { ...n.config, ...c } } : n)),
});
const producto2 = () => config(config(plantilla("producto-dropi")!.crear(), "marca", { marcaId: "m1" }), "proveedor", { productoId: "a" });

/** Corre las olas igual que el servidor: sigue con lo que se pueda. */
function correr(m: Mundo, alcance: "todo" | "desde" = "todo", id?: string) {
  const corridos: string[] = [];
  for (const ola of planear(m, alcance, id).olas)
    for (const n of ola) {
      const i = correrNodo(m, n);
      if (!i.corrio) continue;
      m.resultados.set(n, i.resultado);
      corridos.push(n);
    }
  return corridos;
}

describe("grafo", () => {
  it("ordena por niveles y detecta círculos", () => {
    const doc = producto2();
    expect(niveles(doc)![0]!.sort()).toEqual(["marca", "proveedor"]);
    expect(validarGrafo(doc).filter((p) => p.grave)).toEqual([]);
    const ciclo = { ...doc, conexiones: [...doc.conexiones, { id: "x", de: "shopify", salida: "salida", a: "cumplimiento", entrada: "entrada" }] };
    expect(niveles(ciclo)).toBeNull();
    expect(validarGrafo(ciclo).some((p) => p.grave)).toBe(true);
  });

  it("explica por qué no se puede conectar", () => {
    const doc = producto2();
    const c = (de: string, a: string, entrada: string) => porQueNoConecta(doc, { de, salida: "salida", a, entrada });
    expect(c("marca", "precio", "costos")).toMatch(/no recibe/);
    expect(c("shopify", "cumplimiento", "entrada")).toMatch(/círculo/);
    expect(c("proveedor", "precio", "costos")).toMatch(/Ya están/);
    expect(c("precio", "precio", "costos")).toMatch(/consigo mismo/);
    expect(c("proveedor", "textos", "entrada")).toBeNull();
  });

  it("avisa de bloques sueltos y entradas sin conectar", () => {
    const doc = { ...producto2(), conexiones: [] };
    const t = validarGrafo(doc).map((p) => p.texto).join(" ");
    expect(t).toMatch(/suelto/);
    expect(t).toMatch(/necesita una conexión/);
  });

  it("las plantillas son válidas y el catálogo no repite tipos", () => {
    for (const p of PLANTILLAS) {
      const doc = documentoSchema.parse(p.crear());
      expect(validarGrafo(doc)).toEqual([]);
    }
    expect(new Set(BLOQUES.map((b) => b.tipo)).size).toBe(BLOQUES.length);
  });
});

describe("ejecución", () => {
  it("calcula, se detiene en la aprobación y no corre lo que no está disponible", () => {
    const m = crearMundo(producto2(), recursos(producto("a", 20_000)), [], []);
    expect(correr(m)).toEqual(["marca", "proveedor", "precio", "aprobar"]);
    expect(m.resultados.get("precio")!.salida.resumen.replace(/\s/g, "")).toBe("Preciosugerido$99.900·x5,0·queda$22.705");
    expect(estadoVisual(m, "aprobar")).toBe("revision");
    expect(estadoVisual(m, "textos")).toBe("no_disponible");
    expect(correrNodo(m, "textos")).toMatchObject({ corrio: false });
  });

  it("reutiliza lo vigente y al cambiar el costo desactualiza en cascada", () => {
    const doc = producto2();
    const m = crearMundo(doc, recursos(producto("a", 20_000)), [], []);
    correr(m);
    m.aprobaciones.push({ nodoId: "aprobar", huella: m.huellas.get("aprobar")!, decision: "aprobada", nota: "", fecha: "" });
    expect(correr(m)).toEqual(["aprobar"]);
    expect(estadoVisual(m, "aprobar")).toBe("listo");
    expect(planear(m, "todo")).toMatchObject({ olas: [] });

    const m2 = crearMundo(doc, recursos(producto("a", 30_000)), m.resultados.values(), m.aprobaciones);
    expect(["marca", "proveedor", "precio", "aprobar"].map((id) => estadoVisual(m2, id))).toEqual(["listo", "desactualizado", "desactualizado", "desactualizado"]);
    expect(correr(m2)).toEqual(["proveedor", "precio", "aprobar"]);
    // La aprobación del precio viejo no sirve para el nuevo.
    expect(estadoVisual(m2, "aprobar")).toBe("revision");
  });

  it("guardar el precio aprobado en la ficha o mover bloques no desactualiza", () => {
    const doc = producto2();
    const a = huellas(doc, recursos(producto("a", 20_000)));
    const movido = { ...doc, nodos: doc.nodos.map((n) => ({ ...n, x: n.x + 50, nombre: `${n.nombre}!` })) };
    expect(huellas(movido, recursos({ ...producto("a", 20_000), precioFicha: 99_900 }))).toEqual(a);
  });

  it("falta de datos detiene solo ese camino", () => {
    const m = crearMundo(producto2(), recursos(producto("a", 0)), [], []);
    expect(correr(m)).toEqual(["marca", "proveedor"]);
    expect(estadoVisual(m, "proveedor")).toBe("faltan_datos");
    expect(siguientePendiente(m)).toMatchObject({ nodoId: "proveedor", correr: false });
  });

  it("un precio elegido que rompe las reglas bloquea", () => {
    const m = crearMundo(config(producto2(), "precio", { precioElegido: 49_900 }), recursos(producto("a", 20_000)), [], []);
    expect(correr(m)).toEqual(["marca", "proveedor", "precio"]);
    expect(estadoVisual(m, "precio")).toBe("bloqueado");
  });

  it("simular llega hasta donde se puede sin guardar ni aprobar", () => {
    const m = crearMundo(producto2(), recursos(producto("a", 20_000)), [], []);
    const s = simular(m);
    expect(s.aprobaria).toEqual(["aprobar"]);
    expect(s.resultados.get("aprobar")!.estado).toBe("listo");
    expect(s.esperan.map((e) => e.id)).toContain("shopify");
    expect(m.resultados.size).toBe(0);
    expect(m.aprobaciones).toEqual([]);
  });

  it("condición: solo sigue por el camino que cumple", () => {
    const doc = producto2();
    const cond: Documento = {
      nodos: [
        ...doc.nodos.filter((n) => ["marca", "proveedor", "precio"].includes(n.id)),
        { id: "c", tipo: "condicion", nombre: "Condición", x: 0, y: 0, config: { campo: "quedaPct", operador: "mayor_igual", valor: 20 } },
        { id: "si", tipo: "aprobacion", nombre: "Sí", x: 0, y: 0, config: {} },
        { id: "no", tipo: "aprobacion", nombre: "No", x: 0, y: 0, config: {} },
      ],
      conexiones: [
        ...doc.conexiones.filter((c) => c.a === "precio"),
        { id: "1", de: "precio", salida: "salida", a: "c", entrada: "entrada" },
        { id: "2", de: "c", salida: "si", a: "si", entrada: "entrada" },
        { id: "3", de: "c", salida: "no", a: "no", entrada: "entrada" },
      ],
    };
    const m = crearMundo(cond, recursos(producto("a", 20_000)), [], []);
    correr(m);
    expect(estadoVisual(m, "si")).toBe("revision");
    expect(estadoVisual(m, "no")).toBe("omitido");
  });
});

describe("kits", () => {
  const kit = (c: Record<string, unknown> = {}) =>
    config(config(config(config(plantilla("kit")!.crear(), "marca", { marcaId: "m1" }), "pieza1", { productoId: "a" }), "pieza2", { productoId: "b" }), "oferta", c);
  const datosOferta = (doc: Documento, r: Recursos) => {
    const m = crearMundo(doc, r, [], []);
    correr(m);
    return { oferta: m.resultados.get("oferta")!.salida, precio: m.resultados.get("precio")!.salida };
  };

  it("suma costos, limita existencias por pieza y calcula el ahorro real", () => {
    const r = recursos({ ...producto("a", 10_000, { precioActual: 79_900 }), stock: 9 }, producto("b", 20_000, { precioActual: 99_900 }));
    const { oferta, precio } = datosOferta(kit({ cantidades: { a: 2 }, envio: "uno" }), r);
    expect(oferta.datos).toMatchObject({ costo: 40_000, stock: 4, envios: 1, sumaActual: 259_700 });
    expect(precio.datos).toMatchObject({ clase: "precio", envios: 1 });
    expect((precio.datos as { ahorro: number }).ahorro).toBeGreaterThan(0);
  });

  it("bodegas distintas suman envíos y sin precios actuales no hay ahorro", () => {
    const r = recursos(producto("a", 10_000, { bodega: "Ciudad A" }), producto("b", 20_000, { bodega: "Ciudad B" }));
    const { oferta, precio } = datosOferta(kit(), r);
    expect(oferta.datos).toMatchObject({ envios: 2, envioConfirmado: false, sumaActual: null });
    expect(oferta.faltantes).toContain("Confirmar si sale en un solo envío");
    expect(precio.datos).toMatchObject({ ahorro: null, envios: 2 });
  });

  it("un kit con una sola pieza pide otra", () => {
    const m = crearMundo(config(kit(), "pieza2", { productoId: "a" }), recursos(producto("a", 10_000)), [], []);
    correr(m);
    expect(estadoVisual(m, "oferta")).toBe("faltan_datos");
  });
});

it("los bloques de fases futuras no tienen forma de ejecutarse", () => {
  for (const b of BLOQUES) expect(!!b.ejecutar).toBe(b.llega === 1);
  expect(bloque("shopify")!.conexion).toBe("No conectado");
});
