"use client";

import { bloque } from "@/lib/flujos/bloques";
import { estadoVisual } from "@/lib/flujos/motor";
import { mundoVisible, useFlujo } from "./store";

/** Estado y resumen de un bloque, para el lienzo y la lista móvil. */
export function useBloque(id: string) {
  const estado = useFlujo((s) => estadoVisual(mundoVisible(s), id, s.corrida?.ids));
  const salida = useFlujo((s) => mundoVisible(s).resultados.get(id)?.salida ?? null);
  const nodo = useFlujo((s) => s.doc.nodos.find((n) => n.id === id));
  return { estado, salida, nodo };
}

export function resumenDe(tipo: string, estado: string, resumen: string | undefined): string {
  const b = bloque(tipo);
  if (estado === "no_disponible") return `Llega en la Fase ${b?.llega ?? "—"}. Mientras tanto, usa «Entrada manual».`;
  return resumen ?? b?.que ?? "";
}
