"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Copy, Link2Off, Plus, Trash2 } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button, buttonClass } from "@/components/ui/primitives";
import { LabeledField, NumInput, ToneAlert, fieldClass } from "@/components/copiloto/ui";
import { CAMPOS_CONDICION, OPERADORES, ROL_NOMBRE, bloque, parametrosDe } from "@/lib/flujos/bloques";
import { dinero, pct } from "@/lib/flujos/formato";
import { porQueNoConecta } from "@/lib/flujos/motor";
import { PARAMETROS_BASE, type Parametros } from "@/lib/flujos/precio";
import { ROLES_OFERTA, marcaSchema, type DatosMarca, type Nodo, type ProductoProveedor } from "@/lib/flujos/tipos";
import { useFlujo, useTienda } from "./store";

const area = cn(fieldClass, "h-auto min-h-24 py-2.5 leading-6");
const grupo = "space-y-4";
const titulo = "text-sm font-semibold text-ink";

/** Campo con marca `data-campo`, para que un paso pueda abrirlo y enfocarlo. */
function Campo({ campo, label, hint, children }: { campo: string; label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  return (
    <div data-campo={campo}>
      <LabeledField label={label} hint={hint}>
        {children}
      </LabeledField>
    </div>
  );
}

function Casilla({ checked, onChange, children, hint }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {children}
        </label>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
    </div>
  );
}

const opcional = (v: number | ""): number | null => (v === "" ? null : v);

/* ───────────── Supuestos de precio ───────────── */

const CAMPOS_P: { k: keyof Parametros; label: string; hint: string; pct?: boolean }[] = [
  { k: "entrega", label: "Pedidos que se entregan", hint: "De cada 100 despachados.", pct: true },
  { k: "cpa", label: "Pauta por pedido", hint: "Lo que pagas en anuncios por cada pedido." },
  { k: "fleteFijo", label: "Flete fijo", hint: "Por cada envío." },
  { k: "fleteVariable", label: "Flete según el precio", hint: "Porcentaje del valor del pedido.", pct: true },
  { k: "comision", label: "Comisión de recaudo", hint: "Porcentaje del valor del pedido.", pct: true },
  { k: "devolucion", label: "Costo de una devolución", hint: "Ida y regreso de un pedido no entregado." },
  { k: "margenMin", label: "Mínimo que debe quedar", hint: "Porcentaje del precio.", pct: true },
];

function Supuestos({ valores, propios, onChange }: { valores: Parametros; propios?: Record<string, unknown>; onChange: (k: keyof Parametros, v: number | null) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
      {CAMPOS_P.map((c) => {
        const ajustado = propios && c.k in propios;
        return (
          <LabeledField
            key={c.k}
            label={c.label}
            hint={
              ajustado ? (
                <>
                  Solo en este bloque.{" "}
                  <button type="button" onClick={() => onChange(c.k, null)} className="font-semibold text-ink underline">
                    Volver al general
                  </button>
                </>
              ) : (
                c.hint
              )
            }
          >
            {(id) => (
              <NumInput
                id={id}
                value={c.pct ? Math.round(valores[c.k] * 1000) / 10 : valores[c.k]}
                step={c.pct ? 0.1 : 1000}
                min={0}
                max={c.pct ? 100 : undefined}
                suffix={c.pct ? "%" : undefined}
                onChange={(v) => v !== "" && onChange(c.k, c.pct ? Math.min(100, Math.max(0, v)) / 100 : Math.max(0, v))}
              />
            )}
          </LabeledField>
        );
      })}
    </div>
  );
}

/* ───────────── Marca ───────────── */

const marcaVacia = (): DatosMarca => ({
  nombre: "",
  eslogan: "",
  tono: "",
  colores: [],
  tipografias: "",
  pilares: "",
  reglas: "",
  datosLegales: "",
  politicas: "",
  garantiaDias: null,
  parametros: PARAMETROS_BASE,
});

function FormMarca({ id, datos, version, nodoId }: { id: string | null; datos: DatosMarca; version: number; nodoId: string }) {
  const tienda = useTienda();
  const [d, setD] = useState(datos);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const cambio = JSON.stringify(d) !== JSON.stringify(datos);
  const set = (p: Partial<DatosMarca>) => setD((x) => ({ ...x, ...p }));
  const largo = (k: "eslogan" | "tipografias" | "pilares", campo: string, label: string, hint?: string) => (
    <Campo campo={campo} label={label} hint={hint}>
      {(i) => <input id={i} value={d[k]} onChange={(e) => set({ [k]: e.target.value })} className={fieldClass} />}
    </Campo>
  );
  const texto = (k: "tono" | "reglas" | "datosLegales" | "politicas", label: string, hint?: string) => (
    <Campo campo={k} label={label} hint={hint}>
      {(i) => <textarea id={i} value={d[k]} onChange={(e) => set({ [k]: e.target.value })} className={area} />}
    </Campo>
  );
  const guardar = async () => {
    const v = marcaSchema.safeParse(d);
    if (!v.success) {
      const i = v.error.issues[0]!;
      return setError(/^(Escribe|Usa)/.test(i.message) ? i.message : "Revisa los datos: hay un texto demasiado largo o un número fuera de rango.");
    }
    setError("");
    setOcupado(true);
    await tienda.getState().guardarMarca(id, v.data, nodoId);
    setOcupado(false);
  };
  return (
    <form
      className={grupo}
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <Campo campo="nombre" label="Nombre de la marca">
        {(i) => <input id={i} value={d.nombre} onChange={(e) => set({ nombre: e.target.value })} className={fieldClass} maxLength={80} />}
      </Campo>
      {largo("eslogan", "eslogan", "Eslogan")}
      <Campo campo="garantiaDias" label="Garantía que prometes (días)" hint="Se compara con la que da el proveedor.">
        {(i) => <NumInput id={i} value={d.garantiaDias} min={0} max={3650} allowEmpty onChange={(v) => set({ garantiaDias: opcional(v) })} />}
      </Campo>
      <details className="rounded-md border border-border">
        <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-ink">Supuestos de costos (estimados)</summary>
        <div className="space-y-3 border-t border-border p-3">
          <p className="text-xs text-muted">Se usan en todos los precios de esta marca. Cámbialos cuando tengas datos reales de tus pedidos.</p>
          <Supuestos valores={d.parametros} onChange={(k, v) => set({ parametros: { ...d.parametros, [k]: v ?? PARAMETROS_BASE[k] } })} />
        </div>
      </details>
      <details className="rounded-md border border-border" open={!!id}>
        <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-ink">Identidad y reglas</summary>
        <div className={cn(grupo, "border-t border-border p-3")}>
          {texto("tono", "Tono")}
          <div data-campo="colores">
            <p className="mb-1 text-sm font-medium text-ink">Colores</p>
            <ul className="space-y-2">
              {d.colores.map((c, i) => {
                const cambiar = (p: Partial<typeof c>) => set({ colores: d.colores.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                return (
                  <li key={i} className="flex items-center gap-2">
                    <input type="color" aria-label={`Color ${i + 1}`} value={/^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : "#000000"} onChange={(e) => cambiar({ hex: e.target.value })} className="size-11 shrink-0 cursor-pointer rounded-md border border-control-border bg-surface p-1" />
                    <input aria-label={`Nombre del color ${i + 1}`} placeholder="Nombre" value={c.nombre} maxLength={40} onChange={(e) => cambiar({ nombre: e.target.value })} className={fieldClass} />
                    <input aria-label={`Código del color ${i + 1}`} value={c.hex} maxLength={7} onChange={(e) => cambiar({ hex: e.target.value })} className={cn(fieldClass, "w-28 shrink-0")} />
                    <button type="button" aria-label={`Quitar color ${i + 1}`} onClick={() => set({ colores: d.colores.filter((_, j) => j !== i) })} className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2">
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {d.colores.length < 12 && (
              <button type="button" onClick={() => set({ colores: [...d.colores, { nombre: "", hex: "#000000" }] })} className={buttonClass("ghost", "sm", "mt-2")}>
                <Plus aria-hidden className="size-4" /> Agregar color
              </button>
            )}
          </div>
          {largo("tipografias", "tipografias", "Tipografías")}
          {largo("pilares", "pilares", "Pilares")}
          {texto("reglas", "Reglas de comunicación", "Lo que la marca nunca dice y lo que siempre debe decir.")}
          {texto("politicas", "Políticas", "Envíos, cambios y devoluciones.")}
          {texto("datosLegales", "Datos legales")}
        </div>
      </details>
      {error && (
        <p role="alert" className="text-sm font-medium text-neg">
          {error}
        </p>
      )}
      <Button type="submit" disabled={ocupado || (!cambio && !!id)} aria-busy={ocupado} className="w-full">
        {!id ? "Crear marca" : cambio ? `Guardar como versión ${version + 1}` : `Versión ${version} guardada`}
      </Button>
    </form>
  );
}

function ConfigMarca({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const marcas = useFlujo((s) => s.recursos.marcas);
  const marca = marcas.find((m) => m.id === nodo.config.marcaId);
  const [creando, setCreando] = useState(!marcas.length);
  // Al crearla, la marca nueva queda elegida y se pasa a su ficha.
  useEffect(() => {
    if (marca?.id) setCreando(false);
  }, [marca?.id]);
  return (
    <div className={grupo}>
      {marcas.length > 0 && (
        <Campo campo="marcaId" label="Marca">
          {(i) => (
            <select
              id={i}
              value={creando ? "+" : (marca?.id ?? "")}
              onChange={(e) => {
                setCreando(e.target.value === "+");
                if (e.target.value !== "+") tienda.getState().configurar(nodo.id, { marcaId: e.target.value });
              }}
              className={fieldClass}
            >
              <option value="">Elige una marca</option>
              {marcas.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.datos.nombre} (versión {m.version})
                </option>
              ))}
              <option value="+">Crear una marca nueva…</option>
            </select>
          )}
        </Campo>
      )}
      {creando && <FormMarca key="nueva" id={null} datos={marcaVacia()} version={0} nodoId={nodo.id} />}
      {!creando && marca && <FormMarca key={`${marca.id}:${marca.version}`} id={marca.id} datos={marca.datos} version={marca.version} nodoId={nodo.id} />}
    </div>
  );
}

/* ───────────── Proveedor ───────────── */

function ConfigProveedor({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const productos = useFlujo((s) => s.recursos.productos);
  const p = productos.find((x) => x.id === nodo.config.productoId);
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const crear = async () => {
    if (!nuevo?.trim()) return;
    setOcupado(true);
    await tienda.getState().crearProducto(nodo.id, nuevo.trim());
    setOcupado(false);
    setNuevo(null);
  };
  return (
    <div className={grupo}>
      <Campo campo="productoId" label="Producto" hint="Son los mismos productos del Co-Piloto.">
        {(i) => (
          <select
            id={i}
            value={nuevo !== null ? "+" : (p?.id ?? "")}
            onChange={(e) => {
              if (e.target.value === "+") return setNuevo("");
              setNuevo(null);
              tienda.getState().configurar(nodo.id, { productoId: e.target.value });
            }}
            className={fieldClass}
          >
            <option value="">Elige un producto</option>
            {productos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
            <option value="+">Crear un producto nuevo…</option>
          </select>
        )}
      </Campo>
      {nuevo !== null && (
        <div className="flex items-end gap-2">
          <LabeledField label="Nombre del producto nuevo" className="flex-1">
            {(i) => <input id={i} autoFocus value={nuevo} maxLength={200} onChange={(e) => setNuevo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void crear()} className={fieldClass} />}
          </LabeledField>
          <Button onClick={() => void crear()} disabled={ocupado || !nuevo.trim()} aria-busy={ocupado}>
            Crear
          </Button>
        </div>
      )}
      {p && nuevo === null && <FichaDropi key={p.id} p={p} />}
    </div>
  );
}

function FichaDropi({ p }: { p: ProductoProveedor }) {
  const tienda = useTienda();
  const cambiar = (c: Parameters<ReturnType<typeof tienda.getState>["cambiarProducto"]>[1]) => tienda.getState().cambiarProducto(p.id, c);
  const d = p.dropi;
  const [enlace, setEnlace] = useState(p.linkDropi);
  const enlaceOk = enlace === "" || /^https?:\/\//i.test(enlace);
  return (
    <div className={grupo}>
      <ToneAlert tone="b">Dropi no está conectado: copia aquí los datos de la ficha de Dropi. Se guardan solos.</ToneAlert>
      <Campo campo="costo" label="Costo de Dropi">
        {(i) => <NumInput id={i} value={p.costo || ""} step={500} min={0} onChange={(v) => v !== "" && cambiar({ costo: Math.max(0, v) })} />}
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo campo="stock" label="Existencias">
          {(i) => <NumInput id={i} value={p.stock || ""} min={0} onChange={(v) => v !== "" && cambiar({ stock: Math.max(0, v) })} />}
        </Campo>
        <Campo campo="garantiaDias" label="Garantía (días)">
          {(i) => <NumInput id={i} value={d.garantiaDias} min={0} max={3650} allowEmpty onChange={(v) => cambiar({ dropi: { garantiaDias: opcional(v) } })} />}
        </Campo>
      </div>
      <Campo campo="bodega" label="Bodega" hint="Escríbela igual en todos los productos de la misma bodega.">
        {(i) => <input id={i} value={d.bodega} maxLength={80} onChange={(e) => cambiar({ dropi: { bodega: e.target.value } })} className={fieldClass} />}
      </Campo>
      <Campo campo="precioActual" label="Precio al que lo vendes hoy" hint="Déjalo vacío si aún no lo vendes. Sirve para calcular el ahorro real de los kits.">
        {(i) => <NumInput id={i} value={d.precioActual} step={1000} min={0} allowEmpty onChange={(v) => cambiar({ dropi: { precioActual: opcional(v) } })} />}
      </Campo>
      <details className="rounded-md border border-border">
        <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-ink">Más datos de Dropi</summary>
        <div className={cn(grupo, "border-t border-border p-3")}>
          <Campo campo="idDropi" label="ID de Dropi">
            {(i) => <input id={i} value={d.idDropi} maxLength={40} onChange={(e) => cambiar({ dropi: { idDropi: e.target.value } })} className={fieldClass} />}
          </Campo>
          <Campo campo="proveedor" label="Proveedor">
            {(i) => <input id={i} value={p.proveedor} maxLength={120} onChange={(e) => cambiar({ proveedor: e.target.value })} className={fieldClass} />}
          </Campo>
          <Campo campo="precioSugerido" label="Precio sugerido por Dropi">
            {(i) => <NumInput id={i} value={d.precioSugerido} step={1000} min={0} allowEmpty onChange={(v) => cambiar({ dropi: { precioSugerido: opcional(v) } })} />}
          </Campo>
          <Campo campo="linkDropi" label="Enlace" hint={enlaceOk ? undefined : <span className="text-neg">Debe empezar por https://</span>}>
            {(i) => (
              <input
                id={i}
                inputMode="url"
                aria-invalid={!enlaceOk}
                value={enlace}
                maxLength={500}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setEnlace(v);
                  if (v === "" || /^https?:\/\//i.test(v)) cambiar({ linkDropi: v });
                }}
                className={fieldClass}
              />
            )}
          </Campo>
          <Campo campo="revisadoEl" label="Fecha en que revisaste estos datos">
            {(i) => <input id={i} type="date" value={d.revisadoEl} onChange={(e) => cambiar({ dropi: { revisadoEl: e.target.value } })} className={fieldClass} />}
          </Campo>
          <Campo campo="descripcion" label="Descripción del proveedor">
            {(i) => <textarea id={i} value={d.descripcion} maxLength={5000} onChange={(e) => cambiar({ dropi: { descripcion: e.target.value } })} className={area} />}
          </Campo>
          <Casilla checked={d.permisoContenido} onChange={(v) => cambiar({ dropi: { permisoContenido: v } })} hint="Necesario antes de editar o publicar su material.">
            Tengo permiso del proveedor para usar sus fotos y videos
          </Casilla>
        </div>
      </details>
    </div>
  );
}

/* ───────────── Oferta ───────────── */

function ConfigOferta({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const set = (c: Record<string, unknown>) => tienda.getState().configurar(nodo.id, c);
  const doc = useFlujo((s) => s.doc);
  const productos = useFlujo((s) => s.recursos.productos);
  const piezas = useMemo(() => {
    const ids = doc.conexiones.filter((c) => c.a === nodo.id).map((c) => doc.nodos.find((n) => n.id === c.de)?.config.productoId);
    return productos.filter((p) => ids.includes(p.id));
  }, [doc, productos, nodo.id]);
  const cant = (nodo.config.cantidades ?? {}) as Record<string, number>;
  const rol = String(nodo.config.rol);
  return (
    <div className={grupo}>
      <Campo campo="rol" label="Tipo de oferta" hint={rol === "upsell" || rol === "downsell" ? "No se anuncia sola: solo se exige x3 del costo." : undefined}>
        {(i) => (
          <select id={i} value={rol} onChange={(e) => set({ rol: e.target.value })} className={fieldClass}>
            {ROLES_OFERTA.map((r) => (
              <option key={r} value={r}>
                {ROL_NOMBRE[r]}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo campo="nombre" label="Nombre de la oferta" hint="Si lo dejas vacío, se arma con los productos.">
        {(i) => <input id={i} value={String(nodo.config.nombre ?? "")} maxLength={80} onChange={(e) => set({ nombre: e.target.value })} className={fieldClass} />}
      </Campo>
      <div data-campo="cantidades">
        <p className="mb-1 text-sm font-medium text-ink">Cantidades</p>
        {piezas.length ? (
          <ul className="space-y-2">
            {piezas.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 text-sm text-ink">{p.nombre}</span>
                <NumInput aria-label={`Cantidad de ${p.nombre}`} value={cant[p.id] ?? 1} min={1} max={99} onChange={(v) => v !== "" && set({ cantidades: { ...cant, [p.id]: Math.min(99, Math.max(1, v)) } })} className="w-24 shrink-0" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-2">Conecta bloques «Proveedor Dropi» y elige su producto.</p>
        )}
      </div>
      {piezas.length > 1 && (
        <Campo campo="envio" label="¿Todas las piezas salen en un solo envío?" hint="Confírmalo en Dropi: dos envíos pagan dos fletes.">
          {(i) => (
            <select id={i} value={String(nodo.config.envio)} onChange={(e) => set({ envio: e.target.value })} className={fieldClass}>
              <option value="no_se">Todavía no sé</option>
              <option value="uno">Sí, un solo envío</option>
              <option value="varios">No, salen en varios envíos</option>
            </select>
          )}
        </Campo>
      )}
    </div>
  );
}

/* ───────────── Precio ───────────── */

function ConfigPrecio({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const set = (c: Record<string, unknown>) => tienda.getState().configurar(nodo.id, c);
  const doc = useFlujo((s) => s.doc);
  const marcas = useFlujo((s) => s.recursos.marcas);
  const marca = useMemo(() => {
    const de = doc.conexiones.find((c) => c.a === nodo.id && c.entrada === "marca")?.de;
    return marcas.find((m) => m.id === doc.nodos.find((n) => n.id === de)?.config.marcaId) ?? null;
  }, [doc, marcas, nodo.id]);
  const propios = (nodo.config.parametros ?? {}) as Record<string, number>;
  const valores = useMemo(() => {
    try {
      return parametrosDe(nodo, marca?.datos.parametros ?? null).p;
    } catch {
      return { ...(marca?.datos.parametros ?? PARAMETROS_BASE), ...propios };
    }
  }, [nodo, marca, propios]);
  const elegido = typeof nodo.config.precioElegido === "number" ? nodo.config.precioElegido : null;
  return (
    <div className={grupo}>
      <Campo campo="precioElegido" label="Precio que quieres cobrar" hint="Vacío: se usa el sugerido por la fórmula. Si escribes otro, se revisa con las mismas reglas.">
        {(i) => <NumInput id={i} value={elegido} step={1000} min={0} allowEmpty placeholder="Sugerido" onChange={(v) => set({ precioElegido: opcional(v) })} />}
      </Campo>
      <Casilla checked={nodo.config.sinPauta === true} onChange={(v) => set({ sinPauta: v })} hint="Para complementos que se ofrecen con otro pedido: solo se exige x3 del costo.">
        Este producto no se anuncia solo
      </Casilla>
      <section className="space-y-3 rounded-md border border-border p-3">
        <h4 className={titulo}>Supuestos</h4>
        <p className="text-xs text-muted">{marca ? `Vienen de ${marca.datos.nombre}, versión ${marca.version}.` : "Sin marca conectada: son los supuestos iniciales."} Lo que cambies aquí aplica solo a este bloque.</p>
        <Supuestos
          valores={valores}
          propios={propios}
          onChange={(k, v) => {
            const { [k]: _, ...resto } = propios;
            set({ parametros: v === null ? resto : { ...resto, [k]: v } });
          }}
        />
        <p className="text-xs text-muted">
          Regla: el precio más alto entre 3 veces el costo y el que cubre flete, comisión, pauta y devoluciones dejando {pct(valores.margenMin)}. Se redondea hacia arriba a {dinero(9900)}, {dinero(19900)}…
        </p>
      </section>
    </div>
  );
}

/* ───────────── Control ───────────── */

function ConfigAprobacion({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  return (
    <div className={grupo}>
      <Campo campo="mensaje" label="Recordatorio para decidir" hint="Se muestra junto a los botones de aprobar y rechazar.">
        {(i) => <textarea id={i} value={String(nodo.config.mensaje ?? "")} maxLength={500} onChange={(e) => tienda.getState().configurar(nodo.id, { mensaje: e.target.value })} className={area} />}
      </Campo>
      <p className="text-sm text-ink-2">La aprobación vale solo para lo que viste. Si cambia el costo, el precio o cualquier cosa anterior, se vuelve a pedir.</p>
    </div>
  );
}

function ConfigManual({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const set = (c: Record<string, unknown>) => tienda.getState().configurar(nodo.id, c);
  return (
    <div className={grupo}>
      <Campo campo="titulo" label="Título">
        {(i) => <input id={i} value={String(nodo.config.titulo ?? "")} maxLength={120} onChange={(e) => set({ titulo: e.target.value })} className={fieldClass} />}
      </Campo>
      <Campo campo="texto" label="Resultado" hint="Pega el texto que hiciste fuera de la app.">
        {(i) => <textarea id={i} value={String(nodo.config.texto ?? "")} maxLength={20000} onChange={(e) => set({ texto: e.target.value })} className={cn(area, "min-h-40")} />}
      </Campo>
      <Campo campo="enlace" label="Enlace" hint="Opcional. Debe empezar por https://">
        {(i) => <input id={i} inputMode="url" value={String(nodo.config.enlace ?? "")} maxLength={500} onChange={(e) => set({ enlace: e.target.value.trim() })} className={fieldClass} />}
      </Campo>
    </div>
  );
}

function ConfigCondicion({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const set = (c: Record<string, unknown>) => tienda.getState().configurar(nodo.id, c);
  return (
    <div className={grupo}>
      <Campo campo="campo" label="Si">
        {(i) => (
          <select id={i} value={String(nodo.config.campo)} onChange={(e) => set({ campo: e.target.value })} className={fieldClass}>
            {CAMPOS_CONDICION.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo campo="operador" label="Comparación">
        {(i) => (
          <select id={i} value={String(nodo.config.operador)} onChange={(e) => set({ operador: e.target.value })} className={fieldClass}>
            {OPERADORES.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo campo="valor" label="Valor" hint="Los porcentajes se escriben como 20, no 0,2.">
        {(i) => <NumInput id={i} value={nodo.config.valor as number | null} step={0.1} allowEmpty onChange={(v) => set({ valor: opcional(v) })} />}
      </Campo>
      <p className="text-sm text-ink-2">Si se cumple, el flujo sigue por «Sí». Si no, por «No».</p>
    </div>
  );
}

/* ───────────── Conexiones y acciones ───────────── */

/** Conectar sin arrastrar: para teclado, lector de pantalla y celular. */
function Conexiones({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const doc = useFlujo((s) => s.doc);
  const b = bloque(nodo.tipo);
  if (!b) return null;
  const nombre = (id: string) => doc.nodos.find((n) => n.id === id)?.nombre ?? "";
  const fila = (id: string, texto: string) => (
    <li key={id} className="flex items-center justify-between gap-2 rounded-md bg-surface-2 py-1 pr-1 pl-3 text-sm text-ink">
      <span className="min-w-0">{texto}</span>
      <button type="button" onClick={() => tienda.getState().eliminar([], [id])} aria-label={`Quitar conexión: ${texto}`} className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-3">
        <Link2Off aria-hidden className="size-4" />
      </button>
    </li>
  );
  const entrantes = b.entradas.map((p) => {
    const opciones = doc.nodos.flatMap((n) => (bloque(n.tipo)?.salidas ?? []).filter((s) => porQueNoConecta(doc, { de: n.id, salida: s.id, a: nodo.id, entrada: p.id }) === null).map((s) => ({ n, s })));
    return { p, opciones, cs: doc.conexiones.filter((c) => c.a === nodo.id && c.entrada === p.id) };
  });
  const salientes = doc.conexiones.filter((c) => c.de === nodo.id);
  if (!entrantes.length && !salientes.length) return null;
  return (
    <section className="space-y-3 border-t border-border pt-4" aria-label="Conexiones">
      <h3 className={titulo}>Conexiones</h3>
      {entrantes.map(({ p, opciones, cs }) => (
        <div key={p.id} className="space-y-1.5">
          <p className="text-xs text-muted">
            Recibe: {p.nombre}
            {p.requerida ? "" : " (opcional)"}
          </p>
          {cs.length > 0 && <ul className="space-y-1">{cs.map((c) => fila(c.id, nombre(c.de)))}</ul>}
          {opciones.length > 0 && (
            <select
              aria-label={`Conectar ${p.nombre} con`}
              value=""
              onChange={(e) => {
                const [de, salida] = e.target.value.split("|");
                tienda.getState().conectar({ de: de!, salida: salida!, a: nodo.id, entrada: p.id });
              }}
              className={cn(fieldClass, "text-sm")}
            >
              <option value="">Conectar con…</option>
              {opciones.map(({ n, s }) => (
                <option key={`${n.id}|${s.id}`} value={`${n.id}|${s.id}`}>
                  {n.nombre}
                  {bloque(n.tipo)!.salidas.length > 1 ? ` (${s.nombre})` : ""}
                </option>
              ))}
            </select>
          )}
        </div>
      ))}
      {salientes.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted">Entrega a</p>
          <ul className="space-y-1">{salientes.map((c) => fila(c.id, nombre(c.a)))}</ul>
        </div>
      )}
    </section>
  );
}

const FORMULARIOS: Record<string, (p: { nodo: Nodo }) => ReactNode> = {
  marca: ConfigMarca,
  proveedor: ConfigProveedor,
  oferta: ConfigOferta,
  precio: ConfigPrecio,
  aprobacion: ConfigAprobacion,
  manual: ConfigManual,
  condicion: ConfigCondicion,
};

export function Configurar({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const campo = useFlujo((s) => s.campo);
  const b = bloque(nodo.tipo);
  const Form = FORMULARIOS[nodo.tipo];

  useEffect(() => {
    if (!campo) return;
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-panel] [data-campo="${CSS.escape(campo)}"]`);
      for (let d = el?.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
      const foco = el?.querySelector<HTMLElement>("input, select, textarea, button");
      foco?.scrollIntoView({ block: "center" });
      foco?.focus();
    }, 60);
    return () => clearTimeout(t);
  }, [campo, nodo.id]);

  return (
    <div className="space-y-5">
      {Form ? (
        <Form key={nodo.id} nodo={nodo} />
      ) : (
        <ToneAlert tone="b" title="Aún no disponible">
          Este bloque llega en la Fase {b?.llega}. {b?.que} Mientras tanto puedes hacerlo por fuera y pegar el resultado en un bloque «Entrada manual».
        </ToneAlert>
      )}
      <Conexiones nodo={nodo} />
      <section className="space-y-3 border-t border-border pt-4" aria-label="Este bloque">
        <LabeledField label="Nombre del bloque">{(i) => <input id={i} value={nodo.nombre} maxLength={80} onChange={(e) => tienda.getState().editarNodo(nodo.id, { nombre: e.target.value })} className={fieldClass} />}</LabeledField>
        {b?.ejecutar && (
          <Casilla checked={!nodo.desactivado} onChange={(v) => tienda.getState().editarNodo(nodo.id, { desactivado: !v })} hint="Apagado no se ejecuta y detiene lo que depende de él.">
            Bloque activo
          </Casilla>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => tienda.getState().duplicar([nodo.id])}>
            <Copy aria-hidden className="size-4" /> Duplicar
          </Button>
          <Button variant="secondary" size="sm" onClick={() => tienda.getState().eliminar([nodo.id])}>
            <Trash2 aria-hidden className="size-4" /> Eliminar
          </Button>
        </div>
      </section>
    </div>
  );
}

