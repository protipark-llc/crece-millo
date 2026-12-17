/**
 * Regla de precio de la marca (docs: flujo visual §7). Servicio puro y determinista: ninguna IA
 * calcula ni cambia estos números. Importes en pesos enteros, porcentajes como fracción.
 *
 *   P = redondear_arriba_a_9900( max( 3·C , (C + F0 + CPA/e + ((1−e)/e)·R) / (1 − f − k − m) ) )
 *
 * Con `envios` > 1 (piezas que salen de bodegas distintas) se repiten la parte fija del flete y la
 * devolución; es una aproximación hasta tener la tarifa real de cada guía.
 */
import { z } from "zod";

const fraccion = z.number().finite().min(0).max(0.95);
const pesos = z.number().finite().min(0).max(1_000_000_000);

export const parametrosSchema = z.object({
  fleteFijo: pesos,
  fleteVariable: fraccion,
  comision: fraccion,
  margenMin: fraccion,
  cpa: pesos,
  entrega: z.number().finite().gt(0).max(1),
  devolucion: pesos,
});
export type Parametros = z.infer<typeof parametrosSchema>;

/** Supuestos iniciales («Estimado» hasta tener 30 pedidos reales). Editables por marca y por bloque. */
export const PARAMETROS_BASE: Parametros = {
  fleteFijo: 16_000,
  fleteVariable: 0.03,
  comision: 0.022,
  margenMin: 0.2,
  cpa: 22_000,
  entrega: 0.8,
  devolucion: 34_000,
};

/** Multiplicador mínimo sobre el costo y margen mínimo con código de descuento. */
export const VECES_MIN = 3;
export const MARGEN_MIN_CODIGO = 0.1;

const EPS = 1e-6;

/** Siguiente precio terminado en 9.900 que no baja de `x`. */
export function redondear9900(x: number): number {
  return Math.max(0, Math.ceil((x - 9_900 - EPS) / 10_000)) * 10_000 + 9_900;
}

/** Costos que no dependen del precio, por pedido entregado. */
function fijosPorPedido(p: Parametros, envios: number) {
  const flete = p.fleteFijo * envios;
  const pauta = p.cpa / p.entrega;
  const devoluciones = ((1 - p.entrega) / p.entrega) * p.devolucion * envios;
  return { flete, pauta, devoluciones, total: flete + pauta + devoluciones };
}

export interface PrecioSugerido {
  precio: number;
  /** 3 × costo. */
  porCosto: number;
  /** Precio que cubre todo y deja el margen mínimo (null sin pauta o si los porcentajes suman 100 %). */
  porMargen: number | null;
  manda: "costo" | "margen";
}

/** `sinPauta`: complementos que no se anuncian solos; solo aplica la regla x3. */
export function precioSugerido(costo: number, p: Parametros, o: { envios?: number; sinPauta?: boolean } = {}): PrecioSugerido {
  const porCosto = VECES_MIN * costo;
  if (o.sinPauta) return { precio: redondear9900(porCosto), porCosto, porMargen: null, manda: "costo" };
  const den = 1 - p.fleteVariable - p.comision - p.margenMin;
  if (den <= 0) throw new RangeError("Los porcentajes de flete, comisión y margen suman 100 % o más.");
  const porMargen = (costo + fijosPorPedido(p, o.envios ?? 1).total) / den;
  return { precio: redondear9900(Math.max(porCosto, porMargen)), porCosto, porMargen, manda: porMargen > porCosto ? "margen" : "costo" };
}

export interface Desglose {
  producto: number;
  flete: number;
  comision: number;
  pauta: number;
  devoluciones: number;
  queda: number;
}

export interface EvaluacionPrecio {
  precio: number;
  costo: number;
  veces: number;
  queda: number;
  quedaPct: number;
  cpaMax: number;
  desglose: Desglose;
}

/** Valor que queda por pedido entregado, con pauta. */
export function evaluarPrecio(precio: number, costo: number, p: Parametros, envios = 1): EvaluacionPrecio {
  const fijos = fijosPorPedido(p, envios);
  const flete = fijos.flete + p.fleteVariable * precio;
  const comision = p.comision * precio;
  const queda = precio - costo - flete - comision - fijos.pauta - fijos.devoluciones;
  return {
    precio,
    costo,
    veces: costo > 0 ? precio / costo : 0,
    queda,
    quedaPct: precio > 0 ? queda / precio : 0,
    cpaMax: (queda + fijos.pauta) * p.entrega,
    desglose: { producto: costo, flete, comision, pauta: fijos.pauta, devoluciones: fijos.devoluciones, queda },
  };
}

/** Precio con el que no queda ni se pierde nada. */
export function puntoDeEquilibrio(costo: number, p: Parametros, envios = 1): number {
  return Math.ceil((costo + fijosPorPedido(p, envios).total) / (1 - p.fleteVariable - p.comision));
}

/** ¿El precio respeta las reglas? Sin pauta solo aplica x3. */
export function revisarPrecio(ev: EvaluacionPrecio, p: Parametros, sinPauta = false) {
  const x3 = ev.precio + EPS >= VECES_MIN * ev.costo;
  const margen = sinPauta || ev.quedaPct + EPS >= p.margenMin;
  return { x3, margen, cumple: x3 && margen };
}

/** Código de descuento: solo si el precio rebajado sigue en x3 y deja al menos 10 %. */
export function revisarCodigo(precio: number, costo: number, descuento: number, p: Parametros, envios = 1) {
  const ev = evaluarPrecio(Math.round(precio * (1 - descuento)), costo, p, envios);
  const x3 = ev.precio + EPS >= VECES_MIN * costo;
  const margen = ev.quedaPct + EPS >= MARGEN_MIN_CODIGO;
  return { ...ev, x3, margen, permitido: x3 && margen };
}

/** Ahorro real frente a comprar suelto a los precios actuales. Null si falta algún precio. */
export function ahorroKit(sumaActual: number | null, precioKit: number): number | null {
  return sumaActual && sumaActual > 0 ? (sumaActual - precioKit) / sumaActual : null;
}

export interface Escenario {
  id: "conservador" | "base" | "optimista";
  nombre: string;
  supuesto: string;
  queda: number;
  quedaPct: number;
}

/** Sensibilidad a la entrega y al costo de pauta. Son supuestos, no pronósticos. */
export function escenarios(precio: number, costo: number, p: Parametros, envios = 1): Escenario[] {
  const casos = [
    { id: "conservador" as const, nombre: "Conservador", de: -0.1, cpa: 1.25 },
    { id: "base" as const, nombre: "Base", de: 0, cpa: 1 },
    { id: "optimista" as const, nombre: "Optimista", de: 0.08, cpa: 0.85 },
  ];
  return casos.map((c) => {
    const entrega = Math.min(0.98, Math.max(0.05, p.entrega + c.de));
    const cpa = p.cpa * c.cpa;
    const ev = evaluarPrecio(precio, costo, { ...p, entrega, cpa }, envios);
    return {
      id: c.id,
      nombre: c.nombre,
      supuesto: `Entregas ${Math.round(entrega * 100)} % · pauta por pedido $ ${Math.round(cpa).toLocaleString("es-CO")}`,
      queda: ev.queda,
      quedaPct: ev.quedaPct,
    };
  });
}
