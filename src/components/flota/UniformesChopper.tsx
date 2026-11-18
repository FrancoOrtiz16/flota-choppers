import { useQuery } from "@tanstack/react-query";
import { Shirt } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora } from "@/lib/format";
import { pluralPrenda, tallaTexto, type Prenda } from "@/lib/uniformes";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Card } from "@/components/ui/card";

// Camisas, chaquetas y bolsos entregados desde la sede a este chopper (Uniformes y bolsos → Entregar). Solo administración
// puede leer los movimientos de uniformes (RLS), así que la ficha la muestra solo a administración.
export function UniformesChopper({ chopperId }: { chopperId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["uniformes", "chopper", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase.from("uniforme_movimientos").select("id, fecha, prenda, talla, cantidad, nota, anulado, motivo_anulacion")
        .eq("chopper_id", chopperId).eq("tipo", "Entrega").order("fecha", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const validas = (data ?? []).filter((m) => !m.anulado);
  const total = (p: Prenda) => validas.filter((m) => m.prenda === p).reduce((a, m) => a + Math.abs(m.cantidad), 0);

  if (isLoading) return <Card className="p-5 text-sm text-muted-foreground">Cargando uniformes…</Card>;
  if (error) return <Card className="p-5 text-sm text-destructive">No se pudieron cargar los uniformes entregados.</Card>;
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Uniformes y bolsos entregados</h3>
        <p className="text-sm text-muted-foreground">{(["Camisa", "Chaqueta", "Bolso"] as const).map((p) => `${pluralPrenda[p]}: ${total(p)}`).join(" · ")}</p>
      </div>
      {!data?.length ? <EstadoVacio icono={Shirt} titulo="Sin entregas registradas" descripcion="Las entregas se registran en Uniformes y bolsos → Entregar, eligiendo a este chopper." /> : (
        <ul className="divide-y text-sm">
          {data.map((m) => (
            <li key={m.id} className={`flex flex-wrap justify-between gap-2 py-2 ${m.anulado ? "text-muted-foreground line-through" : ""}`}>
              <span>{Math.abs(m.cantidad)} × {m.prenda} · {tallaTexto(m.talla)}{m.nota && <span className="block text-xs text-muted-foreground no-underline">{m.nota}</span>}</span>
              <span className="text-xs text-muted-foreground">{formatFechaHora(m.fecha)}{m.anulado && ` · anulada${m.motivo_anulacion ? `: ${m.motivo_anulacion}` : ""}`}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
