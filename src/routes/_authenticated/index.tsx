import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { fechaLarga, saludo, formatUSD } from "@/lib/format";
import { useChoppers, useDebts, useOrders, STAGES, average } from "@/lib/operaciones";
import { FLOTAS } from "@/lib/flota";
export const Route=createFileRoute("/_authenticated/")({head:()=>({meta:[{title:"Resumen — Choppi Flota"},{name:"description",content:"Indicadores de flota, cobertura, deudas y tiempos de entrega."},{property:"og:title",content:"Resumen — Choppi Flota"},{property:"og:description",content:"Indicadores de flota, cobertura, deudas y tiempos de entrega."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}]}),component:Resumen});
function Resumen(){const {perfil}=useAuth();const {data:flota,error:fError}=useChoppers();const {data:deudas,error:dError}=useDebts();const {data:pedidos}=useOrders();const activos=(flota??[]).filter(c=>c.estado==="Activo");const alerts=[{label:"Activos sin horario",value:activos.filter(c=>c.alerta_sin_horario).length,to:"/flota" as const},{label:"Días por confirmar",value:activos.filter(c=>c.alerta_por_confirmar).length,to:"/flota" as const},{label:"Choppers con deuda",value:new Set((deudas??[]).filter(d=>Number(d.saldo)>0).map(d=>d.chopper_id)).size,to:"/deudas" as const},{label:"Retirados con deuda",value:(deudas??[]).filter(d=>d.estado_deuda==="Retirado con deuda").length,to:"/deudas" as const},{label:"Cuotas pendientes",value:(deudas??[]).reduce((a,d)=>a+Number(d.cuotas_pendientes??0),0),to:"/deudas" as const},{label:"Saldo pendiente",value:formatUSD((deudas??[]).reduce((a,d)=>a+Number(d.saldo),0)),to:"/deudas" as const}];return <AppLayout titulo="Resumen" breadcrumbs={["Inicio"]}><div className="space-y-8"><div><h2 className="text-2xl font-bold">{saludo()}, {perfil?.nombre||"bienvenido"}</h2><p className="text-sm text-muted-foreground first-letter:uppercase">{fechaLarga()}</p></div>{(fError||dError)&&<p role="alert" className="text-destructive">Algunos indicadores no se pudieron cargar.</p>}<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-xl border bg-card p-5"><p className="text-sm text-muted-foreground">Choppers activos</p><p className="metric-value">{activos.length}</p></div><ResumenEntregas/></div><section><h3 className="mb-3 text-xl font-bold">Flota por ciudad</h3><div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-muted"><tr>{["Flota","Activos","Inactivos","Retirados","Fijos activos","Regulares activos","Horas semanales","Total"].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead><tbody>{FLOTAS.map(f=>{const rows=(flota??[]).filter(c=>c.flota===f.codigo);const active=rows.filter(c=>c.estado==="Activo");return <tr key={f.codigo} className="border-t"><th className="p-3">{f.nombre}</th><td className="p-3">{active.length}</td><td className="p-3">{rows.filter(c=>c.estado==="Inactivo").length}</td><td className="p-3">{rows.filter(c=>c.estado==="Retirado").length}</td><td className="p-3">{active.filter(c=>c.tipo==="Fijo").length}</td><td className="p-3">{active.filter(c=>c.tipo==="Regular").length}</td><td className="p-3">{active.reduce((a,c)=>a+Number(c.horas_semana),0)}</td><td className="p-3 font-bold">{rows.length}</td></tr>})}</tbody></table></div></section><section><h3 className="mb-3 text-xl font-bold">Alertas</h3><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{alerts.map(a=><Link key={a.label} to={a.to} search={a.to==="/flota"?{q:undefined}:{}} className="flex items-center justify-between rounded-xl border bg-card p-5 transition-colors hover:bg-muted"><span className="text-sm">{a.label}</span><strong className="text-lg">{a.value}</strong></Link>)}</div></section><section><h3 className="mb-3 text-xl font-bold">Tiempos de pedidos</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{STAGES.map(s=><div key={s.key} className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{s.name}</p><p className="text-xl font-bold">{average((pedidos??[]).map(p=>p[s.key]))?.toFixed(1)??"—"} <small className="text-xs font-normal">min</small></p></div>)}</div></section></div></AppLayout>}

// Entregas separadas en ASAP y programados, calculadas en la base (vista resumen_entregas).
// ASAP: de la creación a la entrega. Programados: de la asignación al chopper a la entrega (la creación puede ser días antes).
function ResumenEntregas() {
  const { data: filas } = useQuery({
    queryKey: ["orders", "resumen-entregas"],
    queryFn: async () => {
      const [r, e] = await Promise.all([
        supabase.from("resumen_entregas").select("*"),
        supabase.from("resumen_estados_excluidos").select("*").order("pedidos", { ascending: false }),
      ]);
      if (r.error) throw r.error;
      if (e.error) throw e.error;
      return { tipos: r.data, excluidos: e.data };
    },
  });
  const tipo = (t: string) => filas?.tipos.find((f) => f.tipo_programacion === t);
  const asap = tipo("asap");
  const prog = tipo("programmed");
  const total = Number(asap?.entregados ?? 0) + Number(prog?.entregados ?? 0);
  const sinEstado = Number(asap?.sin_estado_origen ?? 0) + Number(prog?.sin_estado_origen ?? 0);
  const excluidos = filas?.excluidos ?? [];
  const tiempo = (f: typeof asap, titulo: string, detalle: string) => (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">{titulo}</p>
      <p className="metric-value">{f?.promedio_min != null ? Number(f.promedio_min).toFixed(1) : "—"} <small className="text-sm font-normal">min</small></p>
      <p className="mt-1 text-xs text-muted-foreground">
        {detalle}{f?.mediana_min != null ? ` · mediana ${Number(f.mediana_min).toFixed(1)} min` : ""}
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
