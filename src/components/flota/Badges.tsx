import { Badge } from "@/components/ui/badge";
import { estadoClase, flotaInfo } from "@/lib/flota";

export function EstadoBadge({ estado }: { estado: string | null }) {
  return <Badge variant="outline" className={estadoClase[estado ?? ""] ?? ""}>{estado ?? "—"}</Badge>;
}
export function TipoBadge({ tipo }: { tipo: string | null }) {
  return <Badge variant={tipo === "Fijo" ? "default" : "secondary"}>{tipo}</Badge>;
}
export function FlotaBadge({ flota }: { flota: string | null }) {
  const f = flotaInfo(flota);
  return <Badge className={`${f.clase} text-primary-foreground border-transparent`}>{f.codigo}</Badge>;
}
export const waLink = (tel: string | null) => `https://wa.me/58${(tel ?? "").replace(/^0/, "")}`;
export function EtiquetaBadge({ valor, clases }: { valor: string | null; clases: Record<string, string> }) {
  return <Badge variant="outline" className={clases[valor ?? ""] ?? ""}>{valor ?? "—"}</Badge>;
}
