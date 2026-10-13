import { Star } from "lucide-react";

// Color de una calificación de 1 a 5 (o de su promedio): 4,5 o más verde, desde 3,5 amarillo, menos rojo.
export const colorCalificacion = (v: number | null | undefined) =>
  v == null ? "" : v >= 4.5 ? "text-state-activo" : v >= 3.5 ? "text-state-inactivo" : "font-bold text-state-error";

// Calificación del cliente en una celda: estrellas y, debajo, el comentario (completo al pasar el mouse).
export function Calificacion({ valor, comentario, predefinidos }: { valor: number | null | undefined; comentario?: string | null; predefinidos?: string | null }) {
  const notas = [predefinidos, comentario].filter((x): x is string => !!x?.trim());
  if (valor == null && !notas.length) return <span className="text-xs text-muted-foreground">Sin calificación</span>;
  return (
    <span className="block min-w-24" title={notas.join(" · ") || undefined}>
      {valor != null
        ? <span className={`inline-flex items-center gap-1 tabular-nums ${colorCalificacion(valor)}`}><Star className="size-3.5 fill-current" aria-hidden />{valor}<span className="sr-only"> de 5</span></span>
        : <span className="text-xs text-muted-foreground">Sin calificación</span>}
      {notas.length > 0 && <span className="block max-w-56 truncate text-xs font-normal text-muted-foreground">{notas.join(" · ")}</span>}
    </span>
  );
}
