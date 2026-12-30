import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users, Plus, MessageCircle, ArrowUpDown, AlertTriangle, Download, UserCheck, X } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { OperacionPanel } from "@/components/flota/OperacionPanel";
import { EstadoVacio } from "@/components/EstadoVacio";
import { ChopperForm } from "@/components/flota/ChopperForm";
import { EstadoBadge, FlotaBadge, TipoBadge } from "@/components/flota/Badges";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { supabase } from "@/integrations/supabase/client";
import { DIAS, FLOTAS, useTurnos, turnoDeSemana, rotativoTexto, type Chopper } from "@/lib/flota";
import { downloadCsv } from "@/lib/operaciones";
import { datosChopperDeCandidato, flotaSugerida, soloDigitos, useCandidatosAprobados, zonaCandidato, type Candidato } from "@/lib/reclutamiento";
import { formatFecha } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/flota")({
  validateSearch: (search: Record<string, unknown>) => ({ ...(search["alerta"]==="horario"||search["alerta"]==="confirmar"?{alerta: String(search["alerta"])}:{}), q: typeof search["q"] === "string" ? (search["q"] as string) : undefined }),
  head: () => ({
    meta: [
      { title: "Flota — Choppi Operations" },
      { name: "description", content: "Registro de choppers, estados, horarios semanales y ficha individual." },
      { property: "og:title", content: "Flota — Choppi Operations" },
      { property: "og:description", content: "Registro de choppers, estados, horarios semanales y ficha individual." },
    ],
  }),
  component: Flota,
});

type Orden = "codigo" | "nombre" | "horas_semana" | "dias_semana" | "estado";

function Flota() {
  const { q,alerta } = Route.useSearch();
  const enviarWhatsApp = useEnviarWhatsApp();
  const navigate = useNavigate();
  const [tab, setTab] = useState("todas");
  const [busca, setBusca] = useState(q ?? "");
  const [estado, setEstado] = useState("todos");
  const [tipo, setTipo] = useState("todos");
  const [orden, setOrden] = useState<{ c: Orden; asc: boolean }>({ c: "codigo", asc: true });
  const [nuevo, setNuevo] = useState(false);
  const [registrar, setRegistrar] = useState<Candidato | null>(null);
  const { data: turnos } = useTurnos();

  const { data, isLoading } = useQuery({
    queryKey: ["choppers"],
    queryFn: async () => {
      const { data, error } = await supabase.from("choppers_resumen").select("*").order("codigo");
      if (error) throw error;
      return data as Chopper[];
    },
  });

  // Los retirados van en su propia pestaña: no cuentan ni se mezclan con los activos e inactivos.
  const vigentes = useMemo(() => (data ?? []).filter((c) => c.estado !== "Retirado"), [data]);
  const retirados = useMemo(() => (data ?? []).filter((c) => c.estado === "Retirado"), [data]);
  const filas = useMemo(() => {
    const t = (busca || "").toLowerCase().trim();
    const r = (tab === "retirados" ? retirados : vigentes).filter((c) =>
      (!alerta || (c.estado==="Activo" && (alerta==="horario"?c.alerta_sin_horario:c.alerta_por_confirmar))) && (tab === "todas" || tab === "retirados" || c.flota === tab) && (tab === "retirados" || estado === "todos" || c.estado === estado) && (tipo === "todos" || c.tipo === tipo) &&
      (!t || [c.nombre, c.cedula, c.codigo, c.id_sistema].some((x) => x?.toLowerCase().includes(t))));
    return r.sort((a, b) => {
      const va = a[orden.c] ?? "", vb = b[orden.c] ?? "";
      const cmp = typeof va === "number" ? (va as number) - (vb as number) : String(va).localeCompare(String(vb), "es");
      return orden.asc ? cmp : -cmp;
    });
  }, [vigentes, retirados, tab, busca, estado, tipo, orden, alerta]);

  // Aprobados en Reclutamiento que todavía no están en la flota (se cruzan por cédula).
  const { data: aprobados, isLoading: cargandoAprobados } = useCandidatosAprobados();
  const qc = useQueryClient();
  const { data: descartados } = useQuery({
    queryKey: ["aprobados_ya_registrados"],
    queryFn: async () => {
      const { data, error } = await supabase.from("aprobados_ya_registrados").select("candidato_id");
      if (error) throw error;
      return new Set(data.map((r) => r.candidato_id));
    },
  });
  const quitarAprobado = async (c: Candidato) => {
    if (!confirm(`¿Quitar a ${c.nombre} de la lista? Úsalo si ya está registrado en la flota.`)) return;
    const { error } = await supabase.from("aprobados_ya_registrados").insert({ candidato_id: c.id });
    if (error) { toast.error("No se pudo quitar: " + error.message); return; }
    toast.success("Quitado de aprobados por registrar");
    qc.invalidateQueries({ queryKey: ["aprobados_ya_registrados"] });
  };
  const porRegistrar = useMemo(() => {
    const cedulas = new Set((data ?? []).map((c) => soloDigitos(c.cedula)));
    return (aprobados ?? []).filter((c) => !cedulas.has(soloDigitos(c.cedula)) && !descartados?.has(c.id));
  }, [aprobados, data, descartados]);
  const inicial = useMemo(() => (registrar ? datosChopperDeCandidato(registrar) : undefined), [registrar]);

  const cab = (c: Orden, l: string, cls = "") => (
    <TableHead className={cls}><button className="inline-flex items-center gap-1" onClick={() => setOrden((o) => ({ c, asc: o.c === c ? !o.asc : true }))}>{l}<ArrowUpDown className="h-3 w-3" /></button></TableHead>
  );
  const color = (cod: string | null) => turnos?.find((t) => t.codigo === cod)?.color;

  return (
    <AppLayout titulo="Flota" breadcrumbs={["Inicio", "Flota"]}
      acciones={<div className="flex gap-2"><Button variant="outline" onClick={() => downloadCsv("flota.csv", filas.map(c => ({codigo:c.codigo,nombre:c.nombre,cedula:c.cedula,flota:c.flota,tipo:c.tipo,estado:c.estado,vehiculo:c.vehiculo,horas_semana:c.horas_semana,dias_semana:c.dias_semana,rotativo:rotativoTexto(c) ?? "",...Object.fromEntries(DIAS.map(d => [d.corto,turnoDeSemana(c,d.campo)]))})))}><Download className="mr-1 h-4 w-4" />CSV</Button><Button onClick={() => setNuevo(true)}><Plus className="mr-1 h-4 w-4" />Nuevo chopper</Button></div>}>
      <div className="space-y-4">
        {alerta?<Button variant="secondary" onClick={()=>navigate({to:"/flota",search:{q:undefined}})}>{alerta==="horario"?"Sin horario":"Días por confirmar"} · Quitar filtro ×</Button>:<OperacionPanel choppers={data ?? []} />}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="todas">Todas ({vigentes.length})</TabsTrigger>
            {FLOTAS.map((f) => (
              <TabsTrigger key={f.codigo} value={f.codigo} className="gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${f.clase}`} />{f.nombre} ({vigentes.filter((c) => c.flota === f.codigo).length})
              </TabsTrigger>
            ))}
            <TabsTrigger value="retirados">Retirados ({retirados.length})</TabsTrigger>
            <TabsTrigger value="aprobados" className="gap-2">
              <UserCheck className="h-3.5 w-3.5" />Aprobados por registrar ({porRegistrar.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === "aprobados" ? (
          <Card className="overflow-x-auto">
            {cargandoAprobados ? <div className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
            : !porRegistrar.length ? <EstadoVacio icono={UserCheck} titulo="No hay aprobados pendientes" descripcion="Cuando un candidato quede en «Aprobado» en Reclutamiento aparecerá aquí para registrarlo en la flota." />
            : (
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Nombre</TableHead><TableHead>Teléfono</TableHead><TableHead>Zona</TableHead><TableHead>Vehículo</TableHead><TableHead>Flota sugerida</TableHead><TableHead>Postulación</TableHead><TableHead />
                </TableRow></TableHeader>
                <TableBody>
                  {porRegistrar.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">{c.nombre}<p className="text-xs text-muted-foreground">{c.cedula ? `V-${c.cedula}` : "Sin cédula"}{c.correo ? ` · ${c.correo}` : ""}</p></TableCell>
                      <TableCell>{c.telefono || "—"}</TableCell>
                      <TableCell>{zonaCandidato(c) || "—"}</TableCell>
                      <TableCell>{c.vehiculo || "—"}</TableCell>
                      <TableCell>{flotaSugerida(c) ? <FlotaBadge flota={flotaSugerida(c)!.codigo} /> : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatFecha(c.fecha_registro)}</TableCell>
                      <TableCell className="text-right"><Button size="sm" onClick={() => setRegistrar(c)}><Plus className="mr-1 h-4 w-4" />Registrar en flota</Button><Button size="icon" variant="ghost" className="ml-1 h-8 w-8" title="Quitar (ya está registrado)" aria-label="Quitar (ya está registrado)" onClick={() => quitarAprobado(c)}><X className="h-4 w-4" /></Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        ) : (<>
        <Card className="flex flex-wrap gap-3 p-4">
          <Input placeholder="Buscar por nombre, cédula o ID…" value={busca} onChange={(e) => setBusca(e.target.value)} className="max-w-xs" />
          {tab !== "retirados" && (
            <Select value={estado} onValueChange={setEstado}>
              <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Activos, inactivos y por completar</SelectItem>{["Activo", "Inactivo", "Por completar"].map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Select value={tipo} onValueChange={setTipo}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="todos">Todos los tipos</SelectItem><SelectItem value="Fijo">Fijo</SelectItem><SelectItem value="Regular">Regular</SelectItem></SelectContent>
          </Select>
        </Card>

        <Card className="overflow-x-auto">
          {isLoading ? <div className="space-y-2 p-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : !data?.length ? <EstadoVacio icono={Users} titulo="Aún no hay choppers registrados" descripcion="Registra el primero para empezar a armar la flota." accion="Agregar el primero" onAccion={() => setNuevo(true)} />
          : tab === "retirados" && !retirados.length ? <EstadoVacio titulo="No hay choppers retirados" descripcion="Cuando marques a un chopper como Retirado pasará a esta pestaña." />
          : !filas.length ? <EstadoVacio titulo="Sin resultados" descripcion="Ningún chopper coincide con los filtros." />
          : (
            <Table>
              <TableHeader><TableRow>
                {cab("codigo", "ID")}{cab("nombre", "Nombre")}<TableHead>Flota</TableHead><TableHead>Tipo</TableHead>{cab("estado", "Estado")}
                {DIAS.map((d) => <TableHead key={d.campo} className="text-center">{d.corto}</TableHead>)}
                {cab("horas_semana", "Horas", "text-right")}{cab("dias_semana", "Días", "text-right")}<TableHead /><TableHead />
              </TableRow></TableHeader>
              <TableBody>
                {filas.map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate({ to: "/flota/$id", params: { id: c.id! } })}>
                    <TableCell className="font-mono font-semibold">{c.codigo}</TableCell>
                    <TableCell className="font-medium">{c.nombre}<p className="text-xs text-muted-foreground">V-{c.cedula} · {c.vehiculo}{c.rotativo_turno && ` · Rotativo ${rotativoTexto(c)}`}</p></TableCell>
                    <TableCell><FlotaBadge flota={c.flota} /></TableCell>
                    <TableCell><TipoBadge tipo={c.tipo} /></TableCell>
                    <TableCell><EstadoBadge estado={c.estado} /></TableCell>
                    {DIAS.map((d) => {
                      const cod = turnoDeSemana(c, d.campo);
                      return (
                        <TableCell key={d.campo} className="px-1 text-center">
                          {cod ? <span className="rounded px-1.5 py-0.5 text-xs font-semibold text-primary-foreground" style={{ background: color(cod) }}>{cod}</span>
                            : <span className="text-xs text-destructive">—</span>}
                        </TableCell>
                      );
                    })}
                    <TableCell className="text-right font-semibold tabular-nums">{Number(c.horas_semana)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{c.dias_semana}</TableCell>
                    <TableCell>
                      {(c.alerta_sin_horario || c.alerta_por_confirmar) && (
                        <span title={[c.alerta_sin_horario && "Activo sin horario", c.alerta_por_confirmar && "Días por confirmar"].filter(Boolean).join(" · ")}><AlertTriangle className="h-4 w-4 text-state-error" /></span>
                      )}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Button size="icon" variant="ghost" aria-label="WhatsApp" onClick={() => enviarWhatsApp({ telefono: c.whatsapp, destinatario: c.nombre ?? "Chopper", plantilla: "contacto_chopper", variables: { nombre: c.nombre, codigo: c.codigo } })}><MessageCircle className="h-4 w-4 text-state-activo" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
        <p className="text-xs text-muted-foreground">Mostrando {filas.length} de {tab === "retirados" ? retirados.length : vigentes.length} {tab === "retirados" ? "choppers retirados" : "choppers activos e inactivos"}. <Link to="/turnos" className="underline">Ver catálogo de turnos</Link></p>
        </>)}
      </div>
      <ChopperForm abierto={nuevo} onCerrar={() => setNuevo(false)} />
      <ChopperForm abierto={!!registrar} onCerrar={() => setRegistrar(null)} inicial={inicial} />
    </AppLayout>
  );
}
