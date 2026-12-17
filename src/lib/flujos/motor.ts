/**
 * Motor del flujo: valida el grafo, ordena, calcula huellas y ejecuta bloques. Funciones puras: el
 * servidor las usa para ejecutar de verdad y el navegador para mostrar estados y simular.
 *
 * La huella de un bloque resume su configuración, los datos que usa y las huellas de los bloques
 * anteriores. Si algo cambia antes, cambia la huella de todo lo que sigue: por eso los resultados
 * quedan desactualizados en cascada y las aprobaciones viejas dejan de valer.
 */
import { bloque, disponible, puertosCompatibles } from "./bloques";
import type { Aprobacion, Conexion, Datos, Documento, EstadoVisual, Nodo, Recursos, Resultado, Salida } from "./tipos";

/* ───────────── Huella ───────────── */

function estable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(estable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${estable(x)}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}

/** cyrb53: detecta cambios; no es una firma de seguridad. */
function cyrb(s: string, semilla: number): string {
  let a = 0xdeadbeef ^ semilla;
  let b = 0x41c6ce57 ^ semilla;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
export const huellaDe = (v: unknown) => {
  const s = estable(v);
  return `${cyrb(s, 1)}-${cyrb(s, 2)}`;
};

/* ───────────── Grafo ───────────── */

/** Conexiones cuyos dos extremos existen. */
const validas = (doc: Documento) => {
  const ids = new Set(doc.nodos.map((n) => n.id));
  return doc.conexiones.filter((c) => ids.has(c.de) && ids.has(c.a));
};

/** Niveles de ejecución: los bloques de un mismo nivel no dependen entre sí. Null si hay un ciclo. */
export function niveles(doc: Documento): string[][] | null {
  const cs = validas(doc);
  const faltan = new Map(doc.nodos.map((n) => [n.id, 0]));
  for (const c of cs) faltan.set(c.a, faltan.get(c.a)! + 1);
  const out: string[][] = [];
  let actual = doc.nodos.filter((n) => faltan.get(n.id) === 0).map((n) => n.id);
  let vistos = 0;
  while (actual.length) {
    out.push(actual);
    vistos += actual.length;
    const sig: string[] = [];
    for (const id of actual)
      for (const c of cs)
        if (c.de === id) {
          const k = faltan.get(c.a)! - 1;
          faltan.set(c.a, k);
          if (k === 0) sig.push(c.a);
        }
    actual = sig;
  }
  return vistos === doc.nodos.length ? out : null;
}

export const orden = (doc: Documento): string[] => niveles(doc)?.flat() ?? doc.nodos.map((n) => n.id);

/** El bloque y todo lo que depende de él. */
export function desde(doc: Documento, id: string): Set<string> {
  const cs = validas(doc);
  const set = new Set([id]);
  const cola = [id];
  while (cola.length) {
    const x = cola.pop()!;
    for (const c of cs)
      if (c.de === x && !set.has(c.a)) {
        set.add(c.a);
        cola.push(c.a);
      }
  }
  return set;
}

/** Motivo por el que no se puede conectar, o null si sí. */
export function porQueNoConecta(doc: Documento, c: Omit<Conexion, "id">): string | null {
  const de = doc.nodos.find((n) => n.id === c.de);
  const a = doc.nodos.find((n) => n.id === c.a);
  if (!de || !a) return "El bloque ya no existe.";
  if (c.de === c.a) return "Un bloque no puede conectarse consigo mismo.";
  const puerto = bloque(a.tipo)?.entradas.find((x) => x.id === c.entrada);
  if (!puerto || !puertosCompatibles(de.tipo, c.salida, a.tipo, c.entrada)) return `«${a.nombre}» no recibe ese tipo de dato${puerto ? ` en «${puerto.nombre}»` : ""}.`;
  if (doc.conexiones.some((x) => x.de === c.de && x.salida === c.salida && x.a === c.a && x.entrada === c.entrada)) return "Ya están conectados.";
  if (!puerto.multiple && doc.conexiones.some((x) => x.a === c.a && x.entrada === c.entrada)) return `«${puerto.nombre}» ya tiene una conexión. Quita la anterior primero.`;
  if (desde(doc, c.a).has(c.de)) return "Eso haría un círculo: el flujo nunca terminaría.";
  return null;
}

export interface Problema {
  nodoId?: string;
  grave: boolean;
  texto: string;
}

/** Revisión antes de correr. Los problemas graves impiden el Play. */
export function validarGrafo(doc: Documento): Problema[] {
  const out: Problema[] = [];
  const nodos = new Map<string, Nodo>();
  for (const n of doc.nodos) {
    if (nodos.has(n.id)) out.push({ nodoId: n.id, grave: true, texto: "Hay dos bloques con la misma identificación." });
    nodos.set(n.id, n);
    if (!bloque(n.tipo)) out.push({ nodoId: n.id, grave: true, texto: `«${n.nombre}» es de un tipo que no existe.` });
  }
  for (const c of doc.conexiones) {
    const de = nodos.get(c.de);
    const a = nodos.get(c.a);
    if (!de || !a) out.push({ grave: true, texto: "Hay una conexión sin uno de sus bloques." });
    else if (!puertosCompatibles(de.tipo, c.salida, a.tipo, c.entrada)) out.push({ nodoId: a.id, grave: true, texto: `«${de.nombre}» no se puede conectar con «${a.nombre}».` });
  }
  if (!niveles(doc)) out.push({ grave: true, texto: "El flujo tiene un círculo: quita una de las conexiones." });
  for (const n of doc.nodos) {
    const b = bloque(n.tipo);
    if (!b || n.desactivado) continue;
    for (const p of b.entradas) {
      const cs = doc.conexiones.filter((c) => c.a === n.id && c.entrada === p.id);
      if (p.requerida && !cs.length) out.push({ nodoId: n.id, grave: false, texto: `«${n.nombre}» necesita una conexión en «${p.nombre}».` });
      if (!p.multiple && cs.length > 1) out.push({ nodoId: n.id, grave: true, texto: `«${n.nombre}» tiene más de una conexión en «${p.nombre}».` });
    }
    if (doc.nodos.length > 1 && !doc.conexiones.some((c) => c.a === n.id || c.de === n.id)) out.push({ nodoId: n.id, grave: false, texto: `«${n.nombre}» está suelto: no está conectado con nada.` });
  }
  return out;
}

/** Datos guardados fuera del flujo que usa el bloque (su marca o su producto). */
function recursoDe(n: Nodo, r: Recursos): unknown {
  if (n.tipo === "marca") {
    const m = r.marcas.find((x) => x.id === n.config.marcaId);
    return m ? { id: m.id, version: m.version } : null;
  }
  if (n.tipo === "proveedor") {
    const p = r.productos.find((x) => x.id === n.config.productoId);
    if (!p) return null;
    // El precio de la ficha lo escribe la aprobación: no debe desactualizar el flujo que lo calculó.
    const { precioFicha: _, ...resto } = p;
    return resto;
  }
  return null;
}

export function huellas(doc: Documento, recursos: Recursos): Map<string, string> {
  const out = new Map<string, string>();
  const nodos = new Map(doc.nodos.map((n) => [n.id, n]));
  const cs = validas(doc);
  for (const id of orden(doc)) {
    const n = nodos.get(id)!;
    const previas = cs
      .filter((c) => c.a === id)
      .map((c) => [c.entrada, c.salida, c.de, out.get(c.de) ?? "", nodos.get(c.de)!.desactivado ? "x" : ""].join("|"))
      .sort();
    out.set(id, huellaDe([n.tipo, bloque(n.tipo)?.version ?? 0, n.config, recursoDe(n, recursos), previas]));
  }
  return out;
}

/* ───────────── Ejecución ───────────── */

export interface Mundo {
  doc: Documento;
  recursos: Recursos;
  huellas: Map<string, string>;
  resultados: Map<string, Resultado>;
  aprobaciones: Aprobacion[];
}

export const crearMundo = (doc: Documento, recursos: Recursos, resultados: Iterable<Resultado>, aprobaciones: Aprobacion[]): Mundo => ({
  doc,
  recursos,
  huellas: huellas(doc, recursos),
  resultados: new Map([...resultados].map((r) => [r.nodoId, r])),
  aprobaciones,
});

/** Resultado todavía válido: corresponde a la configuración y los datos actuales. */
export function vigente(m: Mundo, id: string): Resultado | null {
  const r = m.resultados.get(id);
  return r && r.huella === m.huellas.get(id) ? r : null;
}

type Lectura = { c: Conexion; datos: Datos } | { c: Conexion; inactiva: true } | { c: Conexion; espera: string };

function leerEntradas(m: Mundo, id: string): Lectura[] {
  return validas(m.doc)
    .filter((c) => c.a === id)
    .map((c): Lectura => {
      const n = m.doc.nodos.find((x) => x.id === c.de)!;
      if (!disponible(n.tipo)) return { c, espera: `«${n.nombre}» llega en la Fase ${bloque(n.tipo)?.llega ?? "—"}.` };
      if (n.desactivado) return { c, espera: `«${n.nombre}» está desactivado.` };
      const r = vigente(m, n.id);
      if (!r) return { c, espera: `Primero corre «${n.nombre}».` };
      if (r.estado === "omitido" || (r.salida.rama && r.salida.rama !== c.salida)) return { c, inactiva: true };
      if (r.estado === "revision") return { c, espera: `«${n.nombre}» espera tu aprobación.` };
      if (r.estado !== "listo" || !r.salida.datos) return { c, espera: `Resuelve primero «${n.nombre}».` };
      return { c, datos: r.salida.datos };
    });
}

const simple = (resumen: string, extra: Partial<Salida> = {}): Salida => ({
  resumen,
  datos: null,
  evidencias: [],
  supuestos: [],
  faltantes: [],
  riesgos: [],
  pasos: [],
  confianza: "baja",
  insignia: "Pendiente",
  ...extra,
});

export type Intento = { corrio: true; resultado: Resultado; entradas: Record<string, Datos[]> } | { corrio: false; motivo: string };

/** Ejecuta un bloque con las últimas salidas vigentes de los anteriores. No guarda nada. */
export function correrNodo(m: Mundo, id: string): Intento {
  const nodo = m.doc.nodos.find((n) => n.id === id);
  if (!nodo) return { corrio: false, motivo: "El bloque ya no existe." };
  const b = bloque(nodo.tipo);
  if (!b?.ejecutar) return { corrio: false, motivo: `«${nodo.nombre}» llega en la Fase ${b?.llega ?? "—"}.` };
  if (nodo.desactivado) return { corrio: false, motivo: `«${nodo.nombre}» está desactivado.` };
  const huella = m.huellas.get(id)!;
  const fin = (estado: Resultado["estado"], salida: Salida, entradas: Record<string, Datos[]> = {}): Intento => ({
    corrio: true,
    resultado: { nodoId: id, tipo: nodo.tipo, estado, huella, salida },
    entradas,
  });
  const lecturas = leerEntradas(m, id);
  if (lecturas.length && lecturas.every((e) => "inactiva" in e)) return fin("omitido", simple("No aplica: el flujo siguió por otro camino"));
  for (const e of lecturas) if ("espera" in e) return { corrio: false, motivo: e.espera };

  const entradas: Record<string, Datos[]> = {};
  for (const e of lecturas) if ("datos" in e) (entradas[e.c.entrada] ??= []).push(e.datos);
  for (const p of b.entradas) {
    const ds = entradas[p.id] ?? [];
    if (p.requerida && !ds.length)
      return fin("faltan_datos", simple(`Conecta «${p.nombre}»`, { faltantes: [p.nombre], pasos: [{ titulo: `Conecta un bloque que entregue «${p.nombre}»`, prioridad: "alta", responsable: "Tú" }] }));
    if (p.acepta && ds.some((d) => !p.acepta!.includes(d.clase))) return fin("error", simple("Lo que llega no sirve para este bloque", { riesgos: [`«${p.nombre}» recibió otro tipo de dato.`] }), entradas);
  }
  const aprobacion = [...m.aprobaciones].reverse().find((a) => a.nodoId === id && a.huella === huella) ?? null;
  try {
    const r = b.ejecutar({ nodo, entradas, recursos: m.recursos, aprobacion });
    return fin(r.estado, r.salida, entradas);
  } catch (e) {
    // Solo los RangeError llevan un mensaje escrito para la persona.
    const texto = e instanceof RangeError ? e.message : "Este bloque falló. Revisa su configuración e inténtalo de nuevo.";
    return fin("error", simple(texto, { riesgos: [texto], pasos: [{ titulo: "Revisa la configuración y vuelve a correr", prioridad: "alta", responsable: "Tú", boton: "Volver a correr", accion: { tipo: "correr" } }] }), entradas);
  }
}

export type Alcance = "todo" | "desde" | "nodo";

/** Bloques por correr, agrupados en olas. Los que ya tienen resultado vigente se reutilizan. */
export function planear(m: Mundo, alcance: Alcance, nodoId?: string): { olas: string[][]; reutilizados: string[] } {
  const set = alcance === "todo" || !nodoId ? null : alcance === "nodo" ? new Set([nodoId]) : desde(m.doc, nodoId);
  const nodos = new Map(m.doc.nodos.map((n) => [n.id, n]));
  const reutilizados: string[] = [];
  const olas = (niveles(m.doc) ?? [])
    .map((ola) =>
      ola.filter((id) => {
        const n = nodos.get(id)!;
        if ((set && !set.has(id)) || !disponible(n.tipo) || n.desactivado) return false;
        const r = vigente(m, id);
        if (alcance !== "nodo" && r && (r.estado === "listo" || r.estado === "omitido")) {
          reutilizados.push(id);
          return false;
        }
        return true;
      }),
    )
    .filter((ola) => ola.length);
  return { olas, reutilizados };
}

/** Corre en memoria todo lo que se pueda, como si aprobaras cada paso. No guarda ni gasta nada. */
export function simular(m: Mundo): { resultados: Map<string, Resultado>; aprobaria: string[]; esperan: { id: string; motivo: string }[] } {
  const s: Mundo = { ...m, resultados: new Map(), aprobaciones: [...m.aprobaciones] };
  const aprobaria: string[] = [];
  const esperan: { id: string; motivo: string }[] = [];
  for (const id of orden(m.doc)) {
    let i = correrNodo(s, id);
    if (i.corrio && i.resultado.estado === "revision") {
      aprobaria.push(id);
      s.aprobaciones.push({ nodoId: id, huella: s.huellas.get(id)!, decision: "aprobada", nota: "", fecha: "" });
      i = correrNodo(s, id);
    }
    if (i.corrio) s.resultados.set(id, i.resultado);
    else esperan.push({ id, motivo: i.motivo });
  }
  return { resultados: s.resultados, aprobaria, esperan };
}

export function estadoVisual(m: Mundo, id: string, corriendo?: ReadonlySet<string>): EstadoVisual {
  const n = m.doc.nodos.find((x) => x.id === id);
  if (!n || !disponible(n.tipo)) return "no_disponible";
  if (n.desactivado) return "desactivado";
  if (corriendo?.has(id)) return "ejecutando";
  const r = m.resultados.get(id);
  if (!r) return "sin_ejecutar";
  return r.huella === m.huellas.get(id) ? r.estado : "desactualizado";
}

/** Modo guiado: el siguiente bloque pendiente y qué falta, en una frase. */
export function siguientePendiente(m: Mundo): { nodoId: string; texto: string; correr: boolean } | null {
  for (const id of orden(m.doc)) {
    const e = estadoVisual(m, id);
    if (e === "listo" || e === "omitido" || e === "no_disponible" || e === "desactivado") continue;
    const n = m.doc.nodos.find((x) => x.id === id)!;
    if (e !== "sin_ejecutar" && e !== "desactualizado") {
      const s = m.resultados.get(id)!.salida;
      return { nodoId: id, texto: `${n.nombre}: ${s.pasos[0]?.titulo ?? s.resumen}.`, correr: false };
    }
    const i = correrNodo(m, id);
    if (!i.corrio) continue;
    const { estado, salida } = i.resultado;
    if (estado !== "listo" && estado !== "revision" && estado !== "omitido" && salida.pasos[0]) return { nodoId: id, texto: `${n.nombre}: ${salida.pasos[0].titulo}.`, correr: false };
    return { nodoId: id, texto: e === "sin_ejecutar" ? `Dale Play a «${n.nombre}».` : `Algo cambió antes. Vuelve a correr «${n.nombre}».`, correr: true };
  }
  return null;
}

/** Ordena los bloques de izquierda a derecha por nivel. */
export function acomodar(doc: Documento): Documento {
  const ns = niveles(doc);
  if (!ns) return doc;
  const y = new Map(doc.nodos.map((n) => [n.id, n.y]));
  const pos = new Map<string, { x: number; y: number }>();
  ns.forEach((ola, i) => [...ola].sort((a, b) => y.get(a)! - y.get(b)!).forEach((id, j) => pos.set(id, { x: i * 310, y: Math.round((j - (ola.length - 1) / 2) * 180) })));
  return { ...doc, nodos: doc.nodos.map((n) => ({ ...n, ...pos.get(n.id)! })) };
}
