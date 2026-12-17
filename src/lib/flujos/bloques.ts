/**
 * Catálogo de bloques. Cada bloque declara sus puertos, cómo se ejecuta y, si ya está construido,
 * la función que produce su salida. Los bloques de fases futuras aparecen como «Aún no disponible»:
 * nunca devuelven un resultado inventado.
 */
import { dinero, pct, veces } from "./formato";
import {
  PARAMETROS_BASE,
  ahorroKit,
  escenarios,
  evaluarPrecio,
  parametrosSchema,
  precioSugerido,
  puntoDeEquilibrio,
  revisarCodigo,
  revisarPrecio,
  type Parametros,
} from "./precio";
import {
  ROLES_OFERTA,
  type Aprobacion,
  type Clase,
  type Datos,
  type EstadoGuardado,
  type LineaOferta,
  type Nodo,
  type Paso,
  type Recursos,
  type RolOferta,
  type Salida,
} from "./tipos";

export const FASES = ["Base", "Producto", "Números", "Oferta", "Contenido", "Tienda", "Anuncios", "Control", "Operación", "Resultados"] as const;
export type Fase = (typeof FASES)[number];
export type Ejecutor = "Cálculo" | "IA" | "Integración" | "Manual" | "Aprobación";

export interface Puerto {
  id: string;
  nombre: string;
  /** Clases que recibe; null = cualquiera. */
  acepta?: Clase[] | null;
  /** Clase que entrega; null = la misma que recibió. */
  entrega?: Clase | null;
  requerida?: boolean;
  multiple?: boolean;
}

export interface Contexto {
  nodo: Nodo;
  entradas: Record<string, Datos[]>;
  recursos: Recursos;
  aprobacion: Aprobacion | null;
}
export interface Ejecucion {
  estado: EstadoGuardado;
  salida: Salida;
}

export interface Bloque {
  tipo: string;
  nombre: string;
  fase: Fase;
  icono: string;
  que: string;
  ejecutor: Ejecutor;
  puerta?: string;
  /** Cambia cuando cambia el cálculo: obliga a volver a correr. */
  version: number;
  /** Fase del proyecto en la que llega. 1 = disponible. */
  llega: number;
  conexion?: "Manual" | "No conectado";
  entradas: Puerto[];
  salidas: Puerto[];
  inicial: Record<string, unknown>;
  ejecutar?: (c: Contexto) => Ejecucion;
}

const base = (s: Partial<Salida> & Pick<Salida, "resumen">): Salida => ({
  datos: null,
  evidencias: [],
  supuestos: [],
  faltantes: [],
  riesgos: [],
  pasos: [],
  confianza: "media",
  insignia: "Calculado",
  ...s,
});

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const yo = "Tú";

/** Salida de un bloque al que le falta un dato: dice cuál y lleva al campo. */
const falta = (resumen: string, dato: string, titulo: string, boton?: string, campo?: string): Ejecucion => ({
  estado: "faltan_datos",
  salida: base({
    resumen,
    faltantes: [dato],
    insignia: "Pendiente",
    pasos: [{ titulo, prioridad: "alta", responsable: yo, boton, accion: campo ? { tipo: "campo", campo } : undefined }],
  }),
});

/* ───────────── Marca ───────────── */

function correrMarca({ nodo, recursos }: Contexto): Ejecucion {
  const m = recursos.marcas.find((x) => x.id === nodo.config.marcaId);
  if (!m) return falta("Elige o crea una marca", "Marca", "Elige una marca o crea una nueva", "Elegir marca", "marcaId");
  const d = m.datos;
  const vacios = (
    [
      ["eslogan", "Eslogan", d.eslogan],
      ["tono", "Tono", d.tono],
      ["colores", "Colores", d.colores.length ? "sí" : ""],
      ["tipografias", "Tipografías", d.tipografias],
      ["reglas", "Reglas de comunicación", d.reglas],
      ["datosLegales", "Datos legales", d.datosLegales],
      ["garantiaDias", "Garantía que prometes", d.garantiaDias === null ? "" : "sí"],
    ] as const
  ).filter(([, , v]) => !v);
  return {
    estado: "listo",
    salida: base({
      resumen: `${d.nombre} · versión ${m.version}`,
      datos: { clase: "marca", marcaId: m.id, version: m.version, nombre: d.nombre, garantiaDias: d.garantiaDias, parametros: d.parametros },
      faltantes: vacios.map(([, n]) => n),
      pasos: vacios.map(([campo, n]) => ({
        titulo: `Completa: ${n}`,
        prioridad: campo === "garantiaDias" ? "media" : "baja",
        responsable: yo,
        boton: "Completar",
        accion: { tipo: "campo", campo },
      })),
      confianza: vacios.length ? "media" : "alta",
      insignia: "Escrito por ti",
    }),
  };
}

/* ───────────── Proveedor Dropi ───────────── */

function correrProveedor({ nodo, recursos }: Contexto): Ejecucion {
  const p = recursos.productos.find((x) => x.id === nodo.config.productoId);
  if (!p) return falta("Elige un producto", "Producto", "Elige un producto o crea uno nuevo", "Elegir producto", "productoId");
  if (!(p.costo > 0)) return falta("Falta el costo de Dropi", "Costo", "Escribe el costo de Dropi para calcular el precio", "Escribir costo", "costo");
  const d = p.dropi;
  const vacios: [string, string, Paso["prioridad"]][] = [];
  if (!(p.stock > 0)) vacios.push(["stock", "Existencias", "alta"]);
  if (!d.bodega) vacios.push(["bodega", "Bodega", "media"]);
  if (d.garantiaDias === null) vacios.push(["garantiaDias", "Garantía del proveedor", "media"]);
  if (!d.idDropi) vacios.push(["idDropi", "ID de Dropi", "baja"]);
  if (!d.revisadoEl) vacios.push(["revisadoEl", "Fecha en que revisaste los datos", "baja"]);
  const { dropi, ...resto } = p;
  return {
    estado: "listo",
    salida: base({
      resumen: `Costo ${dinero(p.costo)}${p.stock > 0 ? ` · ${p.stock.toLocaleString("es-CO")} en bodega` : " · existencias sin confirmar"}`,
      datos: { clase: "producto", ...resto, ...dropi },
      evidencias: p.linkDropi ? [p.linkDropi] : [],
      faltantes: vacios.map(([, n]) => n),
      riesgos: p.stock > 0 ? [] : ["Sin existencias registradas: confírmalas antes de vender."],
      pasos: vacios.map(([campo, n, prioridad]) => ({
        titulo: `Completa: ${n}`,
        prioridad,
        responsable: yo,
        boton: "Completar",
        accion: { tipo: "campo", campo },
      })),
      confianza: vacios.length ? "media" : "alta",
      insignia: "Dato del proveedor",
    }),
  };
}

/* ───────────── Oferta ───────────── */

export const ROL_NOMBRE: Record<RolOferta, string> = {
  individual: "Una unidad",
  cantidad: "Varias unidades (x2, x3)",
  kit: "Kit de varios productos",
  upsell: "Complemento (upsell)",
  downsell: "Alternativa más económica (downsell)",
};

function correrOferta({ nodo, entradas }: Contexto): Ejecucion {
  const c = nodo.config;
  const rol: RolOferta = ROLES_OFERTA.includes(c.rol as RolOferta) ? (c.rol as RolOferta) : "individual";
  const cant = (c.cantidades ?? {}) as Record<string, unknown>;
  const porProducto = new Map<string, LineaOferta & { garantiaDias: number | null }>();
  for (const d of entradas.productos ?? []) {
    if (d.clase !== "producto" || porProducto.has(d.id)) continue;
    const q = Math.round(num(cant[d.id]) ?? 1);
    if (q < 1) continue;
    porProducto.set(d.id, {
      productoId: d.id,
      nombre: d.nombre,
      cantidad: Math.min(q, 99),
      costo: d.costo,
      precioActual: d.precioActual,
      stock: d.stock,
      bodega: d.bodega,
      garantiaDias: d.garantiaDias,
    });
  }
  const lineas = [...porProducto.values()];
  const unidades = lineas.reduce((a, l) => a + l.cantidad, 0);
  if (!lineas.length) return falta("Conecta al menos un producto", "Productos", "Conecta un bloque «Proveedor Dropi» a esta oferta");
  if (rol === "kit" && lineas.length < 2) return falta("Un kit necesita dos productos o más", "Productos", "Conecta otro «Proveedor Dropi» a este kit");
  if (rol === "cantidad" && unidades < 2) return falta("Indica cuántas unidades lleva", "Cantidad", "Sube la cantidad a 2 o más", "Cambiar cantidad", "cantidades");

  const costo = lineas.reduce((a, l) => a + l.costo * l.cantidad, 0);
  const stock = Math.min(...lineas.map((l) => Math.floor(l.stock / l.cantidad)));
  const sinPrecio = lineas.filter((l) => l.precioActual === null);
  const sumaActual = sinPrecio.length ? null : lineas.reduce((a, l) => a + l.precioActual! * l.cantidad, 0);
  const bodegas = [...new Set(lineas.map((l) => l.bodega.trim().toLowerCase()).filter(Boolean))];
  const envio = c.envio === "uno" || c.envio === "varios" ? c.envio : "no_se";
  const varios = lineas.length > 1;
  const envios = !varios || envio === "uno" ? 1 : envio === "varios" ? Math.max(2, bodegas.length) : Math.max(1, bodegas.length);
  const envioConfirmado = !varios || envio !== "no_se";

  const riesgos: string[] = [];
  const pasos: Paso[] = [];
  const faltantes: string[] = [];
  if (!envioConfirmado) {
    faltantes.push("Confirmar si sale en un solo envío");
    riesgos.push(
      bodegas.length > 1
        ? `Hay bodegas distintas: se calculan ${envios} envíos.`
        : `${lineas.some((l) => !l.bodega.trim()) ? "Faltan bodegas por registrar" : "La ciudad coincide, pero puede ser otra bodega"}: se calcula un solo envío hasta que lo confirmes.`,
    );
    pasos.push({ titulo: "Confirma en Dropi si todas las piezas salen en un solo envío", prioridad: "alta", responsable: yo, boton: "Responder", accion: { tipo: "campo", campo: "envio" } });
  }
  if (envio === "uno" && bodegas.length > 1) riesgos.push("Marcaste un solo envío, pero las bodegas registradas son distintas. Revísalo.");
  if (unidades > 1 && sinPrecio.length) {
    faltantes.push("Precio actual de cada pieza");
    pasos.push({ titulo: `Registra el precio actual de: ${sinPrecio.map((l) => l.nombre).join(", ")}. Sin eso no se muestra ahorro`, prioridad: "media", responsable: yo });
  }
  if (stock <= 0) {
    riesgos.push("No alcanza para armar ni una oferta con las existencias registradas.");
    faltantes.push("Existencias");
  }
  const garantias = lineas.map((l) => l.garantiaDias);
  const nombre = str(c.nombre) || lineas.map((l) => (l.cantidad > 1 ? `${l.nombre} x${l.cantidad}` : l.nombre)).join(" + ");
  return {
    estado: "listo",
    salida: base({
      resumen: `${nombre} · costo ${dinero(costo)}${envios > 1 ? ` · ${envios} envíos` : ""}`,
      datos: {
        clase: "oferta",
        nombre,
        rol,
        lineas: lineas.map(({ garantiaDias: _, ...l }) => l),
        costo,
        sumaActual,
        stock: Math.max(0, stock),
        envios,
        envioConfirmado,
        sinPauta: rol === "upsell" || rol === "downsell",
        garantiaDias: garantias.some((g) => g === null) ? null : Math.min(...(garantias as number[])),
      },
      faltantes,
      riesgos,
      pasos,
      supuestos: ["Las existencias de la oferta son las de la pieza que primero se acaba."],
      confianza: faltantes.length ? "media" : "alta",
    }),
  };
}

/* ───────────── Costos y precio ───────────── */

export function parametrosDe(nodo: Nodo, marca: Parametros | null): { p: Parametros; ajustados: string[] } {
  const propios = (nodo.config.parametros ?? {}) as Record<string, unknown>;
  const limpio = Object.fromEntries(Object.entries(propios).filter(([k, v]) => k in PARAMETROS_BASE && num(v) !== null));
  const r = parametrosSchema.safeParse({ ...(marca ?? PARAMETROS_BASE), ...limpio });
  if (!r.success) throw new RangeError("Algún supuesto del precio está fuera de rango. Revisa los porcentajes.");
  return { p: r.data, ajustados: Object.keys(limpio) };
}

function correrPrecio({ nodo, entradas }: Contexto): Ejecucion {
  const c = nodo.config;
  const marca = (entradas.marca ?? []).find((d) => d.clase === "marca");
  const d = (entradas.costos ?? []).find((x) => x.clase === "producto" || x.clase === "oferta");
  if (!d || (d.clase !== "producto" && d.clase !== "oferta")) throw new RangeError("Este bloque necesita un producto o una oferta.");
  const { p, ajustados } = parametrosDe(nodo, marca?.clase === "marca" ? marca.parametros : null);
  const envios = d.clase === "oferta" ? d.envios : 1;
  const sinPauta = c.sinPauta === true || (d.clase === "oferta" && d.sinPauta);
  const sug = precioSugerido(d.costo, p, { envios, sinPauta });
  const elegido = num(c.precioElegido);
  const precio = elegido !== null && elegido > 0 ? Math.round(elegido) : sug.precio;
  const ev = evaluarPrecio(precio, d.costo, p, envios);
  const rev = revisarPrecio(ev, p, sinPauta);
  const suma = d.clase === "oferta" && (d.rol === "kit" || d.rol === "cantidad") ? d.sumaActual : null;
  const ahorro = ahorroKit(suma, precio);
  const cod = revisarCodigo(precio, d.costo, 0.1, p, envios);

  const riesgos: string[] = [];
  const pasos: Paso[] = [];
  if (!rev.x3) riesgos.push(`${dinero(precio)} es ${veces(ev.veces)} el costo; tu mínimo es x3.`);
  if (!rev.margen) riesgos.push(`Con pauta ${ev.queda < 0 ? `pierdes ${dinero(-ev.queda)}` : `quedan ${dinero(ev.queda)} (${pct(ev.quedaPct)})`} por pedido; tu mínimo es ${pct(p.margenMin)}.`);
  if (!rev.cumple) {
    pasos.push({ titulo: `Usa el precio sugerido: ${dinero(sug.precio)}`, prioridad: "alta", responsable: yo, boton: "Usar sugerido", accion: { tipo: "config", cambios: { precioElegido: null } } });
    if (rev.x3 && !sinPauta) pasos.push({ titulo: "O véndelo solo como complemento, sin anunciarlo", prioridad: "media", responsable: yo, boton: "Vender sin pauta", accion: { tipo: "config", cambios: { sinPauta: true } } });
  }
  if (ahorro !== null && ahorro <= 0) riesgos.push("A este precio no hay ahorro frente a comprar suelto: no anuncies descuento.");
  if (d.clase === "oferta" && !d.envioConfirmado && envios === 1 && !sinPauta) {
    const dos = evaluarPrecio(precio, d.costo, p, 2);
    riesgos.push(`Si las piezas salen en dos envíos, te quedarían ${dinero(dos.queda)} (${pct(dos.quedaPct)}).`);
  }
  if (!sinPauta && marca?.clase === "marca" && marca.garantiaDias !== null && d.garantiaDias !== null && d.garantiaDias < marca.garantiaDias)
    riesgos.push(`Prometes ${marca.garantiaDias} días de garantía y el proveedor responde solo por ${d.garantiaDias}. No pautes hasta tener la garantía por escrito.`);
  if (d.stock <= 0) riesgos.push("Sin existencias registradas.");

  const motivo = cod.permitido
    ? `Queda en ${dinero(cod.precio)} (${veces(cod.veces)}, ${pct(cod.quedaPct)})`
    : !cod.x3
      ? `No: el precio rebajado queda por debajo de x3`
      : `No: con pauta ${cod.queda < 0 ? "perderías dinero" : `quedaría ${pct(cod.quedaPct)} y el mínimo es 10 %`}`;
  return {
    estado: rev.cumple ? "listo" : "bloqueado",
    salida: base({
      resumen: `${precio === sug.precio ? "Precio sugerido" : "Precio elegido"} ${dinero(precio)} · ${veces(ev.veces)}${sinPauta ? " · sin pauta" : ` · queda ${dinero(ev.queda)}`}`,
      datos: {
        clase: "precio",
        nombre: d.nombre,
        productoId: d.clase === "producto" ? d.id : null,
        costo: d.costo,
        precio,
        sugerido: sug.precio,
        manda: sug.manda,
        sinPauta,
        envios,
        veces: ev.veces,
        queda: ev.queda,
        quedaPct: ev.quedaPct,
        cpaMax: ev.cpaMax,
        equilibrio: puntoDeEquilibrio(d.costo, p, envios),
        ahorro,
        stock: d.stock,
        desglose: ev.desglose,
        escenarios: escenarios(precio, d.costo, p, envios),
        parametros: p,
        codigo10: { precio: cod.precio, permitido: cod.permitido, motivo },
      },
      supuestos: [
        `Entrega ${pct(p.entrega)}, pauta ${dinero(p.cpa)} por pedido, flete ${dinero(p.fleteFijo)} + ${pct(p.fleteVariable)}, comisión ${pct(p.comision)}, devolución ${dinero(p.devolucion)}.`,
        marca ? "Supuestos tomados de la marca." : "Sin marca conectada: se usan los supuestos iniciales.",
        ...(ajustados.length ? [`Ajustaste ${ajustados.length === 1 ? "un supuesto" : `${ajustados.length} supuestos`} solo para este bloque.`] : []),
        ...(envios > 1 ? [`Se suman ${envios} envíos: cada uno paga flete fijo y devolución.`] : []),
        "No incluye pedidos cancelados antes de despachar, empaque ni impuestos.",
      ],
      riesgos,
      pasos,
      insignia: "Estimado",
    }),
  };
}

/* ───────────── Control ───────────── */

const primera = (c: Contexto) => Object.values(c.entradas).flat()[0] ?? null;

export function describir(d: Datos | null): string {
  if (!d) return "";
  switch (d.clase) {
    case "marca":
      return `Marca ${d.nombre}, versión ${d.version}`;
    case "producto":
    case "oferta":
      return `${d.nombre}, costo ${dinero(d.costo)}`;
    case "precio":
      return `${d.nombre} a ${dinero(d.precio)}${d.sinPauta ? " (sin pauta)" : `, quedan ${dinero(d.queda)} por pedido entregado`}`;
    case "manual":
      return d.titulo || "Resultado escrito a mano";
  }
}

function correrAprobacion(c: Contexto): Ejecucion {
  const d = primera(c);
  const que = describir(d);
  const a = c.aprobacion;
  if (a?.decision === "aprobada") return { estado: "listo", salida: base({ resumen: `Aprobado: ${que}`, datos: d, confianza: "alta", insignia: "Verificado" }) };
  if (a?.decision === "rechazada")
    return {
      estado: "bloqueado",
      salida: base({
        resumen: `Rechazado${a.nota ? `: ${a.nota}` : ""}`,
        riesgos: ["El flujo no sigue por aquí hasta que cambies algo antes o lo apruebes."],
        pasos: [{ titulo: "Cambia lo que no te convenció, o aprueba", prioridad: "alta", responsable: yo, boton: "Ver decisión", accion: { tipo: "aprobar" } }],
        insignia: "Pendiente",
      }),
    };
  return {
    estado: "revision",
    salida: base({
      resumen: `Espera tu aprobación: ${que}`,
      pasos: [{ titulo: `Aprueba o rechaza: ${que}`, prioridad: "alta", responsable: yo, boton: "Decidir", accion: { tipo: "aprobar" } }],
      insignia: "Pendiente",
    }),
  };
}

function correrManual({ nodo }: Contexto): Ejecucion {
  const titulo = str(nodo.config.titulo);
  const texto = str(nodo.config.texto);
  const enlace = str(nodo.config.enlace);
  if (!texto && !enlace) return falta("Pega el resultado", "Texto o enlace", "Pega el texto o el enlace del resultado", "Pegar", "texto");
  if (enlace && !/^https?:\/\//i.test(enlace)) throw new RangeError("El enlace debe empezar por https://");
  return {
    estado: "listo",
    salida: base({ resumen: titulo || texto.slice(0, 60) || enlace, datos: { clase: "manual", titulo, texto, enlace }, insignia: "Escrito por ti" }),
  };
}

/** Datos que puede comparar Condición. Los porcentajes se escriben como 20, no 0,2. */
export const CAMPOS_CONDICION: { id: string; nombre: string; leer: (d: Datos) => number | null }[] = [
  { id: "quedaPct", nombre: "Valor que queda (%)", leer: (d) => (d.clase === "precio" ? d.quedaPct * 100 : null) },
  { id: "queda", nombre: "Valor que queda ($)", leer: (d) => (d.clase === "precio" ? d.queda : null) },
  { id: "precio", nombre: "Precio de venta ($)", leer: (d) => (d.clase === "precio" ? d.precio : null) },
  { id: "veces", nombre: "Veces el costo", leer: (d) => (d.clase === "precio" ? d.veces : null) },
  { id: "cpaMax", nombre: "Pauta máxima por pedido ($)", leer: (d) => (d.clase === "precio" ? d.cpaMax : null) },
  { id: "costo", nombre: "Costo ($)", leer: (d) => (d.clase === "precio" || d.clase === "producto" || d.clase === "oferta" ? d.costo : null) },
  { id: "stock", nombre: "Existencias", leer: (d) => (d.clase === "precio" || d.clase === "producto" || d.clase === "oferta" ? d.stock : null) },
];
export const OPERADORES = [
  { id: "mayor_igual", nombre: "es mayor o igual que", f: (a: number, b: number) => a >= b },
  { id: "mayor", nombre: "es mayor que", f: (a: number, b: number) => a > b },
  { id: "menor_igual", nombre: "es menor o igual que", f: (a: number, b: number) => a <= b },
  { id: "menor", nombre: "es menor que", f: (a: number, b: number) => a < b },
] as const;

function correrCondicion(c: Contexto): Ejecucion {
  const d = primera(c);
  const campo = CAMPOS_CONDICION.find((x) => x.id === c.nodo.config.campo) ?? CAMPOS_CONDICION[0]!;
  const op = OPERADORES.find((x) => x.id === c.nodo.config.operador) ?? OPERADORES[0];
  const valor = num(c.nodo.config.valor);
  if (valor === null) return falta("Escribe el valor a comparar", "Valor", "Escribe el valor a comparar", "Escribir", "valor");
  const real = d ? campo.leer(d) : null;
  if (real === null) throw new RangeError(`Lo que llega a este bloque no tiene «${campo.nombre}». Elige otro dato.`);
  const si = op.f(real, valor);
  const n = (x: number) => x.toLocaleString("es-CO", { maximumFractionDigits: 1 });
  return {
    estado: "listo",
    salida: base({
      resumen: `${si ? "Sí" : "No"}: ${campo.nombre} es ${n(real)}`,
      datos: d,
      supuestos: [`Regla: ${campo.nombre} ${op.nombre} ${n(valor)}.`],
      rama: si ? "si" : "no",
      confianza: "alta",
    }),
  };
}

/* ───────────── Catálogo ───────────── */

const paso: Puerto = { id: "entrada", nombre: "Entrada", acepta: null, requerida: true, multiple: true };
const sigue: Puerto = { id: "salida", nombre: "Salida", entrega: null };
const futuro = (tipo: string, nombre: string, fase: Fase, icono: string, llega: number, ejecutor: Ejecutor, que: string, conexion?: Bloque["conexion"]): Bloque => ({
  tipo,
  nombre,
  fase,
  icono,
  llega,
  ejecutor,
  que,
  conexion,
  version: 1,
  entradas: [{ ...paso, requerida: false }],
  salidas: [sigue],
  inicial: {},
});

export const BLOQUES: Bloque[] = [
  {
    tipo: "marca",
    nombre: "Marca",
    fase: "Base",
    icono: "Palette",
    que: "Nombre, tono, colores, reglas y supuestos de costos que usan los demás bloques.",
    ejecutor: "Manual",
    puerta: "Marca completa",
    version: 1,
    llega: 1,
    entradas: [],
    salidas: [{ id: "salida", nombre: "Marca", entrega: "marca" }],
    inicial: { marcaId: "" },
    ejecutar: correrMarca,
  },
  futuro("ideas", "Ideas y palabras clave", "Producto", "Lightbulb", 2, "IA", "Propone palabras clave por pilar y país."),
  futuro("investigacion", "Investigación", "Producto", "Search", 2, "Manual", "Guarda hallazgos de anuncios y tendencias con su enlace."),
  futuro("candidatos", "Candidatos y puntaje", "Producto", "ListChecks", 2, "Cálculo", "Puntaje de 0 a 100 explicado."),
  {
    tipo: "proveedor",
    nombre: "Proveedor Dropi",
    fase: "Producto",
    icono: "Package",
    que: "Costo, existencias, bodega y garantía del producto. Usa la misma ficha del Co-Piloto.",
    ejecutor: "Manual",
    puerta: "Datos completos",
    version: 1,
    llega: 1,
    conexion: "Manual",
    entradas: [],
    salidas: [{ id: "salida", nombre: "Producto", entrega: "producto" }],
    inicial: { productoId: "" },
    ejecutar: correrProveedor,
  },
  futuro("cumplimiento", "Cumplimiento", "Producto", "ShieldCheck", 2, "IA", "Revisa frases prohibidas y registros sanitarios."),
  {
    tipo: "precio",
    nombre: "Costos y precio",
    fase: "Números",
    icono: "Calculator",
    que: "Calcula el precio, lo que te queda y la pauta máxima por pedido con tu fórmula.",
    ejecutor: "Cálculo",
    puerta: "Precio aprobado por ti",
    version: 1,
    llega: 1,
    entradas: [
      { id: "costos", nombre: "Producto u oferta", acepta: ["producto", "oferta"], requerida: true },
      { id: "marca", nombre: "Marca", acepta: ["marca"] },
    ],
    salidas: [{ id: "salida", nombre: "Precio", entrega: "precio" }],
    inicial: { precioElegido: null, sinPauta: false, parametros: {} },
    ejecutar: correrPrecio,
  },
  {
    tipo: "oferta",
    nombre: "Oferta y kits",
    fase: "Oferta",
    icono: "Gift",
    que: "Arma kits, x2 y complementos. Suma costos, existencias y envíos.",
    ejecutor: "Cálculo",
    puerta: "Oferta aprobada",
    version: 1,
    llega: 1,
    entradas: [{ id: "productos", nombre: "Productos", acepta: ["producto"], requerida: true, multiple: true }],
    salidas: [{ id: "salida", nombre: "Oferta", entrega: "oferta" }],
    inicial: { nombre: "", rol: "kit", cantidades: {}, envio: "no_se" },
    ejecutar: correrOferta,
  },
  futuro("temporada", "Promoción de temporada", "Oferta", "TicketPercent", 4, "Cálculo", "Códigos de descuento que respetan tus reglas."),
  futuro("brief", "Brief y ángulos", "Contenido", "Users", 2, "IA", "Cliente, problema, ganchos y ángulos de venta."),
  futuro("textos", "Títulos y descripciones", "Contenido", "Type", 2, "IA", "Títulos, descripción, SEO y aviso legal."),
  futuro("fotos", "Fotos con IA", "Contenido", "Image", 2, "IA", "Dos fotos por producto a partir de la foto real.", "No conectado"),
  futuro("clips", "Biblioteca de clips", "Contenido", "Film", 3, "Integración", "Videos del proveedor con su permiso registrado."),
  futuro("videos", "4 videos", "Contenido", "Clapperboard", 3, "IA", "Plan y armado de los cuatro videos verticales."),
  futuro("shopify", "Producto en Shopify", "Tienda", "Store", 4, "Integración", "Crea el producto como borrador.", "No conectado"),
  futuro("formulario", "Formulario contraentrega", "Tienda", "ClipboardList", 4, "Manual", "Campos, ofertas y prueba del formulario Releasit.", "Manual"),
  futuro("campana", "Plan de campaña", "Anuncios", "Megaphone", 5, "Cálculo", "Presupuesto, públicos, nombres y reglas de decisión."),
  {
    tipo: "aprobacion",
    nombre: "Aprobación",
    fase: "Control",
    icono: "Stamp",
    que: "Detiene el flujo y te muestra qué se va a hacer antes de seguir.",
    ejecutor: "Aprobación",
    puerta: "Tú decides",
    version: 1,
    llega: 1,
    entradas: [{ ...paso, multiple: false }],
    salidas: [sigue],
    inicial: { mensaje: "", guardarPrecio: true },
    ejecutar: correrAprobacion,
  },
  {
    tipo: "manual",
    nombre: "Entrada manual",
    fase: "Control",
    icono: "PencilLine",
    que: "Pega aquí un resultado hecho fuera de la app.",
    ejecutor: "Manual",
    version: 1,
    llega: 1,
    entradas: [],
    salidas: [{ id: "salida", nombre: "Resultado", entrega: "manual" }],
    inicial: { titulo: "", texto: "", enlace: "" },
    ejecutar: correrManual,
  },
  {
    tipo: "condicion",
    nombre: "Condición",
    fase: "Control",
    icono: "GitBranch",
    que: "Sigue por un camino o por otro según una regla.",
    ejecutor: "Cálculo",
    version: 1,
    llega: 1,
    entradas: [{ ...paso, multiple: false }],
    salidas: [
      { id: "si", nombre: "Sí", entrega: null },
      { id: "no", nombre: "No", entrega: null },
    ],
    inicial: { campo: "quedaPct", operador: "mayor_igual", valor: 20 },
    ejecutar: correrCondicion,
  },
  futuro("espera", "Espera", "Control", "Clock", 5, "Cálculo", "Espera una fecha antes de seguir."),
  futuro("pedidos", "Pedidos y confirmación", "Operación", "ShoppingCart", 5, "Integración", "Importa pedidos y prepara mensajes."),
  futuro("logistica", "Logística y novedades", "Operación", "Truck", 5, "Integración", "Guías, novedades y devoluciones."),
  futuro("recaudo", "Recaudo y conciliación", "Operación", "Banknote", 5, "Cálculo", "Compara lo recaudado con lo cobrado."),
  futuro("metricas", "Métricas y diagnóstico", "Resultados", "Activity", 5, "Cálculo", "Costo por pedido real y diagnóstico."),
  futuro("decision", "Decisión", "Resultados", "Scale", 5, "Cálculo", "Recomienda apagar, mantener o escalar."),
  futuro("recompra", "Recompra y posventa", "Resultados", "Repeat", 6, "IA", "Mensajes de reseña y recompra."),
  futuro("informe", "Informe semanal", "Resultados", "FileBarChart", 5, "IA", "Resumen de la semana."),
];

const POR_TIPO = new Map(BLOQUES.map((b) => [b.tipo, b]));
export const bloque = (tipo: string): Bloque | undefined => POR_TIPO.get(tipo);
export const disponible = (tipo: string) => !!bloque(tipo)?.ejecutar;

/** ¿La salida de un tipo de bloque sirve para la entrada de otro? */
export function puertosCompatibles(de: string, salida: string, a: string, entrada: string): boolean {
  const s = bloque(de)?.salidas.find((x) => x.id === salida);
  const e = bloque(a)?.entradas.find((x) => x.id === entrada);
  if (!s || !e) return false;
  return !e.acepta || !s.entrega || e.acepta.includes(s.entrega);
}
