"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Copy, Trash2, Workflow } from "lucide-react";
import { Alert, Button, Card, buttonClass } from "@/components/ui/primitives";
import { ConfirmButton } from "@/components/copiloto/ui";
import { crearFlujoAction, duplicarFlujoAction, eliminarFlujoAction, type Respuesta } from "@/app/(app)/comunidad/emprendedores/flujos/actions";
import type { Plantilla } from "@/lib/flujos/plantillas";
import type { ResumenFlujo } from "@/server/services/flujos";

const RUTA = "/comunidad/emprendedores/flujos";

export function InicioFlujos({ flujos, plantillas }: { flujos: ResumenFlujo[]; plantillas: Omit<Plantilla, "crear">[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [cargando, empezar] = useTransition();
  const hacer = <T,>(f: () => Promise<Respuesta<T>>, despues: (d: T) => void) =>
    empezar(async () => {
      setError("");
      const r = await f().catch(() => ({ ok: false as const, error: "No hay conexión con el servidor. Inténtalo de nuevo." }));
      if (r.ok) despues(r.data);
      else setError(r.error);
    });
  const abrir = (id: string) => router.push(`${RUTA}/${id}`);
  return (
    <div className="space-y-8" aria-busy={cargando}>
      {error && <Alert tone="neg">{error}</Alert>}
      {flujos.length > 0 && (
        <section aria-labelledby="mis-flujos">
          <h2 id="mis-flujos" className="t-section text-ink">
            Tus flujos
          </h2>
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-surface">
            {flujos.map((f) => (
              <li key={f.id} className="flex items-center gap-2 px-4 py-2">
                <Workflow aria-hidden className="size-5 shrink-0 text-ink-2" />
                <Link href={`${RUTA}/${f.id}`} className="min-w-0 flex-1 py-2">
                  <span className="block truncate font-semibold text-ink">{f.nombre}</span>
                  <span className="block text-xs text-muted">
                    {f.bloques === 1 ? "1 bloque" : `${f.bloques} bloques`} · cambió el {new Date(f.actualizado).toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone: "America/Bogota" })}
                  </span>
                </Link>
                <button type="button" disabled={cargando} onClick={() => hacer(() => duplicarFlujoAction(f.id), () => router.refresh())} aria-label={`Duplicar ${f.nombre}`} title="Duplicar" className={buttonClass("ghost", "md", "w-11 px-0")}>
                  <Copy aria-hidden className="size-4" />
                </button>
                <ConfirmButton
                  title="¿Eliminar este flujo?"
                  description={`Se borran «${f.nombre}», sus versiones y su historial. No se puede deshacer. Los productos y las marcas se conservan.`}
                  confirmLabel="Eliminar flujo"
                  onConfirm={() => hacer(() => eliminarFlujoAction(f.id), () => router.refresh())}
                  aria-label={`Eliminar ${f.nombre}`}
                  disabled={cargando}
                  className={buttonClass("ghost", "md", "w-11 px-0")}
                >
                  <Trash2 aria-hidden className="size-4" />
                </ConfirmButton>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="nuevo-flujo">
        <h2 id="nuevo-flujo" className="t-section text-ink">
          Crear un flujo
        </h2>
        <ul className="mt-3 grid gap-4 md:grid-cols-3">
          {plantillas.map((p) => (
            <li key={p.id} className="flex">
              <Card className="flex w-full flex-col p-5">
                <h3 className="font-semibold text-ink">{p.nombre}</h3>
                <p className="mt-1 text-sm text-ink-2">{p.que}</p>
                <p className="mt-2 mb-4 text-xs text-muted">{p.alcance}</p>
                <Button variant={p.id === "producto-dropi" ? "primary" : "secondary"} disabled={cargando} onClick={() => hacer(() => crearFlujoAction({ plantilla: p.id, nombre: "" }), abrir)} aria-label={`Crear flujo: ${p.nombre}`} className="mt-auto w-full">
                  Crear
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
