import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bike, CircleDollarSign, Clock, PackageCheck, PackageX, ShieldAlert, Store, Truck, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFecha, formatUSD, nombreMes } from "@/lib/format";
import { ChartCard, KpiCard, ListaAlertas, SeccionPanel, Tendencia, type Alerta } from "@/components/panel/Panel";

export type TipoPeriodo = "semana" | "mes";
type Punto = { periodo: string; entregados: number; tiempo: number | null; pctCancelados: number | null; fillRate: number | null };

const SEMANAS = 12;
const corto = (tipo: TipoPeriodo, p: string) => (tipo === "mes" ? nombreMes(p.slice(0, 7)).slice(0, 3) + " " + p.slice(2, 4) : formatFecha(p).slice(0, 5));
const num = (v: unknown) => (v == null ? null : Number(v));

// Serie por periodo con las mismas vistas del Resumen: entregados y tiempo ASAP (resumen_entregas_*), % cancelados
// (resumen_cancelaciones_*) y fill rate promedio ponderado por entregados (reunion_choppers_semanal).
function useSerie(tipo: TipoPeriodo) {
  return useQuery({
    queryKey: ["orders", "panel-ejecutivo", tipo],
    queryFn: async () => {
      const col = tipo === "mes" ? "mes" : "semana";
      const [entregas, cancel, choppers] = await Promise.all([
        supabase.from(tipo === "mes" ? "resumen_entregas_mensual" : "resumen_entregas_semanal").select("*"),
        supabase.from(tipo === "mes" ? "resumen_cancelaciones_mensual" : "resumen_cancelaciones_semanal").select("*"),
        supabase.from("reunion_choppers_semanal").select("semana, fill_rate, entregados").not("fill_rate", "is", null)
          .gte("semana", new Date(Date.now() - (tipo === "mes" ? 400 : 7 * (SEMANAS + 2)) * 86_400_000).toISOString().slice(0, 10)),
      ]);
      for (const r of [entregas, cancel, choppers]) if (r.error) throw r.error;
      const puntos = new Map<string, { entregados: number; asapN: number; asapMin: number | null; pedidos: number; cancelados: number; fillSuma: number; fillPeso: number }>();
      const de = (p: string) => {
        let x = puntos.get(p);
        if (!x) { x = { entregados: 0, asapN: 0, asapMin: null, pedidos: 0, cancelados: 0, fillSuma: 0, fillPeso: 0 }; puntos.set(p, x); }
        return x;
      };
      for (const f of (entregas.data ?? []) as Record<string, unknown>[]) {
        const p = f[col] as string | null; if (!p) continue;
        const x = de(p); x.entregados += Number(f["entregados"] ?? 0);
        if (f["tipo_programacion"] === "asap") { x.asapN = Number(f["entregados"] ?? 0); x.asapMin = num(f["promedio_min"]); }
      }
      for (const f of (cancel.data ?? []) as Record<string, unknown>[]) {
        const p = f[col] as string | null; if (!p) continue;
        const x = de(p); x.pedidos += Number(f["pedidos"] ?? 0); x.cancelados += Number(f["cancelados"] ?? 0);
      }
      for (const f of choppers.data ?? []) {
        if (!f.semana || f.fill_rate == null) continue;
        const p = tipo === "mes" ? `${f.semana.slice(0, 7)}-01` : f.semana;
        const peso = Number(f.entregados ?? 0) || 1;
        const x = de(p); x.fillSuma += Number(f.fill_rate) * peso; x.fillPeso += peso;
      }
      return [...puntos.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([periodo, x]): Punto => ({
        periodo, entregados: x.entregados, tiempo: x.asapMin,
        pctCancelados: x.pedidos ? Math.round((x.cancelados / x.pedidos) * 1000) / 10 : null,
        fillRate: x.fillPeso ? Math.round((x.fillSuma / x.fillPeso) * 10) / 10 : null,
      }));
    },
  });
}

export type ResumenAreas = {
  activos: number; sinHorario: number; porConfirmar: number;
  saldo: number; vencido: number; choppersConDeuda: number;
  casosAbiertos: number; comerciosFillBajo: number; fillMinimo: number;
  alertasStock: number;
};

// Panel ejecutivo: indicadores del periodo con su variación, tendencias de los últimos periodos, un bloque por área
// y las alertas que piden acción.
export function PanelEjecutivo({ tipo, periodo, enCurso, areas, alertas }: { tipo: TipoPeriodo; periodo: string; enCurso: boolean; areas: ResumenAreas; alertas: Alerta[] }) {
  const { data: serie, isLoading, error } = useSerie(tipo);
  const i = serie?.findIndex((p) => p.periodo === periodo) ?? -1;
  const actual = i >= 0 ? serie![i] : null;
  const anterior = i > 0 ? serie![i - 1] : null;
  const recientes = useMemo(() => (serie ?? []).filter((p) => p.periodo <= periodo).slice(-(tipo === "mes" ? 12 : SEMANAS)), [serie, periodo, tipo]);
  const vs = `vs. ${tipo === "mes" ? "mes" : "semana"} anterior${enCurso ? " (periodo en curso)" : ""}`;
  const datos = (k: keyof Omit<Punto, "periodo">) => recientes.map((p) => ({ etiqueta: corto(tipo, p.periodo), valor: p[k] as number | null }));
  const pct = (n: number) => `${n.toLocaleString("es-VE", { maximumFractionDigits: 1 })} %`;
  const min = (n: number) => n.toLocaleString("es-VE", { maximumFractionDigits: 1 });

  return (
    <div className="space-y-8">
      {error && <p role="alert" className="text-sm text-destructive">No se pudieron cargar las tendencias de pedidos.</p>}
      <SeccionPanel titulo="Indicadores clave" descripcion={isLoading ? "Cargando…" : `Pedidos ${tipo === "mes" ? `de ${nombreMes(periodo.slice(0, 7)).toLowerCase()}` : `de la semana del ${formatFecha(periodo)}`}; deuda y flota a hoy.`}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          <KpiCard titulo="Pedidos entregados" icono={<PackageCheck />} valor={actual ? actual.entregados.toLocaleString("es-VE") : "—"}
            variacion={{ actual: actual?.entregados, anterior: anterior?.entregados, mejorSi: "sube", texto: vs }} />
          <KpiCard titulo="Tiempo promedio ASAP" icono={<Clock />} valor={actual?.tiempo == null ? "—" : min(actual.tiempo)} unidad="min"
            variacion={{ actual: actual?.tiempo, anterior: anterior?.tiempo, mejorSi: "baja", texto: vs }} detalle="De la creación a la entrega" />
          <KpiCard titulo="Fill rate" icono={<Store />} valor={actual?.fillRate == null ? "—" : pct(actual.fillRate)}
            tono={actual?.fillRate != null && actual.fillRate < areas.fillMinimo ? "atencion" : "normal"}
            variacion={{ actual: actual?.fillRate, anterior: anterior?.fillRate, mejorSi: "sube", enPuntos: true, texto: vs }} to="/comercios" />
          <KpiCard titulo="Cancelados" icono={<XCircle />} valor={actual?.pctCancelados == null ? "—" : pct(actual.pctCancelados)}
            variacion={{ actual: actual?.pctCancelados, anterior: anterior?.pctCancelados, mejorSi: "baja", enPuntos: true, texto: vs }} detalle="Sobre los pedidos creados" />
          <KpiCard titulo="Choppers activos" icono={<Bike />} valor={areas.activos} detalle="Hoy" to="/flota" />
          <KpiCard titulo="Por cobrar" icono={<CircleDollarSign />} valor={formatUSD(areas.saldo)} to="/deudas"
            tono={areas.vencido > 0 ? "atencion" : "normal"} detalle={areas.vencido > 0 ? <span className="font-semibold text-state-error">{formatUSD(areas.vencido)} vencido</span> : "Sin cuotas vencidas"} />
        </div>
      </SeccionPanel>

      <SeccionPanel titulo="Tendencias" descripcion={`${tipo === "mes" ? "Últimos" : "Últimas"} ${recientes.length} ${tipo === "mes" ? "meses" : "semanas"} hasta el periodo elegido.`}>
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard titulo="Pedidos entregados" descripcion="ASAP y programados"><Tendencia tipo="barras" nombre="Entregados" datos={datos("entregados")} /></ChartCard>
          <ChartCard titulo="Tiempo promedio ASAP" descripcion="Minutos de la creación a la entrega"><Tendencia tipo="linea" nombre="Minutos" formato={min} datos={datos("tiempo")} /></ChartCard>
          <ChartCard titulo="Fill rate" descripcion={`Promedio ponderado por entregados · mínimo ${areas.fillMinimo} %`}><Tendencia maximo={100} tipo="linea" nombre="Fill rate" formato={pct} datos={datos("fillRate")} /></ChartCard>
          <ChartCard titulo="Pedidos cancelados" descripcion="% sobre los pedidos creados"><Tendencia tipo="linea" nombre="Cancelados" formato={pct} datos={datos("pctCancelados")} /></ChartCard>
        </div>
      </SeccionPanel>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SeccionPanel titulo="Por área">
          <div className="grid gap-4 sm:grid-cols-2">
            <KpiCard titulo="Operación" icono={<Truck />} valor={areas.activos} unidad="activos" to="/flota"
              tono={areas.sinHorario ? "atencion" : "normal"} detalle={`${areas.sinHorario} sin horario · ${areas.porConfirmar} con días por confirmar`} />
            <KpiCard titulo="Calidad" icono={<ShieldAlert />} valor={areas.casosAbiertos} unidad="casos abiertos" to="/incidencias"
              tono={areas.casosAbiertos ? "atencion" : "normal"} detalle={`${areas.comerciosFillBajo} comercios con fill rate bajo ${areas.fillMinimo} % (semana pasada)`} />
            <KpiCard titulo="Cobranza" icono={<CircleDollarSign />} valor={formatUSD(areas.vencido)} unidad="vencido" to="/deudas"
              tono={areas.vencido ? "critico" : "normal"} detalle={`${formatUSD(areas.saldo)} por cobrar · ${areas.choppersConDeuda} choppers con deuda`} />
            <KpiCard titulo="Inventario" icono={<PackageX />} valor={areas.alertasStock} unidad={areas.alertasStock === 1 ? "alerta" : "alertas"} to="/stock"
              tono={areas.alertasStock ? "atencion" : "normal"} detalle="Stock bajo, faltantes y conteos por revisar" />
          </div>
        </SeccionPanel>
        <SeccionPanel titulo="Alertas" descripcion="Lo que pide acción, primero lo crítico.">
          <ListaAlertas alertas={alertas} />
        </SeccionPanel>
      </div>
    </div>
  );
}
