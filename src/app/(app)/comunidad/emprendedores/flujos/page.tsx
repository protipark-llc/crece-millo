import type { Metadata } from "next";
import { exigirFlujos } from "@/server/flujos-acceso";
import { loadForUser } from "@/server/action-utils";
import { listarFlujos } from "@/server/services/flujos";
import { Crumbs, EntrepreneurTabs } from "@/components/copilot/nav";
import { InicioFlujos } from "@/components/flujos/inicio";
import { PLANTILLAS } from "@/lib/flujos/plantillas";

export const metadata: Metadata = { title: "Flujos" };

export default async function FlujosPage() {
  await exigirFlujos();
  const flujos = await loadForUser(({ tx, userId }) => listarFlujos(tx, userId));
  return (
    <>
      <Crumbs items={[{ href: "/comunidad", label: "Comunidad" }, { href: "/comunidad/emprendedores", label: "Emprendedores" }, { label: "Flujos" }]} />
      <header className="mt-2">
        <h1 className="t-page text-ink">Flujos</h1>
        <p className="mt-2 max-w-2xl text-ink-2">Arma el proceso de tu tienda con bloques, dale Play y revisa cada resultado antes de seguir.</p>
      </header>
      <EntrepreneurTabs current="flujos" flujos />
      <InicioFlujos flujos={flujos} plantillas={PLANTILLAS.map(({ crear: _, ...p }) => p)} />
    </>
  );
}
