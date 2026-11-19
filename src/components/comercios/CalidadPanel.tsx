import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatFecha } from "@/lib/format";
import { MIN_PEDIDOS_FILL, type MetricaComercio } from "@/lib/comercios";
import { BarList, ChartCard, KpiCard, Tendencia } from "@/components/panel/Panel";

const SEMANAS = 8;
const GRAVEDADES = ["Muy grave", "Grave", "Leve"];
const pct = (n: number) => `${n.toLocaleString("es-VE", { maximumFractionDigits: 1 })} %`;

// Panel de calidad arriba de Comercios: fill rate del rango (metricas_comercios), su tendencia semanal
// (reunion_choppers_semanal, ponderado por entregados), los productos más faltantes (pedido_articulos) y las
// incidencias abiertas por gravedad.
export function CalidadPanel({ desde, hasta, metricas, minimo }: { desde: string; hasta: string; metricas: MetricaComercio[] | undefined; minimo: number }) {
  const { data: datos } = useQuery({
    queryKey: ["comercios", "panel-calidad", desde, hasta],
    queryFn: async () => {
      const inicioTendencia = new Date(Date.parse(`${hasta}T12:00:00Z`) - 7 * SEMANAS * 86_400_000).toISOString().slice(0, 10);
      const [faltantes, incidencias, semanas] = await Promise.all([
        supabase.from("pedido_articulos").select("producto_clave, sku, nombre, orders!inner(id, creado_at, es_prueba)")
          .eq("estado", "No encontrado").eq("orders.es_prueba", false)
          .gte("orders.creado_at", `${desde}T00:00:00-04:00`).lte("orders.creado_at", `${hasta}T23:59:59-04:00`).limit(5000),
        supabase.from("incidencias").select("gravedad").eq("estado", "Abierta"),
        supabase.from("reunion_choppers_semanal").select("semana, fill_rate, entregados").not("fill_rate", "is", null).gte("semana", inicioTendencia).lte("semana", hasta),
      ]);
      for (const r of [faltantes, incidencias, semanas]) if (r.error) throw r.error;
      return { faltantes: faltantes.data, incidencias: incidencias.data, semanas: semanas.data };
    },
  });

  const conFill = (metricas ?? []).filter((m) => m.con_fill_rate > 0);
  const surtidos = conFill.reduce((a, m) => a + Number(m.productos_surtidos ?? 0), 0);
  const pedidos = conFill.reduce((a, m) => a + Number(m.productos_pedidos ?? 0), 0);
  const fill = pedidos ? (surtidos / pedidos) * 100 : null;
  const bajo = (metricas ?? []).filter((m) => m.con_fill_rate >= MIN_PEDIDOS_FILL && m.fill_rate != null && Number(m.fill_rate) < minimo).length;

  const tendencia = useMemo(() => {
    const m = new Map<string, { suma: number; peso: number }>();
    for (const s of datos?.semanas ?? []) {
      if (!s.semana || s.fill_rate == null) continue;
      const x = m.get(s.semana) ?? { suma: 0, peso: 0 };
      const peso = Number(s.entregados ?? 0) || 1;
      x.suma += Number(s.fill_rate) * peso; x.peso += peso;
      m.set(s.semana, x);
    }
    return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([s, x]) => ({ etiqueta: formatFecha(s).slice(0, 5), valor: Math.round((x.suma / x.peso) * 10) / 10 }));
  }, [datos]);
  const topFaltantes = useMemo(() => {
    const m = new Map<string, { nombre: string; sku: string; pedidos: Set<string> }>();
    for (const f of datos?.faltantes ?? []) {
      const k = f.producto_clave ?? `${f.sku}|${f.nombre}`;
      const x = m.get(k) ?? { nombre: f.nombre || f.sku, sku: f.sku, pedidos: new Set<string>() };
      x.pedidos.add(f.orders.id);
      m.set(k, x);
    }
    return [...m].sort((a, b) => b[1].pedidos.size - a[1].pedidos.size).slice(0, 8);
  }, [datos]);
  const totalFaltantes = (datos?.faltantes ?? []).length;
  const abiertas = datos?.incidencias ?? [];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard titulo="Fill rate del rango" valor={fill == null ? "—" : pct(fill)} tono={fill != null && fill < minimo ? "atencion" : "normal"}
          detalle={`${surtidos.toLocaleString("es-VE")} de ${pedidos.toLocaleString("es-VE")} productos surtidos · mínimo ${minimo} %`} />
        <KpiCard titulo="Comercios bajo el mínimo" valor={bajo} tono={bajo ? "atencion" : "normal"} detalle={`Con al menos ${MIN_PEDIDOS_FILL} pedidos con productos`} />
        <KpiCard titulo="Productos no encontrados" valor={totalFaltantes.toLocaleString("es-VE")} detalle="Líneas «No encontrado» en el rango (pedidos con detalle de productos)" />
        <KpiCard titulo="Incidencias abiertas" valor={abiertas.length} to="/incidencias" tono={abiertas.some((i) => i.gravedad === "Muy grave") ? "critico" : abiertas.length ? "atencion" : "normal"}
          detalle={`${abiertas.filter((i) => i.gravedad === "Muy grave").length} muy graves`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard titulo="Fill rate por semana" descripcion={`Últimas ${SEMANAS} semanas, ponderado por entregados`}>
          <Tendencia maximo={100} tipo="linea" nombre="Fill rate" formato={pct} datos={tendencia} />
        </ChartCard>
        <ChartCard titulo="Productos más faltantes" descripcion="Pedidos del rango donde salió «No encontrado»">
          <BarList tono="critico" filas={topFaltantes.map(([k, x]) => ({ clave: k, etiqueta: <>{x.nombre}{x.sku && <span className="ml-1 text-xs text-muted-foreground">{x.sku}</span>}</>, valor: x.pedidos.size }))}
            vacio="Sin productos no encontrados en el rango." />
        </ChartCard>
        <ChartCard titulo="Incidencias abiertas por gravedad">
          <BarList filas={GRAVEDADES.map((g) => ({ clave: g, etiqueta: g, valor: abiertas.filter((i) => i.gravedad === g).length, to: "/incidencias" }))}
            vacio="No hay incidencias abiertas." />
        </ChartCard>
      </div>
    </div>
  );
}
