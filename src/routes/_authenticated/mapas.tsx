import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { useChoppers, downloadCsv } from "@/lib/operaciones";
import { DIAS, useTurnos, turnoTexto, flotaInfo } from "@/lib/flota";
import { formatHora12 } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/mapas")({ head: () => ({meta:[{title:"Mapas semanales — Choppi Flota"},{name:"description",content:"Cobertura horaria y turnos semanales de la flota."},{property:"og:title",content:"Mapas semanales — Choppi Flota"},{property:"og:description",content:"Cobertura horaria y turnos semanales de la flota."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}]}), component:Mapas });
function Mapas(){
 const {data:choppers,isLoading,error}=useChoppers(); const {data:turnos}=useTurnos(); const [tipo,setTipo]=useState("Todos");
 const activos=(choppers??[]).filter(c=>c.estado==="Activo"&&(tipo==="Todos"||c.tipo===tipo));
 const coverage=(ciudad:string,dia:typeof DIAS[number]["campo"],hora:number)=>{
  const conectados:string[]=[]; const breakList:string[]=[];
  for(const c of activos.filter(c=>ciudad==="Caracas"?["CC","MC"].includes(c.flota??""):["CG","MG"].includes(c.flota??""))){
   const t=turnos?.find(t=>t.codigo===c[dia]); if(!t?.cuenta_cobertura||!t.hora_inicio||!t.hora_fin) continue;
   const minute=hora*60, start=Number(t.hora_inicio.slice(0,2))*60+Number(t.hora_inicio.slice(3,5)),end=Number(t.hora_fin.slice(0,2))*60+Number(t.hora_fin.slice(3,5));
   if(minute>=start&&minute<end){if(t.break_inicio&&t.break_fin&&minute>=Number(t.break_inicio.slice(0,2))*60+Number(t.break_inicio.slice(3,5))&&minute<Number(t.break_fin.slice(0,2))*60+Number(t.break_fin.slice(3,5)))breakList.push(c.nombre??"Sin nombre");else conectados.push(c.nombre??"Sin nombre");}
  }
  return {conectados,breakList};
 };
 const exportar=()=>downloadCsv("cobertura-semanal.csv",["Caracas","Guarenas-Guatire"].flatMap(ciudad=>Array.from({length:15},(_,i)=>i+7).flatMap(hora=>DIAS.map(d=>({ciudad,dia:d.largo,hora:formatHora12(`${hora}:00`),conectados:coverage(ciudad,d.campo,hora).conectados.length})))));
 return <AppLayout titulo="Mapas" breadcrumbs={["Inicio","Mapas"]} acciones={<Button variant="outline" onClick={exportar}>Exportar CSV</Button>}>
 <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Cobertura por hora</h2><p className="text-sm text-muted-foreground">Personal activo disponible, sin contar descansos.</p></div><Tabs value={tipo} onValueChange={setTipo}><TabsList><TabsTrigger value="Todos">Fijos + Regulares</TabsTrigger><TabsTrigger value="Fijo">Fijos</TabsTrigger><TabsTrigger value="Regular">Regulares</TabsTrigger></TabsList></Tabs></div>
 {error&&<p role="alert" className="text-destructive">No se pudo cargar la cobertura.</p>}{isLoading?<Skeleton className="h-80"/>:<div className="grid gap-6 xl:grid-cols-2">{["Caracas","Guarenas-Guatire"].map(ciudad=><section key={ciudad}><h3 className="mb-3 text-lg font-bold">{ciudad}</h3><Card className="overflow-x-auto p-0"><table className="w-full min-w-[550px] text-center text-xs"><thead><tr className="border-b bg-muted"><th className="p-2 text-left">Hora</th>{DIAS.map(d=><th key={d.campo} className="p-2">{d.corto}</th>)}</tr></thead><tbody>{Array.from({length:15},(_,i)=>i+7).map(h=><tr key={h} className="border-b last:border-0"><th className="p-2 text-left font-mono">{formatHora12(`${h}:00`)}</th>{DIAS.map(d=>{const x=coverage(ciudad,d.campo,h);return <td key={d.campo} className="p-1"><div tabIndex={0} title={`${d.largo} ${formatHora12(`${h}:00`)} · Conectados: ${x.conectados.join(", ")||"Nadie"}. En descanso: ${x.breakList.join(", ")||"Nadie"}`} className={`rounded-md px-2 py-2 font-bold outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring ${x.conectados.length===0?"bg-heat-0/15 text-state-error":x.conectados.length===1?"bg-heat-1/30":x.conectados.length===2?"bg-heat-2/30":"bg-heat-3/30"}`}>{x.conectados.length}</div></td>})}</tr>)}<tr className="font-bold"><th className="p-2 text-left">Horas sin nadie</th>{DIAS.map(d=><td key={d.campo}>{Array.from({length:15},(_,i)=>i+7).filter(h=>coverage(ciudad,d.campo,h).conectados.length===0).length}</td>)}</tr></tbody></table></Card></section>)}</div>}
 <p className="text-xs text-muted-foreground">0 sin cobertura · 1 cobertura baja · 2 cobertura media · 3+ cobertura alta. Toca una celda para ver quién está disponible o en descanso.</p>
 <section><h2 className="mb-3 text-xl font-bold">Horario por chopper</h2><div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b bg-muted"><th className="p-3">Chopper</th>{DIAS.map(d=><th key={d.campo} className="p-3">{d.corto}</th>)}<th className="p-3">Horas/sem.</th></tr></thead><tbody>{activos.map(c=><tr key={c.id} className="border-b last:border-0"><th className="p-3"><span className={`mr-2 inline-block size-2 rounded-full ${flotaInfo(c.flota).clase}`}/>{c.nombre}<span className="block text-xs text-muted-foreground">{c.codigo} · {flotaInfo(c.flota).nombre}</span></th>{DIAS.map(d=><td key={d.campo} className={`p-3 text-xs ${!c[d.campo]?"text-state-error":""}`}>{turnoTexto(c[d.campo],turnos)}</td>)}<td className="p-3 font-bold">{c.horas_semana}</td></tr>)}{!activos.length&&<tr><td colSpan={9} className="p-8 text-center text-muted-foreground">No hay choppers activos en esta selección.</td></tr>}</tbody></table></div></section></div></AppLayout>;
}
