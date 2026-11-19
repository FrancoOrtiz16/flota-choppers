import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFecha } from "@/lib/format";
import { semanaPasada } from "@/lib/feedback";
import { FLOTAS, type Chopper } from "@/lib/flota";
import { BarList, ChartCard, KpiCard } from "@/components/panel/Panel";
import { cn } from "@/lib/utils";

const MIN_ENTREGAS = 5;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const min = (n: number) => `${n.toLocaleString("es-VE", { maximumFractionDigits: 1 })} min`;

// Panel de operación arriba de Flota: la flota de hoy (choppers_resumen) y el desempeño de la última semana completa
// (reunion_choppers_semanal, las mismas cifras de la Reunión semanal). Se puede plegar.
export function OperacionPanel({ choppers }: { choppers: Chopper[] }) {
  const [abierto, setAbierto] = useState(true);
  const sem = semanaPasada();
  const { data: semana } = useQuery({
    queryKey: ["reunion", "choppers", sem.desde],
    queryFn: async () => {
      const { data, error } = await supabase.from("reunion_choppers_semanal")
        .select("chopper_id, nombre, codigo, entregados, entrega_cliente, fill_rate, calificacion").eq("semana", sem.desde);
      if (error) throw error;
      return data;
    },
  });
  const activos = choppers.filter((c) => c.estado === "Activo");
  const fijos = activos.filter((c) => c.tipo === "Fijo").length;
  const horas = activos.reduce((a, c) => a + Number(c.horas_semana ?? 0), 0);
  const filas = (semana ?? []).filter((s) => Number(s.entregados ?? 0) > 0);
  const entregados = filas.reduce((a, s) => a + Number(s.entregados ?? 0), 0);
  const conPedidos = filas.length;
  const top = [...filas].sort((a, b) => Number(b.entregados) - Number(a.entregados)).slice(0, 8);
  const lentos = filas.filter((s) => Number(s.entregados) >= MIN_ENTREGAS && s.entrega_cliente != null)
    .sort((a, b) => Number(b.entrega_cliente) - Number(a.entrega_cliente)).slice(0, 5);

  return (
    <section className="space-y-3">
      <button type="button" onClick={() => setAbierto((v) => !v)} className="flex items-center gap-2 text-lg font-bold" aria-expanded={abierto}>
        <ChevronDown className={cn("size-5 transition-transform", !abierto && "-rotate-90")} />Panel de operación
        <span className="text-sm font-normal text-muted-foreground">· flota de hoy y semana del {formatFecha(sem.desde)}</span>
      </button>
      {abierto && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard titulo="Choppers activos" valor={activos.length} detalle={`${plural(fijos, "fijo", "fijos")} · ${plural(activos.length - fijos, "regular", "regulares")}`} />
            <KpiCard titulo="Horas programadas" valor={horas.toLocaleString("es-VE")} unidad="h/sem" detalle="Suma del horario semanal de los activos" />
            <KpiCard titulo="Entregados la semana pasada" valor={entregados.toLocaleString("es-VE")} detalle={`${plural(conPedidos, "chopper", "choppers")} con pedidos`} />
            <KpiCard titulo="Pedidos por chopper" valor={conPedidos ? (entregados / conPedidos).toLocaleString("es-VE", { maximumFractionDigits: 1 }) : "—"}
              detalle="Promedio de los que tuvieron pedidos" />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <ChartCard titulo="Activos por flota">
              <BarList filas={FLOTAS.map((f) => {
                const de = activos.filter((c) => c.flota === f.codigo);
                return { clave: f.codigo, etiqueta: f.nombre, valor: de.length, detalle: `${plural(de.filter((c) => c.tipo === "Fijo").length, "fijo", "fijos")} · ${de.reduce((a, c) => a + Number(c.horas_semana ?? 0), 0)} h/sem` };
              })} />
            </ChartCard>
            <ChartCard titulo="Más pedidos entregados" descripcion="Semana pasada">
              <BarList filas={top.map((s) => ({ clave: s.chopper_id ?? s.codigo ?? "", etiqueta: <>{s.nombre} <span className="text-xs text-muted-foreground">{s.codigo}</span></>, valor: Number(s.entregados), to: s.chopper_id ? `/flota/${s.chopper_id}` : undefined }))}
                vacio="Sin pedidos entregados la semana pasada." />
            </ChartCard>
            <ChartCard titulo="Entrega al cliente más lenta" descripcion={`Promedio de la semana pasada, con al menos ${MIN_ENTREGAS} entregas`}>
              <BarList tono="critico" formato={min} filas={lentos.map((s) => ({ clave: s.chopper_id ?? s.codigo ?? "", etiqueta: <>{s.nombre} <span className="text-xs text-muted-foreground">{s.codigo}</span></>, valor: Number(s.entrega_cliente), detalle: `${s.entregados} entregas`, to: s.chopper_id ? `/flota/${s.chopper_id}` : undefined }))}
                vacio={`Nadie con ${MIN_ENTREGAS} entregas o más la semana pasada.`} />
            </ChartCard>
          </div>
        </>
      )}
    </section>
  );
}
