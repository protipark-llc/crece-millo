import {
  Activity,
  AlertCircle,
  Banknote,
  Calculator,
  CheckCircle2,
  Circle,
  CircleSlash,
  Clapperboard,
  ClipboardList,
  Clock,
  FileBarChart,
  Film,
  GitBranch,
  Gift,
  Hand,
  History,
  Image as ImageIcon,
  Lightbulb,
  ListChecks,
  Loader2,
  Lock,
  Megaphone,
  Package,
  Palette,
  PencilLine,
  Repeat,
  Scale,
  Search,
  ShieldCheck,
  ShoppingCart,
  SkipForward,
  Stamp,
  Store,
  TicketPercent,
  Truck,
  Type,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { bloque, type Fase } from "@/lib/flujos/bloques";
import type { EstadoVisual, Insignia } from "@/lib/flujos/tipos";

const ICONOS: Record<string, LucideIcon> = {
  Activity, Banknote, Calculator, Clapperboard, ClipboardList, Clock, FileBarChart, Film, GitBranch, Gift, Image: ImageIcon, Lightbulb, ListChecks,
  Megaphone, Package, Palette, PencilLine, Repeat, Scale, Search, ShieldCheck, ShoppingCart, Stamp, Store, TicketPercent, Truck, Type, Users,
};

/** Color de la fase (franja del bloque). Es una ayuda: la fase también va escrita. */
export const COLOR_FASE: Record<Fase, string> = {
  Base: "var(--chart-2)",
  Producto: "var(--info)",
  Números: "var(--pos)",
  Oferta: "var(--warn)",
  Contenido: "var(--stale)",
  Tienda: "var(--chart-3)",
  Anuncios: "var(--missing)",
  Control: "var(--control-border)",
  Operación: "var(--info)",
  Resultados: "var(--pos)",
};

export function IconoBloque({ tipo, className }: { tipo: string; className?: string }) {
  const I = ICONOS[bloque(tipo)?.icono ?? ""] ?? Circle;
  return <I aria-hidden className={className} />;
}

export const ESTADOS: Record<EstadoVisual, { nombre: string; icono: LucideIcon; clase: string; borde: string; gira?: boolean }> = {
  sin_ejecutar: { nombre: "Sin ejecutar", icono: Circle, clase: "bg-surface-2 text-ink-2", borde: "border-border-strong" },
  ejecutando: { nombre: "Ejecutando", icono: Loader2, clase: "bg-info-soft text-info", borde: "border-info", gira: true },
  listo: { nombre: "Listo", icono: CheckCircle2, clase: "bg-pos-soft text-pos", borde: "border-pos" },
  revision: { nombre: "Espera tu aprobación", icono: Hand, clase: "bg-warn-soft text-warn", borde: "border-warn" },
  faltan_datos: { nombre: "Faltan datos", icono: AlertCircle, clase: "bg-missing-soft text-missing", borde: "border-missing" },
  bloqueado: { nombre: "Bloqueado", icono: XCircle, clase: "bg-neg-soft text-neg", borde: "border-neg" },
  error: { nombre: "Error", icono: XCircle, clase: "bg-neg-soft text-neg", borde: "border-neg" },
  omitido: { nombre: "No aplica", icono: SkipForward, clase: "bg-surface-2 text-ink-2", borde: "border-border-strong border-dashed" },
  desactualizado: { nombre: "Desactualizado", icono: History, clase: "bg-stale-soft text-stale", borde: "border-stale" },
  desactivado: { nombre: "Desactivado", icono: CircleSlash, clase: "bg-surface-2 text-muted", borde: "border-border-strong border-dashed" },
  no_disponible: { nombre: "Aún no disponible", icono: Lock, clase: "bg-surface-2 text-muted", borde: "border-border-strong border-dashed" },
};

export function ChipEstado({ estado, className }: { estado: EstadoVisual; className?: string }) {
  const e = ESTADOS[estado];
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-sm px-2 text-xs font-semibold whitespace-nowrap", e.clase, className)}>
      <e.icono aria-hidden className={cn("size-3.5", e.gira && "motion-safe:animate-spin")} />
      {e.nombre}
    </span>
  );
}

const TONO_INSIGNIA: Record<Insignia, string> = {
  Verificado: "border-pos text-pos",
  Estimado: "border-warn text-warn",
  "Dato del proveedor": "border-info text-info",
  Pendiente: "border-missing text-missing",
  "No conectado": "border-control-border text-muted",
  Calculado: "border-control-border text-ink-2",
  "Escrito por ti": "border-control-border text-ink-2",
};
export function ChipInsignia({ insignia }: { insignia: Insignia }) {
  return <span className={cn("inline-flex h-6 items-center rounded-sm border px-2 text-xs font-medium whitespace-nowrap", TONO_INSIGNIA[insignia])}>{insignia}</span>;
}
