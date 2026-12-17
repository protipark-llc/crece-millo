"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AlertTriangle, Compass, FlaskConical, Keyboard, Play, Plus, X } from "lucide-react";
import { Alert, Button, EmptyState } from "@/components/ui/primitives";
import { ToneAlert } from "@/components/copiloto/ui";
import type { Fase } from "@/lib/flujos/bloques";
import { siguientePendiente, validarGrafo } from "@/lib/flujos/motor";
import type { DatosEditor } from "@/server/services/flujos";
import { Barra, BotonesPlay } from "./barra";
import { Biblioteca } from "./biblioteca";
import { ListaPasos } from "./lista";
import { Panel } from "./panel";
import { ContextoFlujo, crearTienda, useFlujo, useTienda } from "./store";

// React Flow solo se descarga en pantallas grandes.
const LienzoConProveedor = dynamic(() => import("./lienzo-proveedor"), { ssr: false, loading: () => <p className="p-6 text-sm text-muted">Cargando el lienzo…</p> });

const ANCHO_LIENZO = "(min-width: 1024px)";
function useEscritorio() {
  return useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(ANCHO_LIENZO);
      m.addEventListener("change", f);
      return () => m.removeEventListener("change", f);
    },
    () => window.matchMedia(ANCHO_LIENZO).matches,
    () => true,
  );
}

const CLAVE_GUIADO = "crece:flujos:guiado";

function Guia() {
  const tienda = useTienda();
  const mundo = useFlujo((s) => s.mundo);
  const ocupado = useFlujo((s) => !!s.corrida);
  const p = siguientePendiente(mundo);
  if (ocupado) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-info-soft px-4 py-2 text-sm text-info">
      <Compass aria-hidden className="size-4 shrink-0" />
      <p className="min-w-0 flex-1" aria-live="polite">
        {p ? (
          <>
            <strong>Siguiente paso.</strong> {p.texto}
          </>
        ) : mundo.doc.nodos.length ? (
          "Todo lo que se puede correr hoy está listo."
        ) : (
          "Agrega tu primer bloque desde la biblioteca."
        )}
      </p>
      {p && (
        <Button size="sm" onClick={() => (p.correr ? void tienda.getState().play("nodo", p.nodoId) : llevar(tienda, p.nodoId))}>
          {p.correr ? (
            <>
              <Play aria-hidden className="size-4" /> Play
            </>
          ) : (
            "Ir al bloque"
          )}
        </Button>
      )}
    </div>
  );
}
/** Abre el bloque justo donde se resuelve lo que falta. */
function llevar(tienda: ReturnType<typeof useTienda>, id: string) {
  const s = tienda.getState();
  const nodo = s.doc.nodos.find((n) => n.id === id)!;
  if (nodo.tipo === "aprobacion") return s.seleccionar(id, "resultado");
  const a = s.mundo.resultados.get(id)?.salida.pasos[0]?.accion;
  if (a?.tipo === "campo") return s.seleccionar(id, "configurar", a.campo);
  s.seleccionar(id, a ? "pasos" : "configurar");
}

function Simulacion() {
  const tienda = useTienda();
  const sim = useFlujo((s) => s.simulacion);
  const doc = useFlujo((s) => s.doc);
  if (!sim) return null;
  const nombre = (id: string) => doc.nodos.find((n) => n.id === id)?.nombre ?? "";
  const listos = [...sim.resultados.values()].filter((r) => r.estado === "listo").length;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 border-b border-border bg-warn-soft px-4 py-2 text-sm text-warn">
      <FlaskConical aria-hidden className="size-4 shrink-0" />
      <p className="min-w-0 flex-1">
        <strong>Simulación.</strong> {listos === 1 ? "1 bloque quedaría listo" : `${listos} bloques quedarían listos`}
        {sim.aprobaria.length > 0 && `, dando por aprobado «${sim.aprobaria.map(nombre).join("», «")}»`}. No se guardó nada ni tuvo costo.
      </p>
      <Button size="sm" variant="secondary" onClick={() => tienda.getState().cerrarSimulacion()}>
        Salir
      </Button>
    </div>
  );
}

function Aviso() {
  const aviso = useFlujo((s) => s.aviso);
  const [visto, setVisto] = useState(0);
  const n = aviso?.n ?? 0;
  useEffect(() => {
    if (!n || aviso?.tono === "neg") return;
    const t = setTimeout(() => setVisto(n), 7000);
    return () => clearTimeout(t);
  }, [n, aviso?.tono]);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-40 z-50 flex justify-center px-4 lg:bottom-6">
      {aviso && n !== visto && (
        <Alert
          tone={aviso.tono}
          className="pointer-events-auto w-full max-w-xl border border-border shadow-lg"
          action={
            <button type="button" aria-label="Cerrar aviso" onClick={() => setVisto(n)} className="-m-2 inline-flex size-9 items-center justify-center rounded-md">
              <X aria-hidden className="size-4" />
            </button>
          }
        >
          {aviso.texto}
        </Alert>
      )}
    </div>
  );
}

const ATAJOS = [
  ["Espacio", "Play del bloque elegido"],
  ["Ctrl + Z", "Deshacer"],
  ["Ctrl + D", "Duplicar"],
  ["Supr", "Eliminar"],
  ["Mayús + arrastrar", "Elegir varios"],
] as const;

/** Sobre el lienzo: avisos del flujo (solo si hay) y atajos. */
function Ayuda() {
  const doc = useFlujo((s) => s.doc);
  const tienda = useTienda();
  const ps = validarGrafo(doc);
  const caja = "w-fit rounded-md border border-border bg-surface text-sm shadow-sm";
  const boton = "flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 font-medium text-ink [&::-webkit-details-marker]:hidden";
  return (
    <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-80 flex-wrap gap-2 *:pointer-events-auto">
      {ps.length > 0 && (
        <details className={caja}>
          <summary className={boton}>
            <AlertTriangle aria-hidden className="size-4 text-warn" /> {ps.length === 1 ? "1 aviso" : `${ps.length} avisos`}
          </summary>
          <ul className="space-y-2 border-t border-border p-3">
            {ps.map((p) => (
              <li key={p.texto}>
                <ToneAlert tone={p.grave ? "r" : "a"}>
                  {p.texto}{" "}
                  {p.nodoId && (
                    <button type="button" onClick={() => tienda.getState().seleccionar(p.nodoId!, "configurar")} className="font-semibold underline">
                      Ver bloque
                    </button>
                  )}
                </ToneAlert>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className={caja}>
        <summary className={boton}>
          <Keyboard aria-hidden className="size-4" /> Atajos
        </summary>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-border p-3 text-ink-2">
          {ATAJOS.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className="rounded-sm border border-border-strong bg-surface-2 px-1.5 py-0.5 font-sans text-xs text-ink">{k}</kbd>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

/** Hoja que sube desde abajo en el celular. */
function Hoja({ titulo, abierta, cerrar, children }: { titulo: string; abierta: boolean; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (abierta && d && !d.open) d.showModal();
    if (!abierta && d?.open) d.close();
  }, [abierta]);
  return (
    <dialog ref={ref} aria-label={titulo} onClose={cerrar} onClick={(e) => e.target === e.currentTarget && cerrar()} className="sheet-enter fixed inset-x-0 top-auto bottom-0 m-0 h-[88dvh] max-h-none w-full max-w-none rounded-t-xl border-t border-border bg-surface p-0 text-ink backdrop:bg-black/40">
      {abierta && children}
    </dialog>
  );
}

const escribiendo = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

function Interior() {
  const tienda = useTienda();
  const escritorio = useEscritorio();
  const sel = useFlujo((s) => s.sel);
  const vacio = useFlujo((s) => !s.doc.nodos.length);
  const [plegadas, setPlegadas] = useState<ReadonlySet<Fase>>(new Set());
  const [biblioteca, setBiblioteca] = useState(false);
  const [guiado, setGuiado] = useState(true);
  /** Biblioteca al lado del lienzo: abierta si está vacío o si la pantalla es ancha. */
  const [lateral, setLateral] = useState(() => vacio || (typeof window !== "undefined" && window.innerWidth >= 1600));
  const marcados = useRef<string[]>([]);

  useEffect(() => setGuiado(localStorage.getItem(CLAVE_GUIADO) !== "no"), []);
  const cambiarGuiado = (v: boolean) => {
    setGuiado(v);
    localStorage.setItem(CLAVE_GUIADO, v ? "si" : "no");
  };
  const alternarFase = useCallback((f: Fase) => setPlegadas((p) => new Set(p.has(f) ? [...p].filter((x) => x !== f) : [...p, f])), []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (escribiendo(e.target) || document.querySelector("dialog[open]")) return;
      const s = tienda.getState();
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (ctrl && k === "z") {
        e.preventDefault();
        if (e.shiftKey) s.rehacer();
        else s.deshacer();
      } else if (ctrl && k === "y") {
        e.preventDefault();
        s.rehacer();
      } else if (ctrl && k === "d") {
        e.preventDefault();
        s.duplicar(marcados.current.length ? marcados.current : s.sel ? [s.sel] : []);
      } else if (e.key === " " && !ctrl && s.sel) {
        // En un botón o enlace, Espacio conserva su función.
        if (e.target instanceof HTMLElement && e.target.closest("button, a, summary, [role=tab], [role=tabpanel]")) return;
        e.preventDefault();
        if (!e.repeat) void s.play("nodo", s.sel);
      }
    };
    const salir = (e: BeforeUnloadEvent) => {
      const s = tienda.getState();
      if (s.guardado !== "guardado" || s.hayPendientes()) e.preventDefault();
    };
    window.addEventListener("keydown", tecla);
    window.addEventListener("beforeunload", salir);
    return () => {
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("beforeunload", salir);
      // Al ir a otra página de la app, lo pendiente se guarda.
      void tienda.getState().enviarPendientes();
      if (tienda.getState().guardado === "pendiente") void tienda.getState().guardarAhora();
    };
  }, [tienda]);

  const cerrar = () => tienda.getState().seleccionar(null);
  const barra = <Barra plegadas={plegadas} alternarFase={alternarFase} guiado={guiado} setGuiado={cambiarGuiado} movil={!escritorio} biblioteca={lateral} setBiblioteca={setLateral} />;

  if (!escritorio)
    return (
      <div>
        <div className="overflow-hidden rounded-lg border border-border">
          {barra}
          <Simulacion />
          {guiado && <Guia />}
        </div>
        <div className="mt-4 space-y-3 pb-24">
          {vacio ? (
            <EmptyState title="El flujo está vacío">Agrega un bloque para empezar.</EmptyState>
          ) : (
            <ListaPasos />
          )}
          <Button variant="secondary" className="w-full" onClick={() => setBiblioteca(true)}>
            <Plus aria-hidden className="size-4" /> Agregar bloque
          </Button>
        </div>
        <div className="fixed inset-x-0 bottom-[calc(73px+env(safe-area-inset-bottom))] z-30 border-t border-border bg-surface px-4 py-2">
          <BotonesPlay compacto />
        </div>
        <Hoja titulo="Detalle del bloque" abierta={!!sel} cerrar={cerrar}>
          <Panel cerrar={cerrar} />
        </Hoja>
        <Hoja titulo="Agregar bloque" abierta={biblioteca} cerrar={() => setBiblioteca(false)}>
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between px-4 pt-3">
              <h2 className="text-base font-semibold">Agregar bloque</h2>
              <Button variant="ghost" onClick={() => setBiblioteca(false)}>
                Cerrar
              </Button>
            </div>
            <div className="min-h-0 flex-1">
              <Biblioteca alAgregar={() => setBiblioteca(false)} />
            </div>
          </div>
        </Hoja>
      </div>
    );

  return (
    <div className="flex h-[calc(100dvh-128px)] min-h-[520px] flex-col rounded-lg border border-border bg-surface">
      {barra}
      <Simulacion />
      {guiado && <Guia />}
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-b-lg">
        {lateral && (
          <aside aria-label="Biblioteca de bloques" className="w-60 shrink-0 border-r border-border">
            <Biblioteca />
          </aside>
        )}
        <section aria-label="Lienzo" className="relative min-w-0 flex-1">
          <LienzoConProveedor plegadas={plegadas} abrirFase={alternarFase} marcados={marcados} />
          <Ayuda />
          {vacio && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <EmptyState title="Arrastra aquí tu primer bloque">También puedes hacer clic en un bloque de la biblioteca.</EmptyState>
            </div>
          )}
        </section>
        {sel && (
          <aside aria-label="Detalle" className="w-[400px] shrink-0 overflow-hidden border-l border-border 2xl:w-[460px]">
            <Panel cerrar={cerrar} />
          </aside>
        )}
      </div>
    </div>
  );
}

export function EditorFlujo({ datos }: { datos: DatosEditor }) {
  const [tienda] = useState(() => crearTienda(datos));
  return (
    <ContextoFlujo value={tienda}>
      <Interior />
      <Aviso />
    </ContextoFlujo>
  );
}
