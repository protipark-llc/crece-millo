/**
 * Interruptor de los flujos visuales. FLUJOS_CUENTAS: correos separados por coma, o «todas».
 * Sin la variable, la sección no existe para nadie.
 */
export function cuentaConFlujos(email: string, valor = process.env.FLUJOS_CUENTAS): boolean {
  const lista = (valor ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return lista.includes("todas") || lista.includes(email.trim().toLowerCase());
}
