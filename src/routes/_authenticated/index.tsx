import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { diaCaracas, fechaLarga, formatFechaHora, nombreMes, saludo, formatUSD } from "@/lib/format";
import { useChoppers, useDebts, STAGES } from "@/lib/operaciones";
import { useAlertasStock } from "@/lib/stock";
import { FLOTAS } from "@/lib/flota";
import { EnviarSlack } from "@/components/pedidos/EnviarSlack";
import { EnviarActivosSlack } from "@/components/flota/EnviarActivosSlack";
export const Route=createFileRoute("/_authenticated/")({head:()=>({meta:[{title:"Resumen — Choppi Flota"},{name:"description",content:"Indicadores de flota, cobertura, deudas y tiempos de entrega."},{property:"og:title",content:"Resumen — Choppi Flota"},{property:"og:description",content:"Indicadores de flota, cobertura, deudas y tiempos de entrega."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}]}),component:Resumen});
function Resumen(){const {perfil}=useAuth();const [mes,setMes]=useState(mesActual);const {data:flota,error:fError}=useChoppers();const {data:deudas,error:dError}=useDebts();const activos=(flota??[]).filter(c=>c.estado==="Activo");const alertasStock=useAlertasStock();const alerts=[{label:"Activos sin horario",value:activos.filter(c=>c.alerta_sin_horario).length,to:"/flota" as const},{label:"Días por confirmar",value:activos.filter(c=>c.alerta_por_confirmar).length,to:"/flota" as const},{label:"Choppers con deuda",value:new Set((deudas??[]).filter(d=>Number(d.saldo)>0).map(d=>d.chopper_id)).size,to:"/deudas" as const},{label:"Retirados con deuda",value:(deudas??[]).filter(d=>d.estado_deuda==="Retirado con deuda").length,to:"/deudas" as const},{label:"Cuotas pendientes",value:(deudas??[]).reduce((a,d)=>a+Number(d.cuotas_pendientes??0),0),to:"/deudas" as const},{label:"Saldo pendiente",value:formatUSD((deudas??[]).reduce((a,d)=>a+Number(d.saldo),0)),to:"/deudas" as const},...alertasStock];return <AppLayout titulo="Resumen" breadcrumbs={["Inicio"]}><div className="space-y-8"><div><h2 className="text-2xl font-bold">{saludo()}, {perfil?.nombre||"bienvenido"}</h2><p className="text-sm text-muted-foreground first-letter:uppercase">{fechaLarga()}</p></div>{(fError||dError)&&<p role="alert" className="text-destructive">Algunos indicadores no se pudieron cargar.</p>}<SelectorMes mes={mes} onMes={setMes}/><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"><div className="rounded-xl border bg-card p-5"><p className="text-sm text-muted-foreground">Choppers activos</p><p className="metric-value">{activos.length}</p><p className="mt-1 text-xs text-muted-foreground">Hoy</p><EnviarActivosSlack className="mt-3"/></div><ResumenEntregas mes={mes}/><TarjetaCancelados mes={mes}/></div><section><h3 className="mb-3 text-xl font-bold">Flota por ciudad</h3><div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-muted"><tr>{["Flota","Activos","Inactivos","Retirados","Fijos activos","Regulares activos","Horas semanales","Total"].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead><tbody>{FLOTAS.map(f=>{const rows=(flota??[]).filter(c=>c.flota===f.codigo);const active=rows.filter(c=>c.estado==="Activo");return <tr key={f.codigo} className="border-t"><th className="p-3">{f.nombre}</th><td className="p-3">{active.length}</td><td className="p-3">{rows.filter(c=>c.estado==="Inactivo").length}</td><td className="p-3">{rows.filter(c=>c.estado==="Retirado").length}</td><td className="p-3">{active.filter(c=>c.tipo==="Fijo").length}</td><td className="p-3">{active.filter(c=>c.tipo==="Regular").length}</td><td className="p-3">{active.reduce((a,c)=>a+Number(c.horas_semana),0)}</td><td className="p-3 font-bold">{rows.length}</td></tr>})}</tbody></table></div></section><section><h3 className="mb-3 text-xl font-bold">Alertas</h3><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{alerts.map(a=><Link key={a.label} to={a.to} search={a.to==="/flota"?{q:undefined}:{}} className="flex items-center justify-between rounded-xl border bg-card p-5 transition-colors hover:bg-muted"><span className="text-sm">{a.label}</span><strong className="text-lg">{a.value}</strong></Link>)}</div></section><TiemposPorEtapa mes={mes}/><PedidosCancelados mes={mes}/><HistoricoMensual mes={mes} onMes={setMes}/></div></AppLayout>}

// ---------- Pedidos por mes ----------
// Los contadores muestran el mes elegido (por defecto el actual: arrancan en 0 cada mes); los anteriores quedan en el histórico.
// Todo se calcula en la base por mes de creación del pedido, en hora de Caracas.
const mesActual = () => `${diaCaracas(new Date().toISOString()).slice(0, 7)}-01`;
const textoMes = (mes: string) => nombreMes(mes.slice(0, 7));
const porcentaje = (v: number | null | undefined) => (v == null ? "—" : `${Number(v).toLocaleString("es-VE", { maximumFractionDigits: 1 })} %`);
const minutos = (v: number | null | undefined) => (v == null ? "—" : Number(v).toFixed(1));

function useResumenMensual() {
  return useQuery({
    queryKey: ["orders", "resumen-mensual"],
    queryFn: async () => {
      const [entregas, excluidos, cancelaciones, etapas] = await Promise.all([
        supabase.from("resumen_entregas_mensual").select("*"),
        supabase.from("resumen_estados_excluidos_mensual").select("*"),
        supabase.from("resumen_cancelaciones_mensual").select("*"),
        supabase.from("resumen_etapas_mensual").select("*"),
      ]);
      for (const r of [entregas, excluidos, cancelaciones, etapas]) if (r.error) throw r.error;
      return { entregas: entregas.data ?? [], excluidos: excluidos.data ?? [], cancelaciones: cancelaciones.data ?? [], etapas: etapas.data ?? [] };
    },
  });
}

function SelectorMes({ mes, onMes }: { mes: string; onMes: (m: string) => void }) {
  const { data } = useResumenMensual();
  const actual = mesActual();
  const meses = [...new Set([actual, mes, ...(data?.cancelaciones ?? []).map((c) => c.mes).filter((m): m is string => !!m)])].sort().reverse();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h3 className="text-xl font-bold">Pedidos de {textoMes(mes).toLowerCase()}</h3>
      <Select value={mes} onValueChange={onMes}>
        <SelectTrigger className="w-56" aria-label="Mes"><SelectValue /></SelectTrigger>
        <SelectContent>{meses.map((m) => <SelectItem key={m} value={m}>{textoMes(m)}{m === actual ? " (mes actual)" : ""}</SelectItem>)}</SelectContent>
      </Select>
      {mes !== actual && <button type="button" className="text-sm text-primary hover:underline" onClick={() => onMes(actual)}>Volver al mes actual</button>}
    </div>
  );
}

// Entregas del mes separadas en ASAP y programados.
// ASAP: de la creación a la entrega. Programados: de la asignación al chopper a la entrega (la creación puede ser días antes).
function ResumenEntregas({ mes }: { mes: string }) {
  const { data } = useResumenMensual();
  const tipo = (t: string) => data?.entregas.find((f) => f.mes === mes && f.tipo_programacion === t);
  const asap = tipo("asap");
  const prog = tipo("programmed");
  const total = Number(asap?.entregados ?? 0) + Number(prog?.entregados ?? 0);
  const sinEstado = Number(asap?.sin_estado_origen ?? 0) + Number(prog?.sin_estado_origen ?? 0);
  const excluidos = (data?.excluidos ?? []).filter((x) => x.mes === mes);
  const tiempo = (f: typeof asap, titulo: string, detalle: string) => (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">{titulo}</p>
      <p className="metric-value">{minutos(f?.promedio_min)} <small className="text-sm font-normal">min</small></p>
      <p className="mt-1 text-xs text-muted-foreground">
        {detalle}{f?.mediana_min != null ? ` · mediana ${minutos(f.mediana_min)} min` : ""}
        {f?.sin_tiempo_valido ? ` · ${f.sin_tiempo_valido} sin horas válidas, no promedian` : ""}
      </p>
    </div>
  );
  return (
    <>
      <div className="rounded-xl border bg-card p-5">
        <p className="text-sm text-muted-foreground">Pedidos entregados</p>
        <p className="metric-value">{total}</p>
        <p className="mt-1 text-xs text-muted-foreground">ASAP {asap?.entregados ?? 0} · Programados {prog?.entregados ?? 0}</p>
        {excluidos.length > 0 && (
          <p className="mt-1 text-xs text-state-inactivo" title="Tienen hora de entrega, pero el sistema de origen no los informa como completados.">
            No se cuentan: {excluidos.map((x) => `${x.pedidos} «${x.estado_origen}»`).join(", ")}
          </p>
        )}
        {sinEstado > 0 && <p className="mt-1 text-xs text-muted-foreground">{sinEstado} sin estado del sistema (cargados a mano o por archivo)</p>}
      </div>
      {tiempo(asap, "Entrega ASAP promedio", "De la creación a la entrega")}
      {tiempo(prog, "Programados promedio", "De la asignación a la entrega")}
    </>
  );
}

function TarjetaCancelados({ mes }: { mes: string }) {
  const { data } = useResumenMensual();
  const fila = (t: string) => data?.cancelaciones.find((f) => f.mes === mes && f.tipo_programacion === t);
  const total = fila("total");
  const asap = fila("asap");
  const prog = fila("programmed");
  return (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">Pedidos cancelados</p>
      <p className="metric-value">{total?.cancelados ?? 0} <small className="text-sm font-normal text-muted-foreground">({porcentaje(total?.porcentaje_cancelados)})</small></p>
      <p className="mt-1 text-xs text-muted-foreground">
        ASAP {asap?.cancelados ?? 0} ({porcentaje(asap?.porcentaje_cancelados)}) · Programados {prog?.cancelados ?? 0} ({porcentaje(prog?.porcentaje_cancelados)})
      </p>
      <p className="mt-1 text-xs text-muted-foreground">De {total?.pedidos ?? 0} pedidos del mes</p>
      {!!total?.sin_fondos && <p className="mt-1 text-xs text-muted-foreground">{total.sin_fondos} por pago no validado (no cuentan en el %)</p>}
    </div>
  );
}

function TiemposPorEtapa({ mes }: { mes: string }) {
  const { data } = useResumenMensual();
  const fila = data?.etapas.find((f) => f.mes === mes);
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold">Tiempos por etapa · {textoMes(mes).toLowerCase()}</h3>
        <EnviarSlack />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {STAGES.map((s) => (
          <div key={s.key} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{s.name}</p>
            <p className="text-xl font-bold">{minutos(fila?.[s.key])} <small className="text-xs font-normal">min</small></p>
          </div>
        ))}
      </div>
      {!!fila?.reasignados && (
        <p className="mt-2 text-sm text-muted-foreground">
          {fila.reasignados} {fila.reasignados === 1 ? "pedido reasignado" : "pedidos reasignados"}{fila.tiempo_reasignacion != null && ` · ${minutos(fila.tiempo_reasignacion)} min en promedio entre la primera asignación y la del chopper que entregó`}. Cada etapa cuenta solo para el chopper que la hizo.
        </p>
      )}
    </section>
  );
}

function PedidosCancelados({ mes }: { mes: string }) {
  const [abierto, setAbierto] = useState(false);
  const { data: lista = [] } = useQuery({
    queryKey: ["orders", "cancelados", mes],
    queryFn: async () => {
      const { data, error } = await supabase.from("pedidos_cancelados").select("*").eq("mes", mes).order("fecha", { ascending: false }).limit(1000);
      if (error) throw error;
      return data;
    },
  });
  if (!lista.length) return null;
  const motivos = [...lista.reduce((m, p) => m.set(p.motivo ?? "Sin motivo", (m.get(p.motivo ?? "Sin motivo") ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);
  const visibles = abierto ? lista : lista.slice(0, 10);
  return (
    <section>
      <h3 className="mb-3 text-xl font-bold">Pedidos cancelados · {textoMes(mes).toLowerCase()}</h3>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 text-sm font-semibold">Por motivo</p>
          <ul className="space-y-1 text-sm">
            {motivos.slice(0, 8).map(([m, n]) => (
              <li key={m} className="flex justify-between gap-3"><span className="truncate" title={m}>{m}{m.trim().toLowerCase() === "payment_not_validated" && <span className="text-muted-foreground"> · no cuenta en el %</span>}</span><span className="tabular-nums text-muted-foreground">{n} · {porcentaje((n / lista.length) * 100)}</span></li>
            ))}
          </ul>
        </div>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-muted"><tr>{["Pedido", "Fecha", "Tipo", "Chopper", "Comercio", "Motivo"].map((t) => <th key={t} className="p-3">{t}</th>)}</tr></thead>
            <tbody>
              {visibles.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="p-3 font-medium">{p.codigo_pedido}</td>
                  <td className="whitespace-nowrap p-3">{formatFechaHora(p.fecha)}</td>
                  <td className="p-3">{p.tipo_programacion === "programmed" ? "Programado" : "ASAP"}</td>
                  <td className="p-3">{p.chopper_id ? <Link to="/flota/$id" params={{ id: p.chopper_id }} className="text-primary hover:underline">{p.chopper_nombre}</Link> : <span className="text-muted-foreground">Sin chopper</span>}</td>
                  <td className="p-3">{p.comercio}</td>
                  <td className="p-3">{p.motivo}{p.sin_fondos && <span className="block text-xs text-muted-foreground">No cuenta en el %</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {lista.length > 10 && (
            <button type="button" className="w-full border-t p-3 text-sm text-primary hover:bg-muted" onClick={() => setAbierto(!abierto)}>
              {abierto ? "Ver menos" : `Ver los ${lista.length} cancelados`}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// Histórico: una fila por mes con lo principal; al tocar un mes, los contadores de arriba pasan a ese mes.
function HistoricoMensual({ mes, onMes }: { mes: string; onMes: (m: string) => void }) {
  const { data } = useResumenMensual();
  const meses = [...new Set((data?.cancelaciones ?? []).map((c) => c.mes).filter((m): m is string => !!m))].sort().reverse();
  if (!meses.length) return null;
  const entrega = (m: string, t: string) => data?.entregas.find((f) => f.mes === m && f.tipo_programacion === t);
  const cancel = (m: string) => data?.cancelaciones.find((f) => f.mes === m && f.tipo_programacion === "total");
  return (
    <section>
      <h3 className="mb-3 text-xl font-bold">Histórico por mes</h3>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-muted"><tr>{["Mes", "Pedidos", "Entregados", "ASAP prom.", "Programados prom.", "Cancelados"].map((t) => <th key={t} className="p-3">{t}</th>)}</tr></thead>
          <tbody>
            {meses.map((m) => {
              const a = entrega(m, "asap"), p = entrega(m, "programmed"), c = cancel(m);
              return (
                <tr key={m} className={`cursor-pointer border-t hover:bg-muted ${m === mes ? "bg-primary/5 font-medium" : ""}`} onClick={() => { onMes(m); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                  <td className="p-3">{textoMes(m)}{m === mesActual() ? <span className="text-xs text-muted-foreground"> · actual</span> : ""}</td>
                  <td className="p-3 tabular-nums">{c?.pedidos ?? 0}</td>
                  <td className="p-3 tabular-nums">{Number(a?.entregados ?? 0) + Number(p?.entregados ?? 0)} <span className="text-xs text-muted-foreground">({a?.entregados ?? 0} ASAP · {p?.entregados ?? 0} prog.)</span></td>
                  <td className="p-3 tabular-nums">{minutos(a?.promedio_min)} min</td>
                  <td className="p-3 tabular-nums">{minutos(p?.promedio_min)} min</td>
                  <td className="p-3 tabular-nums">{c?.cancelados ?? 0} ({porcentaje(c?.porcentaje_cancelados)})</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
