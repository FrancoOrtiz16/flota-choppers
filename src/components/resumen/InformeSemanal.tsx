import { useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { ArrowDownWideNarrow, Download, Search, Users, PackageCheck, Package, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { FLOTAS } from "@/lib/flota";
import { formatFecha } from "@/lib/format";
import { downloadCsv, STAGES } from "@/lib/operaciones";
import type { InformeReunion, FilaReunion } from "@/lib/reunion";
import { Calificacion } from "@/components/pedidos/Calificacion";

const min = (v: number | null | undefined) => v == null ? "—" : `${v.toLocaleString("es-VE", { maximumFractionDigits: 1 })} min`;
const pct = (v: number | null | undefined) => v == null ? "—" : `${v.toLocaleString("es-VE", { maximumFractionDigits: 1 })} %`;
const num = (v: number | null | undefined) => v == null ? "—" : v.toLocaleString("es-VE", { maximumFractionDigits: 1 });

export function InformeSemanal({ informe }: { informe: InformeReunion }) {
  const [flota, setFlota] = useState("todas");
  const [buscar, setBuscar] = useState("");
  const [orden, setOrden] = useState("pedidos");
  const filas = informe.choppers.filter((c) => (flota === "todas" || c.flota === flota) && `${c.nombre} ${c.codigo}`.toLocaleLowerCase("es-VE").includes(buscar.toLocaleLowerCase("es-VE"))).sort((a, b) => orden === "nombre" ? a.nombre.localeCompare(b.nombre, "es") : Number(b[orden as keyof FilaReunion] ?? 0) - Number(a[orden as keyof FilaReunion] ?? 0));
  const asap = informe.entregas.find((e) => e.tipo_programacion === "asap");
  const prog = informe.entregas.find((e) => e.tipo_programacion === "programmed");
  const entregados = Number(asap?.entregados ?? 0) + Number(prog?.entregados ?? 0);
  const participantes = informe.choppers.filter((c) => c.codigo !== "—" && c.pedidos > 0).length;
  const sinChopper = informe.choppers.find((c) => c.codigo === "—");
  const visibles = new Set(filas.map((f) => f.codigo));
  const comentarios = informe.comentarios.filter((c) => visibles.has(c.codigo));
  const exportar = () => downloadCsv(`reunion-${informe.semana}.csv`, filas.map((c) => ({ Chopper: c.nombre, Código: c.codigo, Flota: c.flota, "Pedidos asignados finales": c.pedidos, Entregados: c.entregados, Cancelados: c.cancelados, "Otros estados": c.otros, "Participación %": c.participacion, ASAP: c.asap, Programados: c.programados, Reasignados: c.reasignados, "ASAP min": c.asap_min, "Programados min": c.programados_min, "Llegada min": c.llegada_comercio, "Selección min": c.seleccion_productos, "Caja min": c.caja_pago, "Entrega min": c.entrega_cliente, "Fill rate %": c.fill_rate, Calificación: c.calificacion })));
  return <div className="space-y-8">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{ titulo: "Pedidos de la semana", valor: informe.general.pedidos ?? 0, Icon: Package, detalle: "Todos los estados" }, { titulo: "Entregados", valor: entregados, Icon: PackageCheck, detalle: `${asap?.entregados ?? 0} ASAP · ${prog?.entregados ?? 0} programados` }, { titulo: "Cancelados", valor: informe.general.cancelados ?? 0, Icon: XCircle, detalle: `${pct(informe.general.porcentaje_cancelados)} del total` }, { titulo: "Choppers con pedidos", valor: participantes, Icon: Users, detalle: `${sinChopper?.pedidos ?? 0} pedidos sin chopper asociado` }].map(({ titulo, valor, Icon, detalle }) => <div key={titulo} className="rounded-lg border bg-card p-5"><div className="flex items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{titulo}</p><Icon className="size-5 text-primary" /></div><p className="metric-value">{valor.toLocaleString("es-VE")}</p><p className="text-xs text-muted-foreground">{detalle}</p></div>)}
    </div>
    {!!informe.general.sin_fondos && <p className="text-sm text-muted-foreground">{informe.general.sin_fondos} cancelaciones por pago no validado: se incluyen en el conteo, no en el porcentaje.</p>}
    <section className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="min-w-0"><h2 className="mb-4 text-xl font-bold">Pedidos por día</h2><div className="h-72 w-full"><ResponsiveContainer width="100%" height="100%"><BarChart data={informe.dias.map((d) => ({ ...d, fecha: formatFecha(d.dia).slice(0, 5) }))}><CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="fecha" stroke="var(--muted-foreground)" fontSize={12} /><YAxis allowDecimals={false} stroke="var(--muted-foreground)" fontSize={12} width={40}/><Tooltip contentStyle={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }}/><Legend /><Bar name="Pedidos" dataKey="pedidos" fill="var(--primary)" radius={[4,4,0,0]} /><Bar name="Entregados" dataKey="entregados" fill="var(--state-activo)" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div></div>
      <div><h2 className="mb-4 text-xl font-bold">Tiempos del equipo</h2><dl className="divide-y border-y"><div className="flex justify-between gap-3 py-3"><dt>Entrega ASAP</dt><dd className="font-bold tabular-nums">{min(asap?.promedio_min)}</dd></div><div className="flex justify-between gap-3 py-3"><dt>Entrega programada</dt><dd className="font-bold tabular-nums">{min(prog?.promedio_min)}</dd></div>{STAGES.map((s) => <div key={s.key} className="flex justify-between gap-3 py-3 text-sm"><dt className="text-muted-foreground">{s.name}</dt><dd className="shrink-0 tabular-nums">{min(informe.etapas[s.key])}</dd></div>)}</dl></div>
    </section>
    <section className="min-w-0"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Comparación entre choppers</h2><Button variant="outline" size="sm" onClick={exportar} disabled={!filas.length}><Download />CSV</Button></div>
      <div className="mb-4 flex flex-wrap gap-3"><div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3.5 size-4 text-muted-foreground"/><Input className="pl-9" placeholder="Buscar chopper…" aria-label="Buscar en la comparación" value={buscar} onChange={(e) => setBuscar(e.target.value)} /></div><Select value={flota} onValueChange={setFlota}><SelectTrigger className="w-full sm:w-64" aria-label="Flota de la comparación"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todas">Todas las flotas</SelectItem>{FLOTAS.map((f) => <SelectItem key={f.codigo} value={f.codigo}>{f.nombre}</SelectItem>)}</SelectContent></Select><Select value={orden} onValueChange={setOrden}><SelectTrigger className="w-full sm:w-48" aria-label="Ordenar comparación"><ArrowDownWideNarrow className="size-4"/><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pedidos">Más pedidos</SelectItem><SelectItem value="entregados">Más entregados</SelectItem><SelectItem value="cancelados">Más cancelados</SelectItem><SelectItem value="nombre">Nombre</SelectItem></SelectContent></Select></div>
      <Tabs defaultValue="pedidos"><TabsList className="mb-4"><TabsTrigger value="pedidos">Pedidos y participación</TabsTrigger><TabsTrigger value="tiempos">Tiempos y calidad</TabsTrigger></TabsList>
        <TabsContent value="pedidos"><Tabla filas={filas} tipo="pedidos" /></TabsContent><TabsContent value="tiempos"><Tabla filas={filas} tipo="tiempos" /></TabsContent>
      </Tabs>
      <p className="mt-3 text-xs text-muted-foreground">Semana por fecha de creación del pedido, de lunes a domingo en Caracas. Cada pedido se cuenta una sola vez con su último chopper asociado; los reasignados no duplican el total. Participación sobre todos los pedidos de la semana. Otros estados: no entregados ni cancelados. «—» indica que no hay mediciones válidas.</p>
    </section>
    <section className="min-w-0"><h2 className="mb-1 text-xl font-bold">Comentarios y calificaciones de clientes</h2><p className="mb-4 text-sm text-muted-foreground">{comentarios.length} pedidos con calificación o comentario{flota !== "todas" || buscar ? " (según los filtros de arriba)" : ""}.</p>
      <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-muted"><tr>{["Fecha", "Pedido", "Chopper", "Calificación"].map((c) => <th key={c} className="whitespace-nowrap p-3 font-semibold">{c}</th>)}</tr></thead><tbody>{comentarios.map((c, i) => <tr key={`${c.codigo_pedido}-${i}`} className="border-t align-top"><td className="whitespace-nowrap p-3">{formatFecha(c.fecha)}</td><td className="whitespace-nowrap p-3 font-mono text-xs">{c.codigo_pedido}</td><td className="min-w-40 p-3"><span className="block">{c.nombre}</span><span className="text-xs text-muted-foreground">{c.codigo}</span></td><td className="p-3"><Calificacion valor={c.calificacion} comentario={c.comentario ?? null} predefinidos={c.predefinidos ?? null} /></td></tr>)}{!comentarios.length && <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">Sin comentarios ni calificaciones esta semana.</td></tr>}</tbody></table></div>
    </section>
    {!informe.general.pedidos && <p className="border-t py-8 text-center text-muted-foreground">No hay pedidos registrados para esta semana.</p>}
  </div>;
}

function Tabla({ filas, tipo }: { filas: FilaReunion[]; tipo: "pedidos" | "tiempos" }) {
  const columnas = tipo === "pedidos" ? ["Chopper", "Asignados finales", "Entregados", "Cancelados", "Otros estados", "Participación", "ASAP", "Programados", "Reasignados"] : ["Chopper", "ASAP prom.", "Programados prom.", "Llegada", "Selección", "Caja / pago", "Entrega", "Fill rate", "Calificación"];
  return <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[960px] text-left text-sm"><thead className="bg-muted"><tr>{columnas.map((c) => <th key={c} className="whitespace-nowrap p-3 font-semibold">{c}</th>)}</tr></thead><tbody>{filas.map((c) => <tr key={c.codigo} className="border-t hover:bg-muted/40"><th className="min-w-48 p-3 font-medium"><span className="block">{c.nombre}</span><span className="text-xs font-normal text-muted-foreground">{c.codigo}{c.flota ? ` · ${c.flota}` : ""}</span></th>{(tipo === "pedidos" ? [c.pedidos, c.entregados, c.cancelados, c.otros, pct(c.participacion), c.asap, c.programados, c.reasignados] : [min(c.asap_min), min(c.programados_min), min(c.llegada_comercio), min(c.seleccion_productos), min(c.caja_pago), min(c.entrega_cliente), pct(c.fill_rate), num(c.calificacion)]).map((v,i) => <td key={i} className="whitespace-nowrap p-3 tabular-nums">{v}</td>)}</tr>)}{!filas.length && <tr><td colSpan={columnas.length} className="p-8 text-center text-muted-foreground">Sin resultados.</td></tr>}</tbody></table></div>;
}