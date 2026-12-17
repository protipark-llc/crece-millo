"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type FinalConnectionState,
  type Node,
  type NodeProps,
  type OnNodesChange,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { ChevronsUpDown, Play } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { FASES, bloque, disponible, type Fase } from "@/lib/flujos/bloques";
import { estadoVisual, porQueNoConecta } from "@/lib/flujos/motor";
import { resumenDe, useBloque } from "./bloque-datos";
import { ARRASTRE } from "./biblioteca";
import { COLOR_FASE, ChipEstado, ChipInsignia, ESTADOS, IconoBloque } from "./estado";
import { mundoVisible, useFlujo, useTienda } from "./store";

const ANCHO = 250;

type NodoBloque = Node<{ nombre: string }, "bloque">;
type NodoFase = Node<{ fase: Fase; ids: string[]; abrir: (f: Fase) => void }, "fase">;
type NodoLienzo = NodoBloque | NodoFase;

const Bloque = memo(function Bloque({ id, selected }: NodeProps<NodoBloque>) {
  const { estado, salida, nodo } = useBloque(id);
  const ocupado = useFlujo((s) => !!s.corrida);
  const tienda = useTienda();
  if (!nodo) return null;
  const b = bloque(nodo.tipo);
  if (!b) return null;
  const fila = (i: number, n: number) => ({ top: `${((i + 1) / (n + 1)) * 100}%` });
  return (
    <div
      className={cn("relative overflow-visible rounded-lg border-2 bg-surface shadow-sm", ESTADOS[estado].borde, selected && "ring-2 ring-focus ring-offset-2 ring-offset-bg", (estado === "desactivado" || estado === "no_disponible") && "bg-surface-2")}
      style={{ width: ANCHO }}
    >
      {b.entradas.map((p, i) => (
        <Handle key={p.id} type="target" id={p.id} position={Position.Left} style={fila(i, b.entradas.length)} role="img" title={`Entrada: ${p.nombre}`} aria-label={`Entrada ${p.nombre} de ${nodo.nombre}`} />
      ))}
      <div aria-hidden className="h-1.5 rounded-t-[9px]" style={{ background: COLOR_FASE[b.fase] }} />
      <div className="px-3.5 pt-2.5 pb-3">
        <div className="flex items-start gap-2">
          <IconoBloque tipo={nodo.tipo} className="mt-0.5 size-5 shrink-0 text-ink-2" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{nodo.nombre}</p>
            <p className="truncate text-xs text-muted">
              {b.fase}
              {nodo.nombre !== b.nombre && ` · ${b.nombre}`}
            </p>
          </div>
          {b.ejecutar && !nodo.desactivado && (
            <button
              type="button"
              tabIndex={-1}
              disabled={ocupado}
              onClick={(e) => {
                e.stopPropagation();
                void tienda.getState().play("nodo", id);
              }}
              aria-label={`Play de ${nodo.nombre}`}
              title="Play de este bloque"
              className="nodrag -mt-1 -mr-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink hover:bg-surface-2 disabled:text-muted"
            >
              <Play aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <p className={cn("mt-2 line-clamp-2 min-h-10 text-sm tabular", salida && estado !== "no_disponible" ? "text-ink" : "text-muted", estado === "desactualizado" && "text-muted line-through decoration-1")}>
          {resumenDe(nodo.tipo, estado, salida?.resumen)}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <ChipEstado estado={estado} />
          {salida && estado === "listo" ? <ChipInsignia insignia={salida.insignia} /> : b.conexion && <ChipInsignia insignia={b.conexion === "Manual" ? "Dato del proveedor" : "No conectado"} />}
        </div>
      </div>
      {b.salidas.map((p, i) => (
        <Handle key={p.id} type="source" id={p.id} position={Position.Right} style={fila(i, b.salidas.length)} role="img" title={`Salida: ${p.nombre}`} aria-label={`Salida ${p.nombre} de ${nodo.nombre}`}>
          {b.salidas.length > 1 && <span className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 rounded-sm bg-surface px-1 text-xs font-semibold text-ink-2">{p.nombre}</span>}
        </Handle>
      ))}
    </div>
  );
});

/** Fase plegada: resume sus bloques en uno solo. */
const FasePlegada = memo(function FasePlegada({ data }: NodeProps<NodoFase>) {
  const ids = data.ids.join();
  const cuenta = useFlujo((s) => {
    const m = mundoVisible(s);
    const c = new Map<string, number>();
    for (const id of ids.split(",")) {
      const e = ESTADOS[estadoVisual(m, id, s.corrida?.ids)].nombre;
      c.set(e, (c.get(e) ?? 0) + 1);
    }
    return [...c].map(([k, n]) => `${n} ${k.toLowerCase()}`).join(" · ");
  });
  return (
    <div className="relative rounded-lg border-2 border-dashed border-border-strong bg-surface px-3.5 py-3 shadow-sm" style={{ width: ANCHO }}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="flex items-center gap-2">
        <span aria-hidden className="size-3 rounded-full" style={{ background: COLOR_FASE[data.fase] }} />
        <p className="flex-1 text-sm font-semibold text-ink">Fase {data.fase}</p>
        <button type="button" onClick={() => data.abrir(data.fase)} aria-label={`Desplegar fase ${data.fase}`} title="Desplegar" className="nodrag inline-flex size-9 items-center justify-center rounded-md hover:bg-surface-2">
          <ChevronsUpDown aria-hidden className="size-4" />
        </button>
      </div>
      <p className="mt-1 text-xs text-ink-2">{cuenta}</p>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
});

const TIPOS = { bloque: Bloque, fase: FasePlegada };
const ETIQUETAS = {
  "node.a11yDescription.default": "Presiona Enter para seleccionar el bloque, las flechas para moverlo, Espacio para correrlo y Suprimir para quitarlo.",
  "node.a11yDescription.keyboardDisabled": "Presiona Enter para seleccionar el bloque y Suprimir para quitarlo.",
  "node.a11yDescription.ariaLiveMessage": ({ x, y }: { direction: string; x: number; y: number }) => `Bloque movido. Posición: ${x}, ${y}.`,
  "edge.a11yDescription.default": "Presiona Enter para seleccionar la conexión y Suprimir para quitarla.",
  "controls.ariaLabel": "Controles del lienzo",
  "controls.zoomIn.ariaLabel": "Acercar",
  "controls.zoomOut.ariaLabel": "Alejar",
  "controls.fitView.ariaLabel": "Ver todo el flujo",
  "controls.interactive.ariaLabel": "Bloquear o desbloquear el lienzo",
  "minimap.ariaLabel": "Minimapa del flujo",
  "handle.ariaLabel": "Punto de conexión",
};

export function Lienzo({ plegadas, abrirFase, marcados }: { plegadas: ReadonlySet<Fase>; abrirFase: (f: Fase) => void; marcados: React.MutableRefObject<string[]> }) {
  const tienda = useTienda();
  const doc = useFlujo((s) => s.doc);
  const sel = useFlujo((s) => s.sel);
  const corriendo = useFlujo((s) => s.corrida?.ids);
  const mundo = useFlujo(mundoVisibleEstable);
  const { screenToFlowPosition, getViewport, setViewport, fitView } = useReactFlow();
  const [nodos, setNodos] = useState<NodoLienzo[]>([]);
  const caja = useRef<HTMLDivElement>(null);

  /** Bloque → grupo que lo contiene, si su fase está plegada. */
  const grupo = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of doc.nodos) {
      const f = bloque(n.tipo)?.fase;
      if (f && plegadas.has(f)) m.set(n.id, `fase:${f}`);
    }
    return m;
  }, [doc, plegadas]);

  useEffect(() => {
    setNodos((antes) => {
      const prev = new Map(antes.map((n) => [n.id, n]));
      const out: NodoLienzo[] = doc.nodos
        .filter((n) => !grupo.has(n.id))
        .map((n) => ({
          ...(prev.get(n.id) as NodoBloque | undefined),
          id: n.id,
          type: "bloque",
          position: { x: n.x, y: n.y },
          data: { nombre: n.nombre },
          ariaLabel: `Bloque ${n.nombre}`,
        }));
      for (const f of FASES) {
        const ids = doc.nodos.filter((n) => grupo.get(n.id) === `fase:${f}`);
        if (!ids.length) continue;
        const pos = { x: Math.min(...ids.map((n) => n.x)), y: Math.min(...ids.map((n) => n.y)) };
        out.push({ ...(prev.get(`fase:${f}`) as NodoFase | undefined), id: `fase:${f}`, type: "fase", position: pos, data: { fase: f, ids: ids.map((n) => n.id), abrir: abrirFase }, draggable: false, deletable: false, selectable: false, style: { pointerEvents: "all" }, ariaLabel: `Fase ${f} plegada` });
      }
      return out;
    });
  }, [doc, grupo, abrirFase]);

  // La selección que llega de fuera (guía, pasos) se refleja en el lienzo.
  useEffect(() => {
    setNodos((ns) => (sel === null || ns.find((n) => n.id === sel)?.selected ? ns : ns.map((n) => (n.selected === (n.id === sel) ? n : { ...n, selected: n.id === sel }))));
  }, [sel, doc]);

  const conexiones = useMemo<Edge[]>(() => {
    const vistas = new Set<string>();
    const out: Edge[] = [];
    for (const c of doc.conexiones) {
      const source = grupo.get(c.de) ?? c.de;
      const target = grupo.get(c.a) ?? c.a;
      const agrupada = source !== c.de || target !== c.a;
      if (source === target) continue;
      const id = agrupada ? `${source}-${target}` : c.id;
      if (vistas.has(id)) continue;
      vistas.add(id);
      const activa = !!corriendo?.has(c.a);
      const rama = mundo.resultados.get(c.de)?.salida.rama;
      out.push({
        id,
        source,
        target,
        sourceHandle: source === c.de ? c.salida : null,
        targetHandle: target === c.a ? c.entrada : null,
        animated: activa,
        className: activa ? "camino-activo" : undefined,
        style: rama && rama !== c.salida ? { strokeDasharray: "4 6", opacity: 0.5 } : undefined,
        deletable: !agrupada,
        focusable: !agrupada,
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: activa ? "var(--info)" : "var(--chart-axis)" },
        ariaLabel: `Conexión de ${doc.nodos.find((n) => n.id === c.de)?.nombre} a ${doc.nodos.find((n) => n.id === c.a)?.nombre}`,
      });
    }
    return out;
  }, [doc, grupo, corriendo, mundo]);
  const [edgeSel, setEdgeSel] = useState<string | null>(null);

  const alCambiar = useCallback<OnNodesChange<NodoLienzo>>(
    (cs) => {
      setNodos((ns) => cs.applyTo(ns));
      // Al soltar el bloque, o al moverlo con las flechas, la posición pasa al documento.
      const quietos = cs.getByType("position").filter((c) => c.position && !c.dragging && !c.id.startsWith("fase:"));
      if (quietos.length) tienda.getState().mover(quietos.map((c) => ({ id: c.id, ...c.position! })));
    },
    [tienda],
  );
  const alSeleccionar = useCallback(
    ({ nodes, edges }: { nodes: Node[]; edges: Edge[] }) => {
      marcados.current = nodes.map((n) => n.id);
      setEdgeSel(edges[0]?.id ?? null);
      if (nodes.length === 1) tienda.getState().seleccionar(nodes[0]!.id);
    },
    [tienda, marcados],
  );
  const propuesta = (c: { source: string | null; target: string | null; sourceHandle?: string | null; targetHandle?: string | null }) => ({ de: c.source ?? "", salida: c.sourceHandle ?? "", a: c.target ?? "", entrada: c.targetHandle ?? "" });

  // Si el bloque elegido no se ve completo, la vista se corre solo lo necesario, sin cambiar el zoom.
  useEffect(() => {
    if (!sel) return;
    // El panel se abre en este mismo cambio: se mide cuando el lienzo ya tiene su ancho nuevo.
    const t = requestAnimationFrame(() => {
      const v = caja.current?.getBoundingClientRect();
      const r = caja.current?.querySelector(`[data-id="${CSS.escape(sel)}"]`)?.getBoundingClientRect();
      if (!v || !r) return;
      const aire = 24;
      const correr = (min: number, max: number, vmin: number, vmax: number) => (min < vmin + aire ? vmin + aire - min : max > vmax - aire ? Math.max(vmax - aire - max, vmin + aire - min) : 0);
      const dx = correr(r.left, r.right, v.left, v.right);
      const dy = correr(r.top, r.bottom, v.top, v.bottom);
      if (!dx && !dy) return;
      const p = getViewport();
      void setViewport({ x: p.x + dx, y: p.y + dy, zoom: p.zoom }, { duration: 250 });
    });
    return () => cancelAnimationFrame(t);
  }, [sel, getViewport, setViewport]);

  // Al abrir se encuadra lo que hoy se puede correr; lo demás sigue a la derecha y en el minimapa.
  const [encuadre] = useState(() => {
    const hoy = doc.nodos.filter((n) => disponible(n.tipo)).map((n) => ({ id: n.id }));
    return { padding: 0.15, maxZoom: 1, minZoom: 0.5, ...(hoy.length ? { nodes: hoy } : {}) };
  });

  const cantidad = doc.nodos.length;
  const previa = useRef(cantidad);
  useEffect(() => {
    // Al cargar una versión con otros bloques, se vuelve a encuadrar.
    if (Math.abs(previa.current - cantidad) > 1) requestAnimationFrame(() => void fitView({ padding: 0.15, maxZoom: 1 }));
    previa.current = cantidad;
  }, [cantidad, fitView]);

  return (
    <div
      ref={caja}
      className="lienzo h-full w-full"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(ARRASTRE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        const tipo = e.dataTransfer.getData(ARRASTRE);
        if (!tipo) return;
        e.preventDefault();
        const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        tienda.getState().agregar(tipo, { x: p.x - ANCHO / 2, y: p.y - 40 });
      }}
    >
      <ReactFlow<NodoLienzo, Edge>
        nodes={nodos}
        edges={edgeSel ? conexiones.map((e) => (e.id === edgeSel ? { ...e, selected: true } : e)) : conexiones}
        nodeTypes={TIPOS}
        onNodesChange={alCambiar}
        onEdgesChange={(cs) => {
          for (const c of cs) if (c.type === "select") setEdgeSel((s) => (c.selected ? c.id : s === c.id ? null : s));
        }}
        onSelectionChange={alSeleccionar}
        onPaneClick={() => tienda.getState().seleccionar(null)}
        onDelete={({ nodes, edges }) => tienda.getState().eliminar(nodes.map((n) => n.id), edges.map((e) => e.id))}
        onConnect={(c) => tienda.getState().conectar(propuesta(c))}
        isValidConnection={(c) => porQueNoConecta(tienda.getState().doc, propuesta(c)) === null}
        onConnectEnd={(_, st: FinalConnectionState) => {
          if (st.isValid !== false || !st.toNode || !st.fromNode || !st.fromHandle || !st.toHandle) return;
          const alDerecho = st.fromHandle.type === "source";
          const [s, t] = alDerecho ? [st.fromHandle, st.toHandle] : [st.toHandle, st.fromHandle];
          const no = porQueNoConecta(tienda.getState().doc, { de: s.nodeId, salida: s.id ?? "", a: t.nodeId, entrada: t.id ?? "" });
          if (no) tienda.getState().avisar(no, "warn");
        }}
        connectionRadius={36}
        deleteKeyCode={["Delete", "Backspace"]}
        panActivationKeyCode={null}
        multiSelectionKeyCode={["Control", "Meta", "Shift"]}
        selectionKeyCode="Shift"
        ariaLabelConfig={ETIQUETAS}
        fitView
        fitViewOptions={encuadre}
        minZoom={0.2}
        maxZoom={1.75}
      >
        <Background gap={24} size={1.5} />
        <Controls showInteractive={false} className="overflow-hidden rounded-md border border-border bg-surface shadow-md [&_button]:!size-9 [&_button]:!border-border [&_button]:!bg-surface [&_button]:!fill-ink [&_button:hover]:!bg-surface-2" />
        <MiniMap pannable zoomable className="!hidden overflow-hidden rounded-md border border-border xl:!block" nodeColor={(n) => (n.type === "bloque" ? COLOR_FASE[bloque(doc.nodos.find((x) => x.id === n.id)?.tipo ?? "")?.fase ?? "Control"] : "var(--surface-3)")} style={{ width: 170, height: 110 }} />
      </ReactFlow>
    </div>
  );
}

/** Referencia estable para los selectores: solo cambia cuando cambia el mundo o la simulación. */
const cache = new WeakMap<object, ReturnType<typeof mundoVisible>>();
function mundoVisibleEstable(s: Parameters<typeof mundoVisible>[0]) {
  if (!s.simulacion) return s.mundo;
  let m = cache.get(s.simulacion);
  if (!m) cache.set(s.simulacion, (m = mundoVisible(s)));
  return m;
}
