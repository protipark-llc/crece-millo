/** Formatos cortos del flujo («x5,0», «$ 99.900», «22,7 %»). */
import { formatMoney, formatPct } from "@/lib/copiloto/format";

export const dinero = (n: number) => formatMoney(n);
export const pct = (n: number) => formatPct(n);
export const veces = (n: number) => (n > 0 ? `x${n.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}` : "—");
