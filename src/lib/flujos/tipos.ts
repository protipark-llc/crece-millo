/** Contratos del flujo visual: documento (bloques y conexiones), salidas y estados. */
import { z } from "zod";
import { parametrosSchema, type Parametros, type Desglose, type Escenario } from "./precio";

const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const texto = (max: number) => z.string().max(max);
const coord = z.number().finite().min(-100_000).max(100_000);

export const nodoSchema = z.object({
  id,
  tipo: texto(40),
  nombre: texto(80),
  x: coord,
  y: coord,
  desactivado: z.boolean().optional(),
  config: z.record(texto(40), z.unknown()),
});
export const conexionSchema = z.object({
  id: texto(200),
  de: id,
  salida: texto(40),
  a: id,
  entrada: texto(40),
});
export const documentoSchema = z.object({
  nodos: z.array(nodoSchema).max(80),
  conexiones: z.array(conexionSchema).max(200),
});
export type Nodo = z.infer<typeof nodoSchema>;
export type Conexion = z.infer<typeof conexionSchema>;
export type Documento = z.infer<typeof documentoSchema>;

/* ───────────── Marca ───────────── */

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Usa un color como #0F3D2E");
export const marcaSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre de la marca").max(80),
  eslogan: texto(160).default(""),
  tono: texto(400).default(""),
  colores: z.array(z.object({ nombre: texto(40), hex: color })).max(12).default([]),
  tipografias: texto(160).default(""),
  pilares: texto(300).default(""),
  reglas: texto(3000).default(""),
  datosLegales: texto(1500).default(""),
  politicas: texto(1500).default(""),
  /** Garantía que la marca le promete al cliente. */
  garantiaDias: z.number().int().min(0).max(3650).nullable().default(null),
  parametros: parametrosSchema,
});
export type DatosMarca = z.infer<typeof marcaSchema>;
export interface Marca {
  id: string;
  version: number;
  datos: DatosMarca;
}

/* ───────────── Producto del proveedor ───────────── */

/** Lo que el flujo agrega a la ficha del Co-Piloto (clave `dropi` del producto). */
export const dropiSchema = z.object({
  idDropi: texto(40).default(""),
  precioSugerido: z.number().finite().min(0).max(1e9).nullable().default(null),
  precioActual: z.number().finite().min(0).max(1e9).nullable().default(null),
  bodega: texto(80).default(""),
  garantiaDias: z.number().int().min(0).max(3650).nullable().default(null),
  descripcion: texto(5000).default(""),
  permisoContenido: z.boolean().default(false),
  revisadoEl: texto(10).default(""),
});
export type DatosDropi = z.infer<typeof dropiSchema>;

export const fichaProveedorSchema = z
  .object({
    nombre: z.string().trim().min(1, "Escribe el nombre del producto").max(200),
    proveedor: texto(120),
    costo: z.number().finite().min(0).max(1e9),
    stock: z.number().finite().min(0).max(1e9),
    linkDropi: texto(500).refine((v) => v === "" || /^https?:\/\//i.test(v), "El enlace debe empezar por https://"),
    dropi: dropiSchema.partial(),
  })
  .partial();
export type CambiosFicha = z.infer<typeof fichaProveedorSchema>;

export interface ProductoProveedor {
  id: string;
  nombre: string;
  proveedor: string;
  costo: number;
  stock: number;
  linkDropi: string;
  /** Precio que tiene hoy la ficha del Co-Piloto. */
  precioFicha: number;
  dropi: DatosDropi;
}

export interface Recursos {
  marcas: Marca[];
  productos: ProductoProveedor[];
}

/* ───────────── Salidas ───────────── */

export type Clase = "marca" | "producto" | "oferta" | "precio" | "manual";

export interface LineaOferta {
  productoId: string;
  nombre: string;
  cantidad: number;
  costo: number;
  precioActual: number | null;
  stock: number;
  bodega: string;
}
export type Datos =
  | { clase: "marca"; marcaId: string; version: number; nombre: string; garantiaDias: number | null; parametros: Parametros }
  | ({ clase: "producto" } & Omit<ProductoProveedor, "dropi"> & DatosDropi)
  | {
      clase: "oferta";
      nombre: string;
      rol: RolOferta;
      lineas: LineaOferta[];
      costo: number;
      sumaActual: number | null;
      stock: number;
      envios: number;
      envioConfirmado: boolean;
      sinPauta: boolean;
      garantiaDias: number | null;
    }
  | {
      clase: "precio";
      nombre: string;
      productoId: string | null;
      costo: number;
      precio: number;
      sugerido: number;
      manda: "costo" | "margen";
      sinPauta: boolean;
      envios: number;
      veces: number;
      queda: number;
      quedaPct: number;
      cpaMax: number;
      equilibrio: number;
      ahorro: number | null;
      stock: number;
      desglose: Desglose;
      escenarios: Escenario[];
      parametros: Parametros;
      codigo10: { precio: number; permitido: boolean; motivo: string };
    }
  | { clase: "manual"; titulo: string; texto: string; enlace: string };

export const ROLES_OFERTA = ["individual", "cantidad", "kit", "upsell", "downsell"] as const;
export type RolOferta = (typeof ROLES_OFERTA)[number];

export type Insignia = "Verificado" | "Estimado" | "Dato del proveedor" | "Pendiente" | "No conectado" | "Calculado" | "Escrito por ti";

/** Qué hace el botón de un paso siguiente. */
export type AccionPaso =
  | { tipo: "campo"; campo: string }
  | { tipo: "config"; cambios: Record<string, unknown> }
  | { tipo: "aprobar" }
  | { tipo: "correr" }
  | { tipo: "enlace"; href: string };
export interface Paso {
  titulo: string;
  prioridad: "alta" | "media" | "baja";
  responsable: string;
  boton?: string;
  accion?: AccionPaso;
}

/** Sobre estándar de toda salida (PRD §14.2), con nombres en español. */
export interface Salida {
  resumen: string;
  datos: Datos | null;
  evidencias: string[];
  supuestos: string[];
  faltantes: string[];
  riesgos: string[];
  pasos: Paso[];
  confianza: "alta" | "media" | "baja";
  insignia: Insignia;
  /** Solo Condición: salida por la que sigue el flujo. */
  rama?: string;
}

/** Estado que guarda una ejecución. «desactualizado», «ejecutando», etc. se deducen al mostrar. */
export type EstadoGuardado = "listo" | "revision" | "faltan_datos" | "bloqueado" | "error" | "omitido";
export type EstadoVisual = EstadoGuardado | "sin_ejecutar" | "ejecutando" | "desactualizado" | "desactivado" | "no_disponible";

export interface Resultado {
  nodoId: string;
  tipo: string;
  estado: EstadoGuardado;
  /** Huella de entradas + configuración + versión del bloque. */
  huella: string;
  salida: Salida;
}
export interface Aprobacion {
  nodoId: string;
  huella: string;
  decision: "aprobada" | "rechazada";
  nota: string;
  fecha: string;
}
