"use client";

/**
 * Estado del editor de flujos. El documento se cambia al instante y se guarda solo; los resultados
 * reales llegan siempre del servidor. Los estados (listo, desactualizado…) se deducen comparando
 * huellas, así que un cambio de costo se ve en todo lo que sigue sin recalcular nada a mano.
 */
import { createContext, useContext } from "react";
import { createStore, useStore, type StoreApi } from "zustand";
import * as A from "@/app/(app)/comunidad/emprendedores/flujos/actions";
import { bloque } from "@/lib/flujos/bloques";
import { acomodar, correrNodo, crearMundo, planear, porQueNoConecta, simular, validarGrafo, type Alcance, type Mundo } from "@/lib/flujos/motor";
import { dropiSchema, fichaProveedorSchema, type Aprobacion, type CambiosFicha, type Conexion, type DatosMarca, type Documento, type Nodo, type Recursos, type Resultado } from "@/lib/flujos/tipos";
import type { DatosEditor } from "@/server/services/flujos";

export type Pestana = "configurar" | "resultado" | "pasos" | "historial";
export type EstadoGuardado = "guardado" | "pendiente" | "guardando" | "error";
export interface Corrida {
  estado: "corriendo" | "pausada" | "deteniendo";
  ids: ReadonlySet<string>;
  hechos: number;
  total: number;
}
type Simulacion = ReturnType<typeof simular>;

export interface EstadoEditor {
  id: string;
  nombre: string;
  doc: Documento;
  version: number;
  recursos: Recursos;
  aprobaciones: Aprobacion[];
  mundo: Mundo;
  sel: string | null;
  pestana: Pestana;
  /** Campo que hay que enfocar al abrir Configurar. */
  campo: string | null;
  pasado: Documento[];
  futuro: Documento[];
  guardado: EstadoGuardado;
  aviso: { texto: string; tono: "info" | "warn" | "neg" | "pos"; n: number } | null;
  corrida: Corrida | null;
  simulacion: Simulacion | null;

  avisar: (texto: string, tono?: "info" | "warn" | "neg" | "pos") => void;
  seleccionar: (id: string | null, pestana?: Pestana, campo?: string | null) => void;
  setPestana: (p: Pestana) => void;
  renombrarFlujo: (nombre: string) => void;
  agregar: (tipo: string, pos?: { x: number; y: number }) => void;
  mover: (pos: { id: string; x: number; y: number }[]) => void;
  editarNodo: (id: string, cambios: Partial<Pick<Nodo, "nombre" | "desactivado">>) => void;
  configurar: (id: string, cambios: Record<string, unknown>) => void;
  conectar: (c: Omit<Conexion, "id">) => void;
  eliminar: (nodos: string[], conexiones?: string[]) => void;
  duplicar: (ids: string[]) => void;
  ordenar: () => void;
  reemplazar: (doc: Documento) => void;
  deshacer: () => void;
  rehacer: () => void;
  guardarAhora: () => Promise<boolean>;
  /** Cambios de producto que aún no llegan al servidor. */
  hayPendientes: () => boolean;
  enviarPendientes: () => Promise<boolean>;
  marcarVersion: (nota: string) => Promise<void>;
  play: (alcance: Alcance, nodoId?: string) => Promise<void>;
  pausar: () => void;
  continuar: () => void;
  detener: () => void;
  simularTodo: () => void;
  cerrarSimulacion: () => void;
  decidir: (nodoId: string, decision: Aprobacion["decision"], nota: string, guardarPrecio: boolean) => Promise<void>;
  cambiarProducto: (id: string, cambios: CambiosFicha) => void;
  crearProducto: (nodoId: string, nombre: string) => Promise<void>;
  guardarMarca: (id: string | null, datos: DatosMarca, nodoId?: string) => Promise<boolean>;
}

export type TiendaFlujo = StoreApi<EstadoEditor>;
export const ContextoFlujo = createContext<TiendaFlujo | null>(null);
export function useFlujo<T>(sel: (s: EstadoEditor) => T): T {
  const t = useContext(ContextoFlujo);
  if (!t) throw new Error("useFlujo fuera del editor");
  return useStore(t, sel);
}
export function useTienda(): TiendaFlujo {
  return useContext(ContextoFlujo)!;
}

/** Mundo que se muestra: el simulado si hay una simulación abierta. */
export const mundoVisible = (s: EstadoEditor): Mundo => (s.simulacion ? { ...s.mundo, resultados: s.simulacion.resultados } : s.mundo);

const PASADO_MAX = 60;
const ESPERA_GUARDAR = 700;
/** Tiempo mínimo que se ve un bloque ejecutándose. */
const PASO_MIN = 420;
const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const nuevoId = () => `b${crypto.randomUUID().slice(0, 12)}`;
const FALLO_RED = "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";

/** Las acciones del servidor lanzan si se cae la red: se convierte en un mensaje. */
async function pedir<T>(p: Promise<A.Respuesta<T>>): Promise<A.Respuesta<T>> {
  try {
    return await p;
  } catch {
    return { ok: false, error: FALLO_RED };
  }
}

export function crearTienda(d: DatosEditor): TiendaFlujo {
  let revision = d.revision;
  let cambio = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let enCurso: Promise<boolean> | null = null;
  let ultimaClave = { k: "", t: 0 };
  let nAviso = 0;
  let reanudar: (() => void) | null = null;
  const pendientes = new Map<string, { cambios: CambiosFicha; timer?: ReturnType<typeof setTimeout> }>();

  return createStore<EstadoEditor>((set, get) => {
    const conMundo = (p: Partial<Pick<EstadoEditor, "doc" | "recursos" | "aprobaciones">>, resultados?: Iterable<Resultado>) => {
      const s = get();
      const doc = p.doc ?? s.doc;
      const recursos = p.recursos ?? s.recursos;
      const aprobaciones = p.aprobaciones ?? s.aprobaciones;
      return { ...p, mundo: crearMundo(doc, recursos, resultados ?? s.mundo.resultados.values(), aprobaciones) };
    };

    const programar = () => {
      cambio++;
      set({ guardado: "pendiente" });
      clearTimeout(timer);
      timer = setTimeout(() => void get().guardarAhora(), ESPERA_GUARDAR);
    };

    /** Aplica un cambio al documento con deshacer. La misma `clave` seguida cuenta como un solo paso. */
    const editar = (doc: Documento, clave = "") => {
      const s = get();
      const ahora = Date.now();
      const junta = clave !== "" && clave === ultimaClave.k && ahora - ultimaClave.t < 1500;
      ultimaClave = { k: clave, t: ahora };
      const sel = s.sel && doc.nodos.some((n) => n.id === s.sel) ? s.sel : null;
      set({ ...conMundo({ doc }), sel, simulacion: null, futuro: [], ...(junta ? {} : { pasado: [...s.pasado, s.doc].slice(-PASADO_MAX) }) });
      programar();
    };
    const mapear = (id: string, f: (n: Nodo) => Nodo): Documento => ({ ...get().doc, nodos: get().doc.nodos.map((n) => (n.id === id ? f(n) : n)) });

    const enviarProducto = async (id: string): Promise<boolean> => {
      const p = pendientes.get(id);
      if (!p) return true;
      clearTimeout(p.timer);
      const v = fichaProveedorSchema.safeParse(p.cambios);
      if (!v.success) {
        get().avisar(v.error.issues[0]!.message, "neg");
        return false;
      }
      pendientes.delete(id);
      const r = await pedir(A.guardarProductoAction({ id, cambios: p.cambios }));
      if (!r.ok) {
        // Se conserva lo que no se guardó, sin pisar lo que se haya escrito después.
        const despues = pendientes.get(id);
        pendientes.set(id, { timer: despues?.timer, cambios: { ...p.cambios, ...despues?.cambios, dropi: { ...p.cambios.dropi, ...despues?.cambios.dropi } } });
        get().avisar(r.error, "neg");
        return false;
      }
      if (!pendientes.has(id)) {
        const { recursos } = get();
        set(conMundo({ recursos: { ...recursos, productos: recursos.productos.map((x) => (x.id === id ? r.data : x)) } }));
      }
      return true;
    };

    return {
      id: d.id,
      nombre: d.nombre,
      doc: d.doc,
      version: d.version,
      recursos: d.recursos,
      aprobaciones: d.aprobaciones,
      mundo: crearMundo(d.doc, d.recursos, d.resultados, d.aprobaciones),
      sel: null,
      pestana: "configurar",
      campo: null,
      pasado: [],
      futuro: [],
      guardado: "guardado",
      aviso: null,
      corrida: null,
      simulacion: null,

      avisar: (texto, tono = "info") => set({ aviso: { texto, tono, n: ++nAviso } }),

      seleccionar(id, pestana, campo = null) {
        const s = get();
        if (id === s.sel && !pestana && !campo) return;
        const e = id && s.mundo.resultados.get(id);
        set({ sel: id, campo, pestana: pestana ?? (id === s.sel ? s.pestana : e && e.huella === s.mundo.huellas.get(id!) ? "resultado" : "configurar") });
      },
      setPestana: (pestana) => set({ pestana, campo: null }),

      renombrarFlujo(nombre) {
        set({ nombre });
        if (nombre.trim()) programar();
      },

      agregar(tipo, pos) {
        const b = bloque(tipo);
        if (!b) return;
        const { doc } = get();
        const derecha = doc.nodos.reduce((m, n) => Math.max(m, n.x + 310), 0);
        const iguales = doc.nodos.filter((n) => n.tipo === tipo).length;
        const id = nuevoId();
        editar({
          ...doc,
          nodos: [...doc.nodos, { id, tipo, nombre: iguales ? `${b.nombre} ${iguales + 1}` : b.nombre, x: Math.round(pos?.x ?? derecha), y: Math.round(pos?.y ?? 0), config: structuredClone(b.inicial) }],
        });
        get().seleccionar(id, "configurar");
      },

      mover(pos) {
        const p = new Map(pos.map((n) => [n.id, { x: Math.round(n.x), y: Math.round(n.y) }]));
        const { doc } = get();
        if (!doc.nodos.some((n) => p.has(n.id) && (p.get(n.id)!.x !== n.x || p.get(n.id)!.y !== n.y))) return;
        editar({ ...doc, nodos: doc.nodos.map((n) => ({ ...n, ...p.get(n.id) })) }, `mover:${pos.map((n) => n.id).join()}`);
      },

      editarNodo: (id, cambios) => editar(mapear(id, (n) => ({ ...n, ...cambios })), "nombre" in cambios ? `nombre:${id}` : ""),
      configurar: (id, cambios) => editar(mapear(id, (n) => ({ ...n, config: { ...n.config, ...cambios } })), `config:${id}:${Object.keys(cambios).join()}`),

      conectar(c) {
        const { doc } = get();
        const no = porQueNoConecta(doc, c);
        if (no) return get().avisar(no, "warn");
        editar({ ...doc, conexiones: [...doc.conexiones, { ...c, id: `${c.de}.${c.salida}-${c.a}.${c.entrada}` }] });
      },

      eliminar(nodos, conexiones = []) {
        const ns = new Set(nodos);
        const cs = new Set(conexiones);
        if (!ns.size && !cs.size) return;
        const { doc } = get();
        editar({ nodos: doc.nodos.filter((n) => !ns.has(n.id)), conexiones: doc.conexiones.filter((c) => !cs.has(c.id) && !ns.has(c.de) && !ns.has(c.a)) });
        if (ns.size) get().avisar(`${ns.size === 1 ? "Bloque eliminado" : `${ns.size} bloques eliminados`}. Puedes deshacerlo con Ctrl+Z.`);
      },

      duplicar(ids) {
        const { doc } = get();
        const nuevos = new Map(ids.filter((id) => doc.nodos.some((n) => n.id === id)).map((id) => [id, nuevoId()]));
        if (!nuevos.size) return;
        editar({
          nodos: [
            ...doc.nodos,
            ...doc.nodos.filter((n) => nuevos.has(n.id)).map((n) => ({ ...structuredClone(n), id: nuevos.get(n.id)!, nombre: `${n.nombre.slice(0, 70)} (copia)`, x: n.x + 40, y: n.y + 120 })),
          ],
          // Las conexiones entre los bloques duplicados también se copian.
          conexiones: [
            ...doc.conexiones,
            ...doc.conexiones
              .filter((c) => nuevos.has(c.de) && nuevos.has(c.a))
              .map((c) => {
                const de = nuevos.get(c.de)!;
                const a = nuevos.get(c.a)!;
                return { ...c, de, a, id: `${de}.${c.salida}-${a}.${c.entrada}` };
              }),
          ],
        });
        if (nuevos.size === 1) get().seleccionar([...nuevos.values()][0]!, "configurar");
      },

      ordenar: () => editar(acomodar(get().doc)),
      reemplazar: (doc) => editar(doc),

      deshacer() {
        const s = get();
        const doc = s.pasado.at(-1);
        if (!doc) return;
        ultimaClave = { k: "", t: 0 };
        set({ ...conMundo({ doc }), pasado: s.pasado.slice(0, -1), futuro: [s.doc, ...s.futuro], simulacion: null, sel: doc.nodos.some((n) => n.id === s.sel) ? s.sel : null });
        programar();
      },
      rehacer() {
        const s = get();
        const doc = s.futuro[0];
        if (!doc) return;
        ultimaClave = { k: "", t: 0 };
        set({ ...conMundo({ doc }), futuro: s.futuro.slice(1), pasado: [...s.pasado, s.doc], simulacion: null, sel: doc.nodos.some((n) => n.id === s.sel) ? s.sel : null });
        programar();
      },

      async guardarAhora() {
        clearTimeout(timer);
        if (enCurso) await enCurso;
        const s = get();
        if (s.guardado === "guardado") return true;
        if (!s.nombre.trim()) {
          get().avisar("Escribe un nombre para el flujo.", "neg");
          return false;
        }
        const n = cambio;
        set({ guardado: "guardando" });
        enCurso = pedir(A.guardarFlujoAction({ id: s.id, revision, nombre: s.nombre, doc: s.doc })).then((r) => {
          if (!r.ok) {
            set({ guardado: "error" });
            get().avisar(r.error, "neg");
            return false;
          }
          revision = r.data;
          set({ guardado: n === cambio ? "guardado" : "pendiente" });
          return true;
        });
        const ok = await enCurso;
        enCurso = null;
        return ok;
      },

      hayPendientes: () => pendientes.size > 0,
      async enviarPendientes() {
        for (const id of [...pendientes.keys()]) if (!(await enviarProducto(id))) return false;
        return true;
      },

      async marcarVersion(nota) {
        if (!(await get().guardarAhora())) return;
        const r = await pedir(A.guardarVersionAction({ flujoId: d.id, nota }));
        if (!r.ok) return get().avisar(r.error, "neg");
        set({ version: r.data });
        get().avisar(`Versión ${r.data} guardada.`, "pos");
      },

      async play(alcance, nodoId) {
        if (get().corrida) return;
        const s0 = get();
        const grave = validarGrafo(s0.doc).find((p) => p.grave);
        if (grave) return get().avisar(grave.texto, "neg");
        if (!s0.doc.nodos.length) return get().avisar("El lienzo está vacío. Agrega un bloque para empezar.");
        set({ simulacion: null, corrida: { estado: "corriendo", ids: new Set(), hechos: 0, total: 0 } });
        const fin = (texto: string, tono: "info" | "warn" | "neg" | "pos" = "info") => {
          set({ corrida: null });
          get().avisar(texto, tono);
        };
        if (!(await get().enviarPendientes())) return set({ corrida: null });
        if (!(await get().guardarAhora())) return set({ corrida: null });

        const plan = planear(get().mundo, alcance, nodoId);
        const total = plan.olas.flat().length;
        if (!total) return fin(plan.reutilizados.length ? "Todo está al día: no hay nada que volver a correr." : "Este bloque todavía no se puede ejecutar.");
        if (alcance === "nodo") {
          const i = correrNodo(get().mundo, nodoId!);
          if (!i.corrio) return fin(i.motivo, "warn");
        }
        const c = await pedir(A.iniciarCorridaAction({ flujoId: d.id, alcance, nodoId }));
        if (!c.ok) return fin(c.error, "neg");
        set({ version: c.data.version, corrida: { estado: "corriendo", ids: new Set(), hechos: 0, total } });

        const corridos: Resultado[] = [];
        let error = "";
        for (const ola of plan.olas) {
          // Los que esperan a otro bloque no se envían: seguirían igual.
          const nodos = ola.filter((id) => correrNodo(get().mundo, id).corrio);
          if (!nodos.length) continue;
          if (get().corrida?.estado === "pausada") await new Promise<void>((r) => (reanudar = r));
          if (get().corrida?.estado === "deteniendo") break;
          set({ corrida: { ...get().corrida!, ids: new Set(nodos) } });
          const [r] = await Promise.all([pedir(A.correrOlaAction({ flujoId: d.id, corridaId: c.data.corridaId, nodos })), pausa(PASO_MIN)]);
          if (!r.ok) {
            error = r.error;
            break;
          }
          corridos.push(...r.data.resultados);
          const mapa = new Map(get().mundo.resultados);
          for (const x of r.data.resultados) mapa.set(x.nodoId, x);
          set({ ...conMundo({}, mapa.values()), corrida: { ...get().corrida!, ids: new Set(), hechos: corridos.length } });
        }
        const detenida = get().corrida?.estado === "deteniendo";
        void pedir(A.terminarCorridaAction({ corridaId: c.data.corridaId, estado: detenida || error ? "detenida" : "terminada" }));
        if (error) return fin(error, "neg");
        const n = corridos.length;
        const base = `${n === 1 ? "Corrió 1 bloque" : `Corrieron ${n} bloques`}${plan.reutilizados.length ? `; ${plan.reutilizados.length} ya estaban al día` : ""}.`;
        if (detenida) return fin(`Detenido. ${base} Lo que alcanzó a correr quedó guardado.`, "warn");
        const atencion = corridos.find((x) => x.estado === "error" || x.estado === "bloqueado" || x.estado === "faltan_datos") ?? corridos.find((x) => x.estado === "revision");
        if (!atencion) return fin(base, "pos");
        const nombre = get().doc.nodos.find((x) => x.id === atencion.nodoId)?.nombre ?? "";
        get().seleccionar(atencion.nodoId, "resultado");
        fin(`${base} ${atencion.estado === "revision" ? `«${nombre}» espera tu decisión.` : `Revisa «${nombre}»: ${atencion.salida.resumen}.`}`, atencion.estado === "revision" ? "info" : "warn");
      },
      pausar: () => {
        const c = get().corrida;
        if (c?.estado === "corriendo") set({ corrida: { ...c, estado: "pausada" } });
      },
      continuar: () => {
        const c = get().corrida;
        if (c?.estado === "pausada") set({ corrida: { ...c, estado: "corriendo" } });
        reanudar?.();
        reanudar = null;
      },
      detener: () => {
        const c = get().corrida;
        if (c) set({ corrida: { ...c, estado: "deteniendo" } });
        reanudar?.();
        reanudar = null;
      },

      simularTodo() {
        const s = get();
        const grave = validarGrafo(s.doc).find((p) => p.grave);
        if (grave) return s.avisar(grave.texto, "neg");
        set({ simulacion: simular(s.mundo) });
      },
      cerrarSimulacion: () => set({ simulacion: null }),

      async decidir(nodoId, decision, nota, guardarPrecio) {
        if (!(await get().enviarPendientes()) || !(await get().guardarAhora())) return;
        const r = await pedir(A.decidirAction({ flujoId: d.id, nodoId, huella: get().mundo.huellas.get(nodoId)!, decision, nota, guardarPrecio }));
        if (!r.ok) return get().avisar(r.error, "neg");
        const s = get();
        const mapa = new Map(s.mundo.resultados).set(nodoId, r.data.resultado);
        const p = r.data.producto;
        set(
          conMundo(
            { aprobaciones: [...s.aprobaciones, r.data.aprobacion], recursos: p ? { ...s.recursos, productos: s.recursos.productos.map((x) => (x.id === p.id ? p : x)) } : s.recursos },
            mapa.values(),
          ),
        );
        get().avisar(decision === "aprobada" ? (p ? "Aprobado. El precio quedó en la ficha del Co-Piloto." : "Aprobado.") : "Rechazado. El flujo no sigue por ese camino.", decision === "aprobada" ? "pos" : "warn");
      },

      cambiarProducto(id, cambios) {
        const { recursos } = get();
        const { dropi, ...campos } = cambios;
        set({
          ...conMundo({ recursos: { ...recursos, productos: recursos.productos.map((p) => (p.id === id ? { ...p, ...campos, dropi: dropiSchema.parse({ ...p.dropi, ...dropi }) } : p)) } }),
          simulacion: null,
        });
        const previo = pendientes.get(id);
        clearTimeout(previo?.timer);
        const junto: CambiosFicha = { ...previo?.cambios, ...campos };
        if (previo?.cambios.dropi || dropi) junto.dropi = { ...previo?.cambios.dropi, ...dropi };
        pendientes.set(id, { cambios: junto, timer: setTimeout(() => void enviarProducto(id), ESPERA_GUARDAR) });
      },

      async crearProducto(nodoId, nombre) {
        const r = await pedir(A.guardarProductoAction({ id: null, cambios: { nombre } }));
        if (!r.ok) return get().avisar(r.error, "neg");
        const { recursos } = get();
        set(conMundo({ recursos: { ...recursos, productos: [...recursos.productos, r.data] } }));
        get().configurar(nodoId, { productoId: r.data.id });
        get().seleccionar(nodoId, "configurar", "costo");
      },

      async guardarMarca(id, datos, nodoId) {
        const r = await pedir(A.guardarMarcaAction({ id, datos }));
        if (!r.ok) {
          get().avisar(r.error, "neg");
          return false;
        }
        const { recursos } = get();
        const marcas = recursos.marcas.some((m) => m.id === r.data.id) ? recursos.marcas.map((m) => (m.id === r.data.id ? r.data : m)) : [...recursos.marcas, r.data];
        set({ ...conMundo({ recursos: { ...recursos, marcas } }), simulacion: null });
        if (!id && nodoId) get().configurar(nodoId, { marcaId: r.data.id });
        get().avisar(`Marca guardada: versión ${r.data.version}.`, "pos");
        return true;
      },
    };
  });
}
