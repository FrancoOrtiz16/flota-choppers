import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { createContext, useContext, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { diaCaracas, formatFecha, fechaLarga, formatFechaHora, nombreMes, saludo, formatUSD } from "@/lib/format";
import { useChoppers, useDebts, STAGES } from "@/lib/operaciones";
import { useAlertasStock } from "@/lib/stock";
import { FLOTAS, useTurnos } from "@/lib/flota";
import { semanaPasada } from "@/lib/feedback";
import { semanaReunionActual } from "@/lib/reunion";
import { MIN_PEDIDOS_FILL, useMetricasComercios } from "@/lib/comercios";
import { choquesDeBreak, useAjustesOperacion, useDemanda } from "@/lib/cobertura";
import { useCasosAbiertos } from "@/lib/calidad";
import { EnviarSlack } from "@/components/pedidos/EnviarSlack";
import { EnviarActivosSlack } from "@/components/flota/EnviarActivosSlack";
import { Button } from "@/components/ui/button";
import { PedidosEnLoteResumen } from "@/components/resumen/PedidosEnLote";
import { PanelEjecutivo, type ResumenAreas } from "@/components/resumen/PanelEjecutivo";
import type { Alerta } from "@/components/panel/Panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
export const Route=createFileRoute("/_authenticated/")({head:()=>({meta:[{title:"Resumen — Choppi Flota"},{name:"description",content:"Indicadores de flota, cobertura, deudas y tiempos de entrega."},{property:"og:title",content:"Resumen — Choppi Flota"},{property:"og:description",content:"Indicadores de flota, cobertura, deudas y tiempos de entrega."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}]}),component:Resumen});
function Resumen(){
 const {esAdmin}=useAuth();
 // Por defecto la última semana completa: así la variación compara dos semanas cerradas.
 const [tipo,setTipo]=useState<Tipo>("semana");const [mes,setMes]=useState(()=>sumarDias(semanaActual(),-7));
 const cambiarTipo=(t:Tipo)=>{setTipo(t);setMes(t==="mes"?mesActual():sumarDias(semanaActual(),-7));};
 const {data:flota,error:fError}=useChoppers();const {data:deudas,error:dError}=useDebts();const activos=(flota??[]).filter(c=>c.estado==="Activo");const alertasStock=useAlertasStock();
 // Comercios con fill rate bajo el umbral la semana pasada (con suficientes pedidos) y breaks fijos en horas pico.
 const sem=semanaPasada();const {data:metricasCom}=useMetricasComercios(sem.desde,sem.hasta);const {data:ajustes}=useAjustesOperacion();
 const fillMinimo=ajustes?.fill_rate_minimo??90;
 const fillBajo=(metricasCom??[]).filter(m=>m.con_fill_rate>=MIN_PEDIDOS_FILL&&m.fill_rate!=null&&Number(m.fill_rate)<fillMinimo).length;
 const {data:turnos}=useTurnos();const {data:demanda}=useDemanda(semanaReunionActual());const choques=esAdmin?choquesDeBreak(activos,turnos,demanda).length:0;const {data:casosAbiertos}=useCasosAbiertos();
 const conSaldo=(deudas??[]).filter(d=>Number(d.saldo)>0);
 const areas:ResumenAreas={activos:activos.length,sinHorario:activos.filter(c=>c.alerta_sin_horario).length,porConfirmar:activos.filter(c=>c.alerta_por_confirmar).length,
  saldo:conSaldo.reduce((a,d)=>a+Number(d.saldo),0),vencido:conSaldo.reduce((a,d)=>a+Number(d.monto_vencido??0),0),choppersConDeuda:new Set(conSaldo.map(d=>d.chopper_id)).size,
  casosAbiertos:casosAbiertos??0,comerciosFillBajo:fillBajo,fillMinimo,alertasStock:alertasStock.reduce((a,x)=>a+Number(x.value||0),0)};
 // Alertas con su gravedad: crítico = dinero vencido, stock negativo o pérdidas; atención = lo demás. Las que están en 0 no salen.
 const retiradosConDeuda=(deudas??[]).filter(d=>d.estado_deuda==="Retirado con deuda").length;
 const alertas:Alerta[]=([
  {etiqueta:"Cuotas vencidas por cobrar",valor:formatUSD(areas.vencido),n:areas.vencido,nivel:"critico",to:"/deudas",area:"Cobranza"},
  {etiqueta:"Retirados con deuda",valor:retiradosConDeuda,n:retiradosConDeuda,nivel:"critico",to:"/deudas",area:"Cobranza"},
  {etiqueta:"Activos sin horario",valor:areas.sinHorario,n:areas.sinHorario,nivel:"atencion",to:"/flota",area:"Operación"},
  {etiqueta:"Días por confirmar",valor:areas.porConfirmar,n:areas.porConfirmar,nivel:"atencion",to:"/flota",area:"Operación"},
  ...(esAdmin?[{etiqueta:"Breaks en horas pico",valor:choques,n:choques,nivel:"atencion" as const,to:"/turnos",area:"Operación"}]:[]),
  {etiqueta:`Comercios con fill rate bajo ${fillMinimo} % (semana pasada)`,valor:fillBajo,n:fillBajo,nivel:"atencion",to:"/comercios",area:"Calidad"},
  {etiqueta:"Casos de calificación baja abiertos",valor:areas.casosAbiertos,n:areas.casosAbiertos,nivel:"atencion",to:"/incidencias",area:"Calidad"},
  ...alertasStock.map(a=>({etiqueta:a.label,valor:a.value,n:Number(a.value||0),nivel:(/negativo|diferencia/i.test(a.label)?"critico":"atencion") as "critico"|"atencion",to:a.to,area:"Inventario"})),
 ] as (Alerta&{n:number})[]).filter(a=>a.n>0);
 const actual=tipo==="mes"?mesActual():semanaActual();
 return <TipoCtx.Provider value={tipo}><AppLayout titulo="Resumen" breadcrumbs={["Inicio"]} acciones={<div className="flex flex-wrap gap-2"><EnviarActivosSlack zona="caracas"/><EnviarActivosSlack zona="guarenas"/></div>}><div className="space-y-6">
  {(fError||dError)&&<p role="alert" className="text-destructive">Algunos indicadores no se pudieron cargar.</p>}
  <SelectorMes mes={mes} onMes={setMes} tipo={tipo} onTipo={cambiarTipo}/>
  <Tabs defaultValue="panel" className="space-y-6">
   <TabsList><TabsTrigger value="panel">Panel</TabsTrigger><TabsTrigger value="detalle">Detalle de pedidos y flota</TabsTrigger></TabsList>
   <TabsContent value="panel"><PanelEjecutivo tipo={tipo} periodo={mes} enCurso={mes===actual} areas={areas} alertas={alertas}/></TabsContent>
   <TabsContent value="detalle" className="space-y-8">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"><div className="rounded-xl border bg-card p-5 shadow-card"><p className="text-sm text-muted-foreground">Choppers activos</p><p className="metric-value">{activos.length}</p><p className="mt-1 text-xs text-muted-foreground">Hoy</p></div><ResumenEntregas mes={mes}/><TarjetaCancelados mes={mes}/></div>
    <section><h3 className="mb-3 text-xl font-bold">Flota por ciudad</h3><div className="overflow-x-auto rounded-xl border bg-card shadow-card"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-muted"><tr>{["Flota","Activos","Inactivos","Retirados","Fijos activos","Regulares activos","Horas semanales","Total"].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead><tbody>{FLOTAS.map(f=>{const rows=(flota??[]).filter(c=>c.flota===f.codigo);const active=rows.filter(c=>c.estado==="Activo");return <tr key={f.codigo} className="border-t"><th className="p-3">{f.nombre}</th><td className="p-3">{active.length}</td><td className="p-3">{rows.filter(c=>c.estado==="Inactivo").length}</td><td className="p-3">{rows.filter(c=>c.estado==="Retirado").length}</td><td className="p-3">{active.filter(c=>c.tipo==="Fijo").length}</td><td className="p-3">{active.filter(c=>c.tipo==="Regular").length}</td><td className="p-3">{active.reduce((a,c)=>a+Number(c.horas_semana),0)}</td><td className="p-3 font-bold">{rows.length}</td></tr>})}</tbody></table></div></section>
    <TiemposPorEtapa mes={mes}/><LotesPeriodo mes={mes}/><PedidosCancelados mes={mes}/><HistoricoMensual mes={mes} onMes={setMes}/>
   </TabsContent>
  </Tabs>
 </div></AppLayout></TipoCtx.Provider>}

// ---------- Pedidos por mes ----------
// Los contadores muestran el mes elegido (por defecto el actual: arrancan en 0 cada mes); los anteriores quedan en el histórico.
// Todo se calcula en la base por mes de creación del pedido, en hora de Caracas.
const mesActual = () => `${diaCaracas(new Date().toISOString()).slice(0, 7)}-01`;
type Tipo = "mes" | "semana";
const TipoCtx = createContext<Tipo>("mes");
const sumarDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const semanaActual = () => { const hoy = diaCaracas(new Date().toISOString()); const dow = (new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7; return sumarDias(hoy, -dow); };
const textoPeriodo = (tipo: Tipo, v: string) => tipo === "mes" ? nombreMes(v.slice(0, 7)) : `Semana del ${formatFecha(v)} al ${formatFecha(sumarDias(v, 6))}`;
function useTexto() { const tipo = useContext(TipoCtx); return { tipo, texto: (v: string) => textoPeriodo(tipo, v), actual: tipo === "mes" ? mesActual() : semanaActual(), nombre: tipo === "mes" ? "mes" : "semana" }; }
const porcentaje = (v: number | null | undefined) => (v == null ? "—" : `${Number(v).toLocaleString("es-VE", { maximumFractionDigits: 1 })} %`);
const minutos = (v: number | null | undefined) => (v == null ? "—" : Number(v).toFixed(1));

// Semanal: mismas reglas que el mensual, agrupado por lunes de la semana (hora de Caracas). Se normaliza a «mes» = inicio del periodo.
function useResumenMensual() {
  const tipo = useContext(TipoCtx);
  return useQuery({
    queryKey: ["orders", "resumen", tipo],
    queryFn: async () => {
      const [entregas, excluidos, cancelaciones, etapas] = tipo === "mes" ? await Promise.all([
        supabase.from("resumen_entregas_mensual").select("*"),
        supabase.from("resumen_estados_excluidos_mensual").select("*"),
        supabase.from("resumen_cancelaciones_mensual").select("*"),
        supabase.from("resumen_etapas_mensual").select("*"),
      ]) : (await Promise.all([
        supabase.from("resumen_entregas_semanal").select("*"),
        supabase.from("resumen_estados_excluidos_semanal").select("*"),
        supabase.from("resumen_cancelaciones_semanal").select("*"),
        supabase.from("resumen_etapas_semanal").select("*"),
      ])).map((r) => ({ ...r, data: (r.data ?? []).map((f: { semana: string | null }) => ({ ...f, mes: f.semana })) })) as unknown as [any, any, any, any];
      for (const r of [entregas, excluidos, cancelaciones, etapas]) if (r.error) throw r.error;
      return { entregas: (entregas.data ?? []) as any[], excluidos: (excluidos.data ?? []) as any[], cancelaciones: (cancelaciones.data ?? []) as any[], etapas: (etapas.data ?? []) as any[] };
    },
  });
}

function SelectorMes({ mes, onMes, tipo, onTipo }: { mes: string; onMes: (m: string) => void; tipo: Tipo; onTipo: (t: Tipo) => void }) {
  const { data } = useResumenMensual();
  const { texto: textoMes, actual, nombre } = useTexto();
  const meses = [...new Set([actual, mes, ...(data?.cancelaciones ?? []).map((c: { mes: string | null }) => c.mes).filter((m): m is string => !!m)])].sort().reverse();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h3 className="text-xl font-bold">Pedidos {tipo === "mes" ? `de ${textoMes(mes).toLowerCase()}` : `· ${textoMes(mes).toLowerCase()}`}</h3>
      <Button variant="outline" size="sm" asChild><Link to="/reunion" search={{ semana: tipo === "semana" ? mes : semanaActual() }}>Ver reunión semanal</Link></Button>
      <Select value={tipo} onValueChange={(v) => onTipo(v as Tipo)}>
        <SelectTrigger className="w-36" aria-label="Ver por"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="semana">Por semana</SelectItem><SelectItem value="mes">Por mes</SelectItem></SelectContent>
      </Select>
      <Select value={mes} onValueChange={onMes}>
        <SelectTrigger className="w-72" aria-label={nombre}><SelectValue /></SelectTrigger>
        <SelectContent>{meses.map((m) => <SelectItem key={m} value={m}>{textoMes(m)}{m === actual ? ` (${nombre} actual)` : ""}</SelectItem>)}</SelectContent>
      </Select>
      {mes !== actual && <button type="button" className="text-sm text-primary hover:underline" onClick={() => onMes(actual)}>{nombre === "mes" ? "Volver al mes actual" : "Volver a la semana actual"}</button>}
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
    <div className="rounded-xl border bg-card shadow-card p-5">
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
      <div className="rounded-xl border bg-card shadow-card p-5">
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
    <div className="rounded-xl border bg-card shadow-card p-5">
      <p className="text-sm text-muted-foreground">Pedidos cancelados</p>
      <p className="metric-value">{total?.cancelados ?? 0} <small className="text-sm font-normal text-muted-foreground">({porcentaje(total?.porcentaje_cancelados)})</small></p>
      <p className="mt-1 text-xs text-muted-foreground">
        ASAP {asap?.cancelados ?? 0} ({porcentaje(asap?.porcentaje_cancelados)}) · Programados {prog?.cancelados ?? 0} ({porcentaje(prog?.porcentaje_cancelados)})
      </p>
      <p className="mt-1 text-xs text-muted-foreground">De {total?.pedidos ?? 0} pedidos del periodo</p>
      {!!total?.sin_fondos && <p className="mt-1 text-xs text-muted-foreground">{total.sin_fondos} por pago no validado (no cuentan en el %)</p>}
    </div>
  );
}

// Pedidos en cola del mismo cliente del periodo elegido (semana o mes), por fecha de entrega.
function LotesPeriodo({ mes }: { mes: string }) {
  const { tipo } = useTexto();
  const hasta = tipo === "semana" ? sumarDias(mes, 6) : (() => { const d = new Date(`${mes}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10); })();
  return <PedidosEnLoteResumen desde={mes} hasta={hasta} />;
}

function TiemposPorEtapa({ mes }: { mes: string }) {
  const { data } = useResumenMensual();
  const { texto: textoMes } = useTexto();
  const fila = data?.etapas.find((f) => f.mes === mes);
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold">Tiempos por etapa · {textoMes(mes).toLowerCase()}</h3>
        <EnviarSlack />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {STAGES.map((s) => (
          <div key={s.key} className="rounded-xl border bg-card shadow-card p-4">
            <p className="text-xs text-muted-foreground">{s.name}</p>
            <p className="text-xl font-bold">{minutos(fila?.[s.key])} <small className="text-xs font-normal">min</small></p>
            {s.key !== "espera_asignacion" && <p className="text-xs text-muted-foreground" title="Sin los pedidos con esta etapa justificada">Sin justificadas: {minutos(fila?.[`${s.key}_sin_justificadas`])} min</p>}
          </div>
        ))}
      </div>
      {!!fila?.pedidos_justificados && (
        <p className="mt-2 text-sm text-muted-foreground">
          {fila.pedidos_justificados} {fila.pedidos_justificados === 1 ? "pedido tiene" : "pedidos tienen"} alguna etapa justificada. «Real» es el promedio de todos los pedidos; «Sin justificadas» deja fuera, en cada etapa, los pedidos con esa etapa justificada.
        </p>
      )}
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
  const { tipo, texto: textoMes } = useTexto();
  const { data: lista = [] } = useQuery({
    queryKey: ["orders", "cancelados", tipo, mes],
    queryFn: async () => {
      const { data, error } = await supabase.from("pedidos_cancelados").select("*").eq(tipo === "mes" ? "mes" : "semana", mes).order("fecha", { ascending: false }).limit(1000);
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
        <div className="rounded-xl border bg-card shadow-card p-4">
          <p className="mb-2 text-sm font-semibold">Por motivo</p>
          <ul className="space-y-1 text-sm">
            {motivos.slice(0, 8).map(([m, n]) => (
              <li key={m} className="flex justify-between gap-3"><span className="truncate" title={m}>{m}{m.trim().toLowerCase() === "payment_not_validated" && <span className="text-muted-foreground"> · no cuenta en el %</span>}</span><span className="tabular-nums text-muted-foreground">{n} · {porcentaje((n / lista.length) * 100)}</span></li>
            ))}
          </ul>
        </div>
        <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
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
  const { texto: textoMes, actual, nombre } = useTexto();
  const meses = [...new Set((data?.cancelaciones ?? []).map((c) => c.mes).filter((m): m is string => !!m))].sort().reverse();
  if (!meses.length) return null;
  const entrega = (m: string, t: string) => data?.entregas.find((f) => f.mes === m && f.tipo_programacion === t);
  const cancel = (m: string) => data?.cancelaciones.find((f) => f.mes === m && f.tipo_programacion === "total");
  return (
    <section>
      <h3 className="mb-3 text-xl font-bold">Histórico por {nombre}</h3>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-muted"><tr>{[nombre === "mes" ? "Mes" : "Semana", "Pedidos", "Entregados", "ASAP prom.", "Programados prom.", "Cancelados"].map((t) => <th key={t} className="p-3">{t}</th>)}</tr></thead>
          <tbody>
            {meses.map((m) => {
              const a = entrega(m, "asap"), p = entrega(m, "programmed"), c = cancel(m);
              return (
                <tr key={m} className={`cursor-pointer border-t hover:bg-muted ${m === mes ? "bg-primary/5 font-medium" : ""}`} onClick={() => { onMes(m); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                  <td className="p-3">{textoMes(m)}{m === actual ? <span className="text-xs text-muted-foreground"> · actual</span> : ""}</td>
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
