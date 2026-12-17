"use client";

import { useMemo, useState } from "react";
import { Lock, Plus, Search } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { fieldClass } from "@/components/copiloto/ui";
import { BLOQUES, FASES } from "@/lib/flujos/bloques";
import { COLOR_FASE, IconoBloque } from "./estado";
import { useTienda } from "./store";

/** Se arrastra igual que en el lienzo; con clic o Enter, el bloque se agrega al final. */
export const ARRASTRE = "application/x-crece-bloque";
const limpio = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function Biblioteca({ alAgregar }: { alAgregar?: () => void }) {
  const tienda = useTienda();
  const [q, setQ] = useState("");
  const grupos = useMemo(() => {
    const t = limpio(q.trim());
    return FASES.map((fase) => ({ fase, bloques: BLOQUES.filter((b) => b.fase === fase && (!t || limpio(`${b.nombre} ${b.que} ${b.fase}`).includes(t))) })).filter((g) => g.bloques.length);
  }, [q]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative p-3">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted" />
        <input type="search" aria-label="Buscar bloque" placeholder="Buscar bloque" value={q} onChange={(e) => setQ(e.target.value)} className={cn(fieldClass, "pl-9")} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {!grupos.length && <p className="px-1 py-4 text-sm text-ink-2">No hay bloques con «{q}».</p>}
        {grupos.map((g) => (
          <section key={g.fase} aria-label={g.fase} className="mb-4">
            <h3 className="mb-1 flex items-center gap-2 px-1 text-xs font-semibold text-ink-2">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: COLOR_FASE[g.fase] }} /> {g.fase}
            </h3>
            <ul>
              {g.bloques.map((b) => (
                <li key={b.tipo}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(ARRASTRE, b.tipo);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => {
                      tienda.getState().agregar(b.tipo);
                      alAgregar?.();
                    }}
                    title={b.que}
                    className="group flex min-h-11 w-full cursor-grab items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-surface-2 active:cursor-grabbing"
                  >
                    <IconoBloque tipo={b.tipo} className={cn("size-4.5 shrink-0", b.ejecutar ? "text-ink" : "text-muted")} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm", b.ejecutar ? "font-medium text-ink" : "text-ink-2")}>{b.nombre}</span>
                      {!b.ejecutar && (
                        <span className="flex items-center gap-1 text-xs text-muted">
                          <Lock aria-hidden className="size-3" /> Aún no disponible · Fase {b.llega}
                        </span>
                      )}
                    </span>
                    <Plus aria-hidden className="size-4 shrink-0 text-muted group-hover:text-ink" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
