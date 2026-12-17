/** Plantillas listas para usar. Los bloques de fases futuras se muestran, pero no se ejecutan. */
import { bloque } from "./bloques";
import type { Conexion, Documento, Nodo } from "./tipos";

type N = [id: string, tipo: string, col: number, fila: number, config?: Record<string, unknown>, nombre?: string];
type C = [de: string, a: string, entrada?: string, salida?: string];

function armar(ns: N[], cs: C[]): Documento {
  const nodos: Nodo[] = ns.map(([id, tipo, col, fila, config, nombre]) => {
    const b = bloque(tipo)!;
    return { id, tipo, nombre: nombre ?? b.nombre, x: col * 310, y: fila * 180, config: { ...structuredClone(b.inicial), ...config } };
  });
  const conexiones: Conexion[] = cs.map(([de, a, entrada, salida]) => {
    const s = salida ?? "salida";
    const e = entrada ?? bloque(nodos.find((n) => n.id === a)!.tipo)!.entradas[0]!.id;
    return { id: `${de}.${s}-${a}.${e}`, de, salida: s, a, entrada: e };
  });
  return { nodos, conexiones };
}

export interface Plantilla {
  id: string;
  nombre: string;
  que: string;
  /** Qué parte corre hoy. */
  alcance: string;
  crear: () => Documento;
}

export const PLANTILLAS: Plantilla[] = [
  {
    id: "producto-dropi",
    nombre: "Agregar un producto que ya tengo en Dropi",
    que: "Del costo de Dropi al precio aprobado. Después, textos, fotos y Shopify.",
    alcance: "Hoy corre hasta la aprobación del precio.",
    crear: () =>
      armar(
        [
          ["marca", "marca", 0, 0],
          ["proveedor", "proveedor", 0, 1],
          ["cumplimiento", "cumplimiento", 1, 1.5],
          ["precio", "precio", 1, 0.5],
          ["aprobar", "aprobacion", 2, 0.5, {}, "Aprobar precio"],
          ["textos", "textos", 3, 0.5],
          ["fotos", "fotos", 4, 0.5],
          ["shopify", "shopify", 5, 0.5],
        ],
        [
          ["marca", "precio", "marca"],
          ["proveedor", "precio", "costos"],
          ["proveedor", "cumplimiento"],
          ["precio", "aprobar"],
          ["aprobar", "textos"],
          ["cumplimiento", "textos"],
          ["textos", "fotos"],
          ["fotos", "shopify"],
        ],
      ),
  },
  {
    id: "kit",
    nombre: "Armar kits y complementos",
    que: "Junta productos, suma costos y envíos, y revisa si el kit cumple tus reglas.",
    alcance: "Hoy corre hasta la aprobación del precio.",
    crear: () =>
      armar(
        [
          ["marca", "marca", 1, -0.5],
          ["pieza1", "proveedor", 0, 0, {}, "Pieza 1"],
          ["pieza2", "proveedor", 0, 1, {}, "Pieza 2"],
          ["oferta", "oferta", 1, 0.5],
          ["precio", "precio", 2, 0.5],
          ["aprobar", "aprobacion", 3, 0.5, {}, "Aprobar kit"],
          ["textos", "textos", 4, 0.5],
          ["fotos", "fotos", 5, 0.5],
          ["shopify", "shopify", 6, 0.5],
        ],
        [
          ["pieza1", "oferta"],
          ["pieza2", "oferta"],
          ["oferta", "precio", "costos"],
          ["marca", "precio", "marca"],
          ["precio", "aprobar"],
          ["aprobar", "textos"],
          ["textos", "fotos"],
          ["fotos", "shopify"],
        ],
      ),
  },
  {
    id: "vacio",
    nombre: "Empezar en blanco",
    que: "Un lienzo vacío para armarlo a tu manera.",
    alcance: "Arrastra bloques desde la biblioteca.",
    crear: () => ({ nodos: [], conexiones: [] }),
  },
];
export const plantilla = (id: string) => PLANTILLAS.find((p) => p.id === id);
