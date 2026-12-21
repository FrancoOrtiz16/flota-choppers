import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatFecha, formatUSD } from "@/lib/format";
import { isoToday, usePayments, type Debt } from "@/lib/operaciones";
import { BarList, ChartCard, KpiCard, Tendencia } from "@/components/panel/Panel";

const SEMANAS = 12;
const lunes = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const masDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TRAMOS = [["1 a 7 días", 1, 7], ["8 a 30 días", 8, 30], ["31 a 60 días", 31, 60], ["Más de 60 días", 61, Infinity]] as const;

// Panel de cobranza: lo cobrado por semana, lo vencido por antigüedad, la deuda por concepto y quién debe más.
// Todo sale de debts_resumen, payments (abonos válidos) y debt_cuotas_estado.
export function CobranzaPanel({ deudas }: { deudas: Debt[] | undefined }) {
  const { data: pagos } = usePayments();
  const { data: vencidas } = useQuery({
    queryKey: ["debts", "vencidas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("debt_cuotas_estado").select("pendiente, dias_atraso").eq("estado", "Vencida").limit(5000);
      if (error) throw error;
      return data;
    },
  });

  const hoy = isoToday();
  const estaSemana = lunes(hoy);
  const semanas = Array.from({ length: SEMANAS }, (_, i) => masDias(estaSemana, -7 * (SEMANAS - 1 - i)));
  const cobrado = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pagos ?? []) if (!p.anulado) m.set(lunes(p.fecha), (m.get(lunes(p.fecha)) ?? 0) + Number(p.monto));
    return m;
  }, [pagos]);
  const mes = hoy.slice(0, 7);
  const mesAnterior = masDias(`${mes}-01`, -1).slice(0, 7);
  const cobradoMes = (m: string) => (pagos ?? []).filter((p) => !p.anulado && p.fecha.startsWith(m)).reduce((a, p) => a + Number(p.monto), 0);

  const activas = (deudas ?? []).filter((d) => Number(d.saldo) > 0);
  const porConcepto = [...activas.reduce((m, d) => m.set(d.concepto ?? "Otro", (m.get(d.concepto ?? "Otro") ?? 0) + Number(d.saldo)), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);
  const porChopper = [...activas.reduce((m, d) => {
    const k = d.chopper_id ?? "";
    const x = m.get(k) ?? { nombre: d.chopper_nombre ?? "—", codigo: d.chopper_codigo ?? "", saldo: 0, vencido: 0 };
    x.saldo += Number(d.saldo); x.vencido += Number(d.monto_vencido ?? 0);
    return m.set(k, x);
  }, new Map<string, { nombre: string; codigo: string; saldo: number; vencido: number }>())].sort((a, b) => b[1].saldo - a[1].saldo).slice(0, 8);
  const antiguedad = TRAMOS.map(([nombre, desde, hasta]) => ({
    clave: nombre, etiqueta: nombre,
    valor: (vencidas ?? []).filter((q) => (q.dias_atraso ?? 0) >= desde && (q.dias_atraso ?? 0) <= hasta).reduce((a, q) => a + Number(q.pendiente), 0),
  }));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard titulo="Cobrado esta semana" valor={formatUSD(cobrado.get(estaSemana) ?? 0)}
          variacion={{ actual: cobrado.get(estaSemana) ?? 0, anterior: cobrado.get(masDias(estaSemana, -7)) ?? 0, mejorSi: "sube", texto: "vs. semana anterior (en curso)" }} />
        <KpiCard titulo="Cobrado este mes" valor={formatUSD(cobradoMes(mes))}
          variacion={{ actual: cobradoMes(mes), anterior: cobradoMes(mesAnterior), mejorSi: "sube", texto: "vs. mes anterior (en curso)" }} />
        <KpiCard titulo="Cuotas vencidas" valor={(vencidas ?? []).length} tono={(vencidas ?? []).length ? "critico" : "normal"}
          detalle={formatUSD((vencidas ?? []).reduce((a, q) => a + Number(q.pendiente), 0))} />
        <KpiCard titulo="Deuda promedio" valor={formatUSD(activas.length ? activas.reduce((a, d) => a + Number(d.saldo), 0) / new Set(activas.map((d) => d.chopper_id)).size : 0)}
          detalle={`por chopper con deuda (${new Set(activas.map((d) => d.chopper_id)).size})`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard titulo="Cobrado por semana" descripcion={`Abonos válidos de las últimas ${SEMANAS} semanas`}>
          <Tendencia tipo="barras" nombre="Cobrado" formato={(n) => formatUSD(n)} datos={semanas.map((s) => ({ etiqueta: formatFecha(s).slice(0, 5), valor: cobrado.get(s) ?? 0 }))} />
        </ChartCard>
        <ChartCard titulo="Vencido por antigüedad" descripcion="Monto de las cuotas vencidas según los días de atraso">
          <BarList tono="critico" filas={antiguedad} formato={(n) => formatUSD(n)} vacio="No hay cuotas vencidas." />
        </ChartCard>
        <ChartCard titulo="Deuda pendiente por concepto">
          <BarList filas={porConcepto.map(([c, v]) => ({ clave: c, etiqueta: c, valor: v }))} formato={(n) => formatUSD(n)} vacio="No hay deudas con saldo." />
        </ChartCard>
        <ChartCard titulo="Choppers con más deuda" descripcion="Saldo pendiente; en rojo, lo vencido">
          <BarList filas={porChopper.map(([id, x]) => ({
            clave: id, etiqueta: <>{x.nombre} <span className="text-xs text-muted-foreground">{x.codigo}</span></>, valor: x.saldo, to: `/flota/${id}`,
            detalle: x.vencido ? <span className="text-state-error">{formatUSD(x.vencido)} vencido</span> : undefined,
          }))} formato={(n) => formatUSD(n)} vacio="No hay deudas con saldo." />
        </ChartCard>
      </div>
    </div>
  );
}
