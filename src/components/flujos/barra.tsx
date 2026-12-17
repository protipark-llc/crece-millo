"use client";

import { useId, useRef, useState } from "react";
import { AlertTriangle, Blocks, Check, ChevronDown, Compass, FlaskConical, History, Layers, Loader2, Network, Pause, Play, Redo2, Square, StepForward, Undo2 } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button, buttonClass } from "@/components/ui/primitives";
import { fieldClass } from "@/components/copiloto/ui";
import { versionesAction } from "@/app/(app)/comunidad/emprendedores/flujos/actions";
import { FASES, bloque, type Fase } from "@/lib/flujos/bloques";
import type { VersionFlujo } from "@/server/services/flujos";
import { useFlujo, useTienda } from "./store";

const icono = "inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-surface-2 disabled:text-muted disabled:opacity-60 disabled:hover:bg-transparent";

function Guardado() {
  const g = useFlujo((s) => s.guardado);
  const tienda = useTienda();
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted">
      {(g === "guardando" || g === "pendiente") && (
        <>
          <Loader2 aria-hidden className="size-3.5 motion-safe:animate-spin" /> Guardando…
        </>
      )}
      {g === "guardado" && (
        <>
          <Check aria-hidden className="size-3.5 text-pos" /> Guardado
        </>
      )}
      {g === "error" && (
        <>
          <AlertTriangle aria-hidden className="size-3.5 text-neg" /> <span className="text-neg">Sin guardar</span>
          <button type="button" onClick={() => void tienda.getState().guardarAhora()} className="font-semibold text-ink underline">
            Reintentar
          </button>
        </>
      )}
    </span>
  );
}

/** Marca y producto del flujo completo, sin entrar a cada bloque. */
function Selectores() {
  const tienda = useTienda();
  const doc = useFlujo((s) => s.doc);
  const { marcas, productos } = useFlujo((s) => s.recursos);
  const nm = doc.nodos.filter((n) => n.tipo === "marca");
  const np = doc.nodos.filter((n) => n.tipo === "proveedor");
  const clase = cn(fieldClass, "min-w-0 flex-1 text-sm lg:w-44 lg:flex-none");
  return (
    <>
      {nm.length > 0 && marcas.length > 0 && (
        <select aria-label="Marca del flujo" value={String(nm[0]!.config.marcaId ?? "")} onChange={(e) => nm.forEach((n) => tienda.getState().configurar(n.id, { marcaId: e.target.value }))} className={clase}>
          <option value="">Marca…</option>
          {marcas.map((m) => (
            <option key={m.id} value={m.id}>
              {m.datos.nombre}
            </option>
          ))}
        </select>
      )}
      {np.length === 1 && (
        <select aria-label="Producto del flujo" value={String(np[0]!.config.productoId ?? "")} onChange={(e) => tienda.getState().configurar(np[0]!.id, { productoId: e.target.value })} className={clase}>
          <option value="">Producto…</option>
          {productos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </select>
      )}
      {np.length > 1 && <span className="text-sm whitespace-nowrap text-ink-2">{np.length} productos</span>}
    </>
  );
}

function Versiones() {
  const tienda = useTienda();
  const id = useFlujo((s) => s.id);
  const version = useFlujo((s) => s.version);
  const ref = useRef<HTMLDialogElement>(null);
  const tid = useId();
  const [lista, setLista] = useState<VersionFlujo[] | null>(null);
  const [nota, setNota] = useState("");
  const cargar = async () => {
    const r = await versionesAction(id).catch(() => null);
    if (r?.ok) setLista(r.data);
    else {
      tienda.getState().avisar(r?.error ?? "No pudimos cargar las versiones.", "neg");
      setLista([]);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setLista(null);
          ref.current?.showModal();
          void cargar();
        }}
        className={buttonClass("ghost", "md", "px-3")}
      >
        <History aria-hidden className="size-4" /> {version ? `Versión ${version}` : "Versiones"}
      </button>
      <dialog ref={ref} aria-labelledby={tid} className="m-auto max-h-[80dvh] w-[min(520px,calc(100vw-32px))] rounded-lg border border-border bg-surface p-5 text-ink shadow-lg backdrop:bg-black/40">
        <h2 id={tid} className="t-section">
          Versiones del flujo
        </h2>
        <p className="mt-1 text-sm text-ink-2">Se crea una cada vez que corres el flujo con cambios. También puedes guardar una ahora.</p>
        <form
          className="mt-4 flex items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await tienda.getState().marcarVersion(nota.trim());
            setNota("");
            void cargar();
          }}
        >
          <label className="min-w-0 flex-1 text-sm font-medium">
            Nota
            <input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Qué cambió" className={cn(fieldClass, "mt-1 font-normal")} />
          </label>
          <Button type="submit">Guardar versión</Button>
        </form>
        <ul className="mt-4 divide-y divide-border">
          {!lista && <li className="py-3 text-sm text-muted">Cargando…</li>}
          {lista?.length === 0 && <li className="py-3 text-sm text-ink-2">Todavía no hay versiones.</li>}
          {lista?.map((v) => (
            <li key={v.version} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="min-w-0">
                <span className="font-semibold">Versión {v.version}</span> · {new Date(v.fecha).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                {v.nota && <span className="block text-ink-2">{v.nota}</span>}
                <span className="block text-xs text-muted">{v.doc.nodos.length} bloques</span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  tienda.getState().reemplazar(v.doc);
                  tienda.getState().avisar(`Volviste a la versión ${v.version}. Puedes deshacerlo.`, "pos");
                  ref.current?.close();
                }}
              >
                Usar esta
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" onClick={() => ref.current?.close()}>
            Cerrar
          </Button>
        </div>
      </dialog>
    </>
  );
}

function Fases({ plegadas, alternar }: { plegadas: ReadonlySet<Fase>; alternar: (f: Fase) => void }) {
  const doc = useFlujo((s) => s.doc);
  const usadas = FASES.filter((f) => doc.nodos.some((n) => bloque(n.tipo)?.fase === f));
  return (
    <details className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && e.currentTarget.removeAttribute("open")}>
      <summary className={buttonClass("ghost", "md", "cursor-pointer list-none px-3 [&::-webkit-details-marker]:hidden")}>
        <Layers aria-hidden className="size-4" /> Fases <ChevronDown aria-hidden className="size-3.5" />
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-60 rounded-lg border border-border bg-surface p-3 shadow-lg">
        <p className="mb-2 text-xs text-muted">Desmarca una fase para plegarla en un solo bloque.</p>
        {usadas.map((f) => (
          <label key={f} className="flex min-h-10 items-center gap-3 text-sm text-ink">
            <input type="checkbox" checked={!plegadas.has(f)} onChange={() => alternar(f)} className="size-5 accent-[var(--brand)]" /> {f}
          </label>
        ))}
        {!usadas.length && <p className="text-sm text-ink-2">El lienzo está vacío.</p>}
      </div>
    </details>
  );
}

export function BotonesPlay({ compacto }: { compacto?: boolean }) {
  const tienda = useTienda();
  const corrida = useFlujo((s) => s.corrida);
  const sel = useFlujo((s) => s.sel);
  const simulando = useFlujo((s) => !!s.simulacion);
  if (corrida)
    return (
      <div className="flex items-center gap-2">
        {corrida.estado === "pausada" ? (
          <Button onClick={() => tienda.getState().continuar()}>
            <Play aria-hidden className="size-4" /> Continuar
          </Button>
        ) : (
          <Button variant="secondary" disabled={corrida.estado !== "corriendo"} onClick={() => tienda.getState().pausar()}>
            <Pause aria-hidden className="size-4" /> Pausar
          </Button>
        )}
        <Button variant="secondary" disabled={corrida.estado === "deteniendo"} onClick={() => tienda.getState().detener()}>
          <Square aria-hidden className="size-4" /> Detener
        </Button>
        <span role="status" className="text-sm whitespace-nowrap text-ink-2 tabular">
          {corrida.estado === "pausada" ? "En pausa" : corrida.estado === "deteniendo" ? "Deteniendo…" : "Corriendo"}
          {corrida.total > 0 && ` · ${corrida.hechos} de ${corrida.total}`}
        </span>
      </div>
    );
  return (
    <div className="flex items-center gap-2">
      <Button onClick={() => void tienda.getState().play("todo")} className={compacto ? "flex-1" : undefined}>
        <Play aria-hidden className="size-4" /> Play todo
      </Button>
      {!compacto && (
        <Button variant="secondary" disabled={!sel} title={sel ? undefined : "Elige primero un bloque"} onClick={() => void tienda.getState().play("desde", sel!)}>
          <StepForward aria-hidden className="size-4" /> Play desde aquí
        </Button>
      )}
      <Button variant="secondary" aria-pressed={simulando} onClick={() => (simulando ? tienda.getState().cerrarSimulacion() : tienda.getState().simularTodo())}>
        <FlaskConical aria-hidden className="size-4" /> {simulando ? "Salir" : "Simular"}
      </Button>
    </div>
  );
}

export function Barra({ plegadas, alternarFase, guiado, setGuiado, movil, biblioteca, setBiblioteca }: { plegadas: ReadonlySet<Fase>; alternarFase: (f: Fase) => void; guiado: boolean; setGuiado: (v: boolean) => void; movil: boolean; biblioteca: boolean; setBiblioteca: (v: boolean) => void }) {
  const tienda = useTienda();
  const nombre = useFlujo((s) => s.nombre);
  const pasado = useFlujo((s) => s.pasado.length);
  const futuro = useFlujo((s) => s.futuro.length);
  return (
    <div className="space-y-2 border-b border-border bg-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <input aria-label="Nombre del flujo" value={nombre} maxLength={120} onChange={(e) => tienda.getState().renombrarFlujo(e.target.value)} className="h-11 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 font-title text-lg font-medium text-ink hover:border-control-border focus:border-focus focus:outline-none lg:w-auto lg:flex-1" />
        {!movil && <Selectores />}
        <Guardado />
        <div className="ml-auto flex items-center">
          <button type="button" aria-label="Deshacer" title="Deshacer (Ctrl+Z)" disabled={!pasado} onClick={() => tienda.getState().deshacer()} className={icono}>
            <Undo2 aria-hidden className="size-4" />
          </button>
          <button type="button" aria-label="Rehacer" title="Rehacer (Ctrl+Mayús+Z)" disabled={!futuro} onClick={() => tienda.getState().rehacer()} className={icono}>
            <Redo2 aria-hidden className="size-4" />
          </button>
          <Versiones />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {movil ? (
          <div className="flex w-full gap-2">
            <Selectores />
          </div>
        ) : (
          <BotonesPlay />
        )}
        <div className="ml-auto flex flex-wrap items-center">
          <span className="px-2 text-xs whitespace-nowrap text-muted" title="Costo de IA estimado antes de correr. Ningún bloque de esta fase usa IA">
            IA: US$ 0,00
          </span>
          <button type="button" aria-pressed={guiado} onClick={() => setGuiado(!guiado)} className={buttonClass("ghost", "md", cn("px-3", guiado && "bg-surface-2 text-ink"))}>
            <Compass aria-hidden className="size-4" /> Guiado
          </button>
          {!movil && (
            <>
              <button type="button" aria-pressed={biblioteca} onClick={() => setBiblioteca(!biblioteca)} className={buttonClass("ghost", "md", cn("px-3", biblioteca && "bg-surface-2 text-ink"))}>
                <Blocks aria-hidden className="size-4" /> Bloques
              </button>
              <button type="button" onClick={() => tienda.getState().ordenar()} className={buttonClass("ghost", "md", "px-3")}>
                <Network aria-hidden className="size-4" /> Ordenar
              </button>
              <Fases plegadas={plegadas} alternar={alternarFase} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
