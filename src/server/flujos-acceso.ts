import "server-only";
import { notFound } from "next/navigation";
import { cuentaConFlujos } from "@/lib/flujos/acceso";
import { getCurrentUser, requireUser } from "./session";

export async function flujosActivos(): Promise<boolean> {
  const u = await getCurrentUser();
  return !!u && cuentaConFlujos(u.email);
}

/** Para las páginas: sin acceso, la página no existe. */
export async function exigirFlujos() {
  const u = await requireUser();
  if (!cuentaConFlujos(u.email)) notFound();
}
