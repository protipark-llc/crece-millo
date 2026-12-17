"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Check, Copy, Download, Play, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button, buttonClass } from "@/components/ui/primitives";
import { ToneAlert, downloadText, fieldClass } from "@/components/copiloto/ui";
import { historialAction } from "@/app/(app)/comunidad/emprendedores/flujos/actions";
import { ROL_NOMBRE, bloque, describir } from "@/lib/flujos/bloques";
import { dinero, pct, veces } from "@/lib/flujos/formato";
import { correrNodo, estadoVisual } from "@/lib/flujos/motor";
import type { Datos, Nodo, Paso, Salida } from "@/lib/flujos/tipos";
import type { PasoHistorial } from "@/server/services/flujos";
import { Configurar } from "./configurar";
import { ChipEstado, ChipInsignia, ESTADOS, IconoBloque } from "./estado";
import { mundoVisible, useFlujo, useTienda, type Pestana } from "./store";

const PESTANAS: { id: Pestana; nombre: string }[] = [
  { id: "configurar", nombre: "Configurar" },
  { id: "resultado", nombre: "Resultado" },
  { id: "pasos", nombre: "Siguientes pasos" },
  { id: "historial", nombre: "Historial" },
];
const fecha = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/* ───────────── Resultado ───────────── */

type Fila = [etiqueta: string, valor: string];

function filas(d: Datos): Fila[] {
  switch (d.clase) {
    case "marca":
      return [
        ["Marca", d.nombre],
        ["Versión", String(d.version)],
        ["Garantía prometida", d.garantiaDias === null ? "Sin definir" : `${d.garantiaDias} días`],
      ];
    case "producto":
      return [
        ["Producto", d.nombre],
        ["Costo", dinero(d.costo)],
        ["Existencias", d.stock > 0 ? d.stock.toLocaleString("es-CO") : "Sin confirmar"],
        ["Bodega", d.bodega || "Sin registrar"],
        ["Garantía del proveedor", d.garantiaDias === null ? "Sin registrar" : `${d.garantiaDias} días`],
        ["Precio al que se vende hoy", d.precioActual === null ? "Sin registrar" : dinero(d.precioActual)],
      ];
    case "oferta":
      return [
        ["Oferta", d.nombre],
        ["Tipo", ROL_NOMBRE[d.rol]],
        ...d.lineas.map((l): Fila => [`${l.nombre} × ${l.cantidad}`, dinero(l.costo * l.cantidad)]),
        ["Costo total", dinero(d.costo)],
        ["Comprado suelto", d.sumaActual === null ? "Falta el precio de alguna pieza" : dinero(d.sumaActual)],
        ["Se pueden armar", String(d.stock)],
        ["Envíos", `${d.envios}${d.envioConfirmado ? "" : " (sin confirmar)"}`],
      ];
    case "precio":
      return [
        ["Producto", d.nombre],
        ["Costo", dinero(d.costo)],
        ["Precio", dinero(d.precio)],
        ["Precio sugerido", dinero(d.sugerido)],
        ["Veces el costo", veces(d.veces)],
        ...(d.sinPauta
          ? []
          : ([
              ["Valor que queda", `${dinero(d.queda)} (${pct(d.quedaPct)})`],
              ["Pauta máxima por pedido", dinero(d.cpaMax)],
              ["Punto de equilibrio", dinero(d.equilibrio)],
            ] as Fila[])),
        ...(d.ahorro !== null && d.ahorro > 0 ? ([["Ahorro frente a comprar suelto", pct(d.ahorro)]] as Fila[]) : []),
      ];
    case "manual":
      return [...(d.titulo ? ([["Título", d.titulo]] as Fila[]) : []), ...(d.texto ? ([["Texto", d.texto]] as Fila[]) : []), ...(d.enlace ? ([["Enlace", d.enlace]] as Fila[]) : [])];
  }
}

export function comoTexto(nombre: string, s: Salida): string {
  const lista = (t: string, xs: string[]) => (xs.length ? [``, `${t}:`, ...xs.map((x) => `- ${x}`)] : []);
  return [nombre, s.resumen, ...(s.datos ? ["", ...filas(s.datos).map(([k, v]) => `${k}: ${v}`)] : []), ...lista("Riesgos", s.riesgos), ...lista("Supuestos", s.supuestos), ...lista("Falta", s.faltantes)].join("\n");
}
/** CSV con «;» (Excel en español). Se neutralizan las celdas que Excel leería como fórmula. */
const celda = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
const comoCsv = (s: Salida) => [["Dato", "Valor"], ["Resumen", s.resumen], ...(s.datos ? filas(s.datos) : []), ...s.riesgos.map((r) => ["Riesgo", r]), ...s.supuestos.map((r) => ["Supuesto", r])].map((f) => f.map((c) => celda(c!)).join(";")).join("\r\n");

function Tabla({ datos }: { datos: Fila[] }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {datos.map(([k, v], i) => (
        <div key={i} className="flex justify-between gap-4 py-2">
          <dt className="text-ink-2">{k}</dt>
          <dd className="min-w-0 text-right font-medium break-words text-ink tabular">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function VistaPrecio({ d }: { d: Extract<Datos, { clase: "precio" }> }) {
  const g = d.desglose;
  const partes: [string, number][] = [
    ["Producto", g.producto],
    ["Flete", g.flete],
    ["Comisión de recaudo", g.comision],
    ...(d.sinPauta
      ? []
      : ([
          ["Pauta por pedido entregado", g.pauta],
          ["Devoluciones de otros pedidos", g.devoluciones],
        ] as [string, number][])),
  ];
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-ink-2">{d.precio === d.sugerido ? "Precio sugerido" : "Precio que elegiste"}</p>
        <p className="t-display text-ink">{dinero(d.precio)}</p>
        <p className="mt-1 text-sm text-ink-2 tabular">
          {veces(d.veces)} el costo
          {!d.sinPauta && (
            <>
              {" · "}
              <strong className={d.queda > 0 ? "text-pos" : "text-neg"}>
                {d.queda >= 0 ? "te quedan" : "pierdes"} {dinero(Math.abs(d.queda))}
              </strong>{" "}
              ({pct(d.quedaPct)})
            </>
          )}
        </p>
        {d.precio !== d.sugerido && <p className="mt-1 text-sm text-ink-2">La fórmula sugiere {dinero(d.sugerido)}.</p>}
      </div>
      {!d.sinPauta && (
        <>
          <section aria-label="Desglose">
            <h4 className="text-sm font-semibold text-ink">En qué se va cada pedido entregado</h4>
            <Tabla datos={[...partes.map(([k, v]): Fila => [k, dinero(v)]), ["Valor que queda", dinero(d.queda)]]} />
          </section>
          <Tabla
            datos={[
              ["Pauta máxima por pedido para no perder", dinero(d.cpaMax)],
              ["Por debajo de este precio pierdes", dinero(d.equilibrio)],
              ...(d.ahorro !== null && d.ahorro > 0 ? ([["Ahorro frente a comprar suelto", pct(d.ahorro)]] as Fila[]) : []),
              ["Código de 10 %", d.codigo10.motivo],
            ]}
          />
          <section aria-label="Escenarios">
            <h4 className="text-sm font-semibold text-ink">Si las cosas cambian</h4>
            <p className="text-xs text-muted">Son supuestos, no pronósticos.</p>
            <ul className="mt-2 space-y-2">
              {d.escenarios.map((e) => (
                <li key={e.id} className="flex items-baseline justify-between gap-3 rounded-md bg-surface-2 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{e.nombre}</span>
                    <span className="block text-xs text-ink-2 tabular">{e.supuesto}</span>
                  </span>
                  <span className={cn("shrink-0 font-semibold tabular", e.queda > 0 ? "text-pos" : "text-neg")}>
                    {e.queda < 0 && "Pierdes "}
                    {dinero(Math.abs(e.queda))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function Lista({ titulo, items, aviso }: { titulo: string; items: string[]; aviso?: boolean }) {
  if (!items.length) return null;
  return (
    <section aria-label={titulo}>
      <h4 className="text-sm font-semibold text-ink">{titulo}</h4>
      <ul className="mt-1 space-y-1.5 text-sm text-ink-2">
        {items.map((x) => (
          <li key={x} className="flex gap-2">
            {aviso ? <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" /> : <span aria-hidden>·</span>}
            <span className="min-w-0 break-words">{x}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Lo que se va a aprobar y los botones para decidir. */
function Decidir({ nodo }: { nodo: Nodo }) {
  const tienda = useTienda();
  const mundo = useFlujo((s) => s.mundo);
  const simulando = useFlujo((s) => !!s.simulacion);
  const [nota, setNota] = useState("");
  const [guardar, setGuardar] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const i = correrNodo(mundo, nodo.id);
  if (simulando) return <ToneAlert tone="b">En la simulación se da por aprobado. Cierra la simulación y dale Play para decidir de verdad.</ToneAlert>;
  if (!i.corrio) return <ToneAlert tone="b">{i.motivo}</ToneAlert>;
  const d = Object.values(i.entradas).flat()[0];
  if (!d) return <ToneAlert tone="a">Conecta este bloque con lo que quieres aprobar.</ToneAlert>;
  const decision = [...mundo.aprobaciones].reverse().find((a) => a.nodoId === nodo.id && a.huella === mundo.huellas.get(nodo.id));
  const esPrecio = d.clase === "precio" && !!d.productoId;
  const decidir = async (x: "aprobada" | "rechazada") => {
    setOcupado(true);
    await tienda.getState().decidir(nodo.id, x, nota.trim(), x === "aprobada" && esPrecio && guardar);
    setOcupado(false);
    setNota("");
  };
  return (
    <section aria-label="Tu decisión" className="space-y-4 rounded-lg border-2 border-warn bg-surface p-4">
      <div>
        <h4 className="text-sm font-semibold text-ink">{decision?.decision === "aprobada" ? "Ya lo aprobaste" : "¿Apruebas esto?"}</h4>
        <p className="mt-1 text-ink">{describir(d)}</p>
        {typeof nodo.config.mensaje === "string" && nodo.config.mensaje.trim() && <p className="mt-2 text-sm whitespace-pre-wrap text-ink-2">{nodo.config.mensaje}</p>}
      </div>
      <Tabla datos={filas(d)} />
      {decision?.decision !== "aprobada" && (
        <>
          {esPrecio && (
            <label className="flex items-start gap-3 text-sm text-ink">
              <input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
              <span>
                Guardar {dinero(d.precio)} como precio en la ficha del Co-Piloto
                <span className="block text-xs text-muted">No publica nada en tu tienda.</span>
              </span>
            </label>
          )}
          <label className="block text-sm font-medium text-ink">
            Nota (opcional)
            <input value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} className={cn(fieldClass, "mt-1 font-normal")} />
          </label>
        </>
      )}
      <div className="flex gap-2">
        {decision?.decision !== "aprobada" && (
          <Button onClick={() => void decidir("aprobada")} disabled={ocupado} aria-busy={ocupado} className="flex-1">
            <Check aria-hidden className="size-4" /> Aprobar
          </Button>
        )}
        {decision?.decision !== "rechazada" && (
          <Button variant="secondary" onClick={() => void decidir("rechazada")} disabled={ocupado} className="flex-1">
            <X aria-hidden className="size-4" /> {decision ? "Cambiar a rechazado" : "Rechazar"}
          </Button>
        )}
      </div>
    </section>
  );
}

function Resultado({ nodo, salida }: { nodo: Nodo; salida: Salida | null }) {
  const avisar = useFlujo((s) => s.avisar);
  const estado = useFlujo((s) => estadoVisual(mundoVisible(s), nodo.id, s.corrida?.ids));
  if (!salida)
    return (
      <div className="space-y-4">
        {nodo.tipo === "aprobacion" ? <Decidir nodo={nodo} /> : <p className="text-sm text-ink-2">{estado === "no_disponible" ? "Este bloque todavía no existe, así que no tiene resultado." : "Todavía no hay resultado. Dale Play a este bloque."}</p>}
      </div>
    );
  const d = salida.datos;
  return (
    <div className="space-y-5">
      {estado === "desactualizado" && (
        <p className="flex gap-2 rounded-lg bg-stale-soft px-3.5 py-3 text-sm text-stale">
          <ESTADOS.desactualizado.icono aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>Algo cambió después de este resultado. Vuelve a correrlo antes de usarlo.</span>
        </p>
      )}
      {nodo.tipo === "aprobacion" && <Decidir nodo={nodo} />}
      <div className="flex flex-wrap items-center gap-2">
        <ChipInsignia insignia={salida.insignia} />
        <span className="text-xs text-muted">Confianza {salida.confianza}</span>
      </div>
      {nodo.tipo !== "aprobacion" && (d?.clase === "precio" && nodo.tipo === "precio" ? <VistaPrecio d={d} /> : <p className="font-medium text-ink">{salida.resumen}</p>)}
      {d && !(d.clase === "precio" && nodo.tipo === "precio") && nodo.tipo !== "aprobacion" && d.clase !== "manual" && <Tabla datos={filas(d)} />}
      {d?.clase === "manual" && (
        <div className="space-y-2 text-sm">
          {d.texto && <p className="rounded-md bg-surface-2 p-3 whitespace-pre-wrap text-ink">{d.texto}</p>}
          {d.enlace && (
            <a href={d.enlace} target="_blank" rel="noopener noreferrer" className="break-all text-ink underline">
              {d.enlace}
            </a>
          )}
        </div>
      )}
      <Lista titulo="Riesgos" items={salida.riesgos} aviso />
      <Lista titulo="Supuestos" items={salida.supuestos} />
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            navigator.clipboard.writeText(d?.clase === "manual" && d.texto ? d.texto : comoTexto(nodo.nombre, salida)).then(
              () => avisar("Resultado copiado.", "pos"),
              () => avisar("El navegador no dejó copiar. Usa «Exportar».", "warn"),
            )
          }
        >
          <Copy aria-hidden className="size-4" /> Copiar
        </Button>
        <Button variant="secondary" size="sm" onClick={() => downloadText(`${nodo.nombre.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "resultado"}.csv`, comoCsv(salida))}>
          <Download aria-hidden className="size-4" /> Exportar para Excel
        </Button>
      </div>
    </div>
  );
}

/* ───────────── Siguientes pasos ───────────── */

const PRIORIDAD = { alta: "bg-neg-soft text-neg", media: "bg-warn-soft text-warn", baja: "bg-surface-2 text-ink-2" } as const;

function Pasos({ nodo, salida }: { nodo: Nodo; salida: Salida | null }) {
  const tienda = useTienda();
  const ocupado = useFlujo((s) => !!s.corrida);
  const estado = useFlujo((s) => estadoVisual(mundoVisible(s), nodo.id, s.corrida?.ids));
  const b = bloque(nodo.tipo);
  const viejo = estado === "sin_ejecutar" || estado === "desactualizado";
  const pasos: Paso[] = viejo
    ? [{ titulo: estado === "sin_ejecutar" ? "Corre este bloque" : "Vuelve a correrlo: algo cambió antes", prioridad: "alta", responsable: "Tú", boton: "Play", accion: { tipo: "correr" } }]
    : (salida?.pasos ?? []);
  const hacer = (p: Paso) => {
    const s = tienda.getState();
    const a = p.accion;
    if (!a) return;
    if (a.tipo === "campo") s.seleccionar(nodo.id, "configurar", a.campo);
    else if (a.tipo === "config") {
      s.configurar(nodo.id, a.cambios);
      void s.play("nodo", nodo.id);
    } else if (a.tipo === "aprobar") s.setPestana("resultado");
    else if (a.tipo === "correr") void s.play("nodo", nodo.id);
    else window.open(a.href, "_blank", "noopener");
  };
  if (estado === "no_disponible") return <p className="text-sm text-ink-2">Este bloque llega en la Fase {b?.llega}. Si ya hiciste esto por fuera, pégalo en un bloque «Entrada manual».</p>;
  return (
    <div className="space-y-4">
      {b?.puerta && (
        <p className="text-sm text-ink-2">
          Para avanzar: <strong className="text-ink">{b.puerta}</strong>.
        </p>
      )}
      {pasos.length ? (
        <ol className="space-y-3">
          {pasos.map((p) => (
            <li key={p.titulo} className="rounded-lg border border-border p-3">
              <p className="text-sm font-medium text-ink">{p.titulo}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className={cn("inline-flex h-6 items-center rounded-sm px-2 font-semibold", PRIORIDAD[p.prioridad])}>Prioridad {p.prioridad}</span>
                <span className="text-muted">Responsable: {p.responsable}</span>
                {p.boton && (
                  <button type="button" disabled={ocupado} onClick={() => hacer(p)} className={buttonClass("secondary", "sm", "ml-auto")}>
                    {p.boton} <ArrowRight aria-hidden className="size-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="flex items-center gap-2 text-sm text-ink-2">
          <Check aria-hidden className="size-4 text-pos" /> No hay nada pendiente aquí.
        </p>
      )}
    </div>
  );
}

/* ───────────── Historial ───────────── */

const ALCANCES: Record<string, string> = { todo: "Play todo", desde: "Play desde un bloque", nodo: "Play del bloque", aprobacion: "Tu decisión" };

function diferencias(a: PasoHistorial, antes: PasoHistorial | undefined): string[] {
  if (!antes) return [];
  const plano = (p: PasoHistorial) => new Map<string, string>([...Object.values(p.entradas).flat().flatMap((d) => filas(d).map(([k, v]): Fila => [`Entrada · ${k}`, v])), ...(p.salida.datos ? filas(p.salida.datos) : [])]);
  const x = plano(antes);
  const y = plano(a);
  return [...new Set([...x.keys(), ...y.keys()])].filter((k) => x.get(k) !== y.get(k)).map((k) => `${k}: ${x.get(k) ?? "—"} → ${y.get(k) ?? "—"}`);
}

function Historial({ nodo, huella }: { nodo: Nodo; huella: string }) {
  const flujoId = useFlujo((s) => s.id);
  const [pasos, setPasos] = useState<PasoHistorial[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vivo = true;
    historialAction({ flujoId, nodoId: nodo.id }).then(
      (r) => {
        if (!vivo) return;
        if (r.ok) setPasos(r.data);
        else setError(r.error);
      },
      () => vivo && setError("No pudimos cargar el historial."),
    );
    return () => {
      vivo = false;
    };
  }, [flujoId, nodo.id, huella]);
  if (error) return <ToneAlert tone="r">{error}</ToneAlert>;
  if (!pasos) return <p className="text-sm text-muted">Cargando…</p>;
  if (!pasos.length) return <p className="text-sm text-ink-2">Este bloque no se ha ejecutado todavía.</p>;
  return (
    <ol className="space-y-3">
      {pasos.map((p, i) => {
        const dif = diferencias(p, pasos[i + 1]);
        return (
          <li key={p.id} className="space-y-2 rounded-lg border border-border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <time dateTime={p.fecha} className="font-medium text-ink">
                {fecha(p.fecha)}
              </time>
              <ChipEstado estado={p.estado} />
            </div>
            <p className="text-ink tabular">{p.salida.resumen}</p>
            <p className="text-xs text-muted">
              {ALCANCES[p.alcance]} · Versión {p.version} · {p.modelo ?? "Sin IA"} · Costo US$ {(p.costoMicroUsd / 1e6).toLocaleString("es-CO", { minimumFractionDigits: 2 })}
            </p>
            {dif.length > 0 && (
              <details>
                <summary className="cursor-pointer text-xs font-semibold text-ink-2">{dif.length === 1 ? "1 diferencia" : `${dif.length} diferencias`} con la anterior</summary>
                <ul className="mt-1 space-y-1 text-xs text-ink-2 tabular">
                  {dif.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ───────────── Panel ───────────── */

export function Panel({ cerrar }: { cerrar: () => void }) {
  const tienda = useTienda();
  const sel = useFlujo((s) => s.sel);
  const nodo = useFlujo((s) => s.doc.nodos.find((n) => n.id === s.sel));
  const pestana = useFlujo((s) => s.pestana);
  const ocupado = useFlujo((s) => !!s.corrida);
  const estado = useFlujo((s) => (s.sel ? estadoVisual(mundoVisible(s), s.sel, s.corrida?.ids) : "sin_ejecutar"));
  const resultado = useFlujo((s) => (s.sel ? mundoVisible(s).resultados.get(s.sel) : undefined));
  const tabs = useRef<HTMLDivElement>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    cuerpo.current?.scrollTo(0, 0);
  }, [sel, pestana]);
  if (!nodo) return null;
  const pendientes = estado === "listo" || estado === "faltan_datos" || estado === "bloqueado" || estado === "revision" || estado === "error" ? (resultado?.salida.pasos.length ?? 0) : 0;
  const mover = (e: React.KeyboardEvent) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const i = (PESTANAS.findIndex((p) => p.id === pestana) + dir + PESTANAS.length) % PESTANAS.length;
    tienda.getState().setPestana(PESTANAS[i]!.id);
    tabs.current?.querySelectorAll<HTMLElement>("[role=tab]")[i]?.focus();
  };
  return (
    <div data-panel className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-3 px-4 pt-4 pb-3">
        <IconoBloque tipo={nodo.tipo} className="mt-0.5 size-5 shrink-0 text-ink-2" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-[22px] font-semibold break-words text-ink">{nodo.nombre}</h2>
          <ChipEstado estado={estado} className="mt-1.5" />
        </div>
        {bloque(nodo.tipo)?.ejecutar && !nodo.desactivado && (
          <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => void tienda.getState().play("nodo", nodo.id)}>
            <Play aria-hidden className="size-4" /> Play
          </Button>
        )}
        <button type="button" onClick={cerrar} aria-label="Cerrar panel" className="-mt-1 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2">
          <X aria-hidden className="size-5" />
        </button>
      </header>
      <div ref={tabs} role="tablist" aria-label={`Detalle de ${nodo.nombre}`} onKeyDown={mover} className="flex shrink-0 overflow-x-auto border-b border-border px-2">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            id={`tab-${p.id}`}
            aria-selected={pestana === p.id}
            aria-controls="panel-flujo"
            tabIndex={pestana === p.id ? 0 : -1}
            onClick={() => tienda.getState().setPestana(p.id)}
            className={cn("-mb-px inline-flex h-11 shrink-0 items-center gap-1.5 border-b-[3px] px-2 text-sm font-medium", pestana === p.id ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink")}
          >
            {p.nombre}
            {p.id === "pasos" && pendientes > 0 && <span className="rounded-full bg-surface-3 px-1.5 text-xs text-ink tabular">{pendientes}</span>}
          </button>
        ))}
      </div>
      <div ref={cuerpo} id="panel-flujo" role="tabpanel" aria-labelledby={`tab-${pestana}`} tabIndex={0} className="min-h-0 flex-1 overflow-y-auto p-4">
        {pestana === "configurar" && <Configurar key={nodo.id} nodo={nodo} />}
        {pestana === "resultado" && <Resultado key={nodo.id} nodo={nodo} salida={resultado?.salida ?? null} />}
        {pestana === "pasos" && <Pasos nodo={nodo} salida={resultado?.salida ?? null} />}
        {pestana === "historial" && <Historial key={nodo.id} nodo={nodo} huella={`${resultado?.huella}:${resultado?.estado}:${ocupado}`} />}
      </div>
    </div>
  );
}
