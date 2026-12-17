import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirFlujos } from "@/server/flujos-acceso";
import { loadForUser } from "@/server/action-utils";
import { cargarEditor } from "@/server/services/flujos";
import { Crumbs } from "@/components/copilot/nav";
import { EditorFlujo } from "@/components/flujos/editor";

export const metadata: Metadata = { title: "Editor de flujo" };

export default async function EditorPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirFlujos();
  const { id } = await params;
  const datos = id.length <= 64 ? await loadForUser(({ tx, userId, today }) => cargarEditor(tx, userId, id, today)) : null;
  if (!datos) notFound();
  return (
    <div data-lienzo>
      <div className="mb-2">
        <Crumbs items={[{ href: "/comunidad/emprendedores", label: "Emprendedores" }, { href: "/comunidad/emprendedores/flujos", label: "Flujos" }, { label: datos.nombre }]} />
      </div>
      <h1 className="sr-only">{datos.nombre}</h1>
      <EditorFlujo key={datos.id} datos={datos} />
    </div>
  );
}
