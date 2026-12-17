"use client";

import { useMemo } from "react";
import { ChevronRight, Play } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { bloque } from "@/lib/flujos/bloques";
import { orden } from "@/lib/flujos/motor";
import { COLOR_FASE, ChipEstado, ESTADOS, IconoBloque } from "./estado";
import { resumenDe, useBloque } from "./bloque-datos";
import { useFlujo, useTienda } from "./store";

function Fila({ id, n }: { id: string; n: number }) {
  const tienda = useTienda();
  const { estado, salida, nodo } = useBloque(id);
  const ocupado = useFlujo((s) => !!s.corrida);
  if (!nodo) return null;
  const b = bloque(nodo.tipo);
  return (
    <li className={cn("relative flex items-stretch overflow-hidden rounded-lg border-2 bg-surface", ESTADOS[estado].borde)}>
      <span aria-hidden className="w-1.5 shrink-0" style={{ background: COLOR_FASE[b?.fase ?? "Control"] }} />
      <button type="button" onClick={() => tienda.getState().seleccionar(id)} className="flex min-w-0 flex-1 items-start gap-3 p-3 text-left">
        <IconoBloque tipo={nodo.tipo} className="mt-0.5 size-5 shrink-0 text-ink-2" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">
            <span className="text-muted tabular">{n}.</span> {nodo.nombre}
          </span>
          <span className={cn("mt-0.5 block text-sm tabular", salida ? "text-ink" : "text-muted", estado === "desactualizado" && "text-muted line-through")}>{resumenDe(nodo.tipo, estado, salida?.resumen)}</span>
          <ChipEstado estado={estado} className="mt-2" />
        </span>
        <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
      </button>
      {b?.ejecutar && !nodo.desactivado && (
        <button type="button" disabled={ocupado} onClick={() => void tienda.getState().play("nodo", id)} aria-label={`Play de ${nodo.nombre}`} className="inline-flex w-12 shrink-0 items-center justify-center border-l border-border text-ink disabled:text-muted">
          <Play aria-hidden className="size-5" />
        </button>
      )}
    </li>
  );
}

/** Vista móvil: los mismos bloques, en el orden en que se ejecutan. */
export function ListaPasos() {
  const doc = useFlujo((s) => s.doc);
  const ids = useMemo(() => orden(doc), [doc]);
  return (
    <ol aria-label="Pasos del flujo" className="space-y-3">
      {ids.map((id, i) => (
        <Fila key={id} id={id} n={i + 1} />
      ))}
    </ol>
  );
}
