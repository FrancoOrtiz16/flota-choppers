import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Clock, DatabaseZap, FlaskConical, Link2, TimerOff, Unlink, UserX, UserCog, Upload } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { EstadoBadge } from "@/components/flota/Badges";
import { PedidoForm } from "@/components/pedidos/PedidoForm";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Indicadores de pedidos (vista pedidos_calidad_datos) y de choppers; cada uno abre su lista debajo.
const PEDIDOS = [
  { clave: "sin_chopper", titulo: "Pedidos sin chopper", detalle: "No se encontró su chopper por ID del sistema, cédula, teléfono ni nombre.", icono: Unlink },
  { clave: "pendiente_24h", titulo: "Pendientes hace más de 24 h", detalle: "Ni entregados ni cancelados, creados hace más de un día.", icono: Clock },
  { clave: "tiempos_incompletos", titulo: "Tiempos incompletos", detalle: "Entregados a los que les falta asignación, llegada, checkout o en camino.", icono: TimerOff },
  { clave: "es_prueba", titulo: "Pedidos de prueba", detalle: "No entran en ningún cálculo.", icono: FlaskConical },
] as const;
const CHOPPERS = [
  { clave: "sin_id", titulo: "Activos sin ID del sistema", detalle: "Sus pedidos solo se asocian por cédula, teléfono o nombre.", icono: UserX },
  { clave: "por_completar", titulo: "Choppers «Por completar»", detalle: "Creados por la importación; faltan nombre, flota, tipo o vehículo.", icono: UserCog },
] as const;
type Ver = (typeof PEDIDOS)[number]["clave"] | (typeof CHOPPERS)[number]["clave"];
const VER = [...PEDIDOS, ...CHOPPERS].map((x) => x.clave) as string[];

export const Route = createFileRoute("/_authenticated/estado-datos")({
  validateSearch: (s: Record<string, unknown>) => ({ ver: typeof s["ver"] === "string" && VER.includes(s["ver"]) ? (s["ver"] as Ver) : undefined }),
  head: () => ({
    meta: [
      { title: "Estado de los datos — Choppi Operations" },
      { name: "description", content: "Última importación de pedidos y datos que faltan o hay que revisar." },
      { property: "og:title", content: "Estado de los datos — Choppi Operations" },
      { property: "og:description", content: "Última importación de pedidos y datos que faltan o hay que revisar." },
    ],
  }),
  component: EstadoDatos,
});

function EstadoDatos() {
  const { ver } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const [pedido, setPedido] = useState<string | null>(null);
  const { data: choppers } = useChoppers();
  const { data: ultima } = useQuery({
    queryKey: ["importaciones_pedidos", "ultima"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ultima_importacion_pedidos").select("*").maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const { data: conteos } = useQuery({
    queryKey: ["orders", "calidad", "conteos"],
    queryFn: async () => Object.fromEntries(await Promise.all(PEDIDOS.map(async (p) => {
      const { count, error } = await supabase.from("pedidos_calidad_datos").select("id", { count: "exact", head: true }).eq(p.clave, true);
      if (error) throw error;
      return [p.clave, count ?? 0] as const;
    }))),
  });
  const listaChoppers = (clave: string) => (choppers ?? []).filter((c) => clave === "sin_id" ? c.estado === "Activo" && !c.id_sistema : c.estado === "Por completar");
  const esPedido = PEDIDOS.some((p) => p.clave === ver);
  const { data: pedidos, isLoading } = useQuery({
    queryKey: ["orders", "calidad", ver],
    enabled: esPedido,
    queryFn: async () => {
      const { data, error } = await supabase.from("pedidos_calidad_datos").select("*").eq(ver as (typeof PEDIDOS)[number]["clave"], true).order("fecha", { ascending: false }).limit(500);
      if (error) throw error;
      return data;
    },
  });
  const vincular = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("vincular_pedidos_sin_chopper");
      if (error) throw new Error(error.message);
      return Number(data ?? 0);
    },
    onSuccess: (n) => { toast.success(n ? `${n} pedidos asignados a su chopper` : "No se encontró chopper para los pedidos pendientes"); qc.invalidateQueries({ queryKey: ["orders"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const elegir = (v: Ver) => navigate({ search: { ver: ver === v ? undefined : v } });
  const actual = [...PEDIDOS, ...CHOPPERS].find((x) => x.clave === ver);

  return (
    <AppLayout titulo="Estado de los datos" breadcrumbs={["Inicio", "Estado de los datos"]}>
      <div className="space-y-6">
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-3">
            <DatabaseZap className="size-6 text-primary" />
            <div>
              <p className="text-sm text-muted-foreground">Última importación de pedidos</p>
              {ultima?.created_at
                ? <p className="font-semibold">{formatFechaHora(ultima.created_at)} · {ultima.usuario_nombre ?? ultima.usuario_email ?? "usuario desconocido"}<span className="block text-sm font-normal text-muted-foreground">{ultima.total} pedidos en el último lote: {ultima.nuevos} nuevos, {ultima.actualizados} actualizados{ultima.sin_chopper ? `, ${ultima.sin_chopper} sin chopper` : ""}</span></p>
                : <p className="font-semibold">Todavía no hay importaciones registradas</p>}
            </div>
          </div>
          <Button variant="outline" asChild><Link to="/tiempos"><Upload className="mr-1 h-4 w-4" />Importar pedidos</Link></Button>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {PEDIDOS.map((p) => <Indicador key={p.clave} {...p} valor={conteos?.[p.clave]} activo={ver === p.clave} onClick={() => elegir(p.clave)} />)}
          {CHOPPERS.map((c) => <Indicador key={c.clave} {...c} valor={choppers ? listaChoppers(c.clave).length : undefined} activo={ver === c.clave} onClick={() => elegir(c.clave)} />)}
        </div>

        {actual && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">{actual.titulo}</h2>
              {ver === "sin_chopper" && <Button variant="outline" disabled={vincular.isPending} onClick={() => vincular.mutate()}><Link2 className="mr-1 h-4 w-4" />{vincular.isPending ? "Buscando…" : "Volver a buscar su chopper"}</Button>}
            </div>
            {esPedido ? (
              isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p>
              : !pedidos?.length ? <EstadoVacio icono={CheckCircle2} titulo="Nada que revisar" descripcion="Ningún pedido está en esta lista." />
              : (
                <Card className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>Pedido</TableHead><TableHead>Creado</TableHead><TableHead>Entregado</TableHead><TableHead>Chopper</TableHead><TableHead>Estado del sistema</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {pedidos.map((o) => (
                        <TableRow key={o.id} className="cursor-pointer" onClick={() => setPedido(o.id)}>
                          <TableCell className="font-mono font-semibold">{o.codigo_pedido}<span className="block font-sans text-xs font-normal text-muted-foreground">{o.comercio}</span></TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(o.fecha)}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{o.entregado_at ? formatFechaHora(o.entregado_at) : "—"}</TableCell>
                          <TableCell className="text-sm">{o.chopper_nombre ? <>{o.chopper_nombre}<span className="block text-xs text-muted-foreground">{o.chopper_codigo}</span></> : <span className="text-state-inactivo">Sin chopper{o.id_chopper_sistema || o.cedula_chopper ? ` (${[o.id_chopper_sistema && `ID ${o.id_chopper_sistema}`, o.cedula_chopper && `cédula ${o.cedula_chopper}`].filter(Boolean).join(", ")})` : ""}</span>}</TableCell>
                          <TableCell className="text-sm">{o.estado_origen ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {pedidos.length === 500 && <p className="p-3 text-xs text-muted-foreground">Se muestran los 500 más recientes.</p>}
                </Card>
              )
            ) : !listaChoppers(ver!).length ? <EstadoVacio icono={CheckCircle2} titulo="Nada que revisar" descripcion="Ningún chopper está en esta lista." />
            : (
              <Card className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Chopper</TableHead><TableHead>ID del sistema</TableHead><TableHead>Cédula</TableHead><TableHead>Estado</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {listaChoppers(ver!).map((c) => (
                      <TableRow key={c.id}>
                        <TableCell><Link to="/flota/$id" params={{ id: c.id ?? "" }} className="font-medium text-primary hover:underline">{c.nombre}</Link><span className="block text-xs text-muted-foreground">{c.codigo}</span></TableCell>
                        <TableCell className="text-sm">{c.id_sistema ?? "—"}</TableCell>
                        <TableCell className="text-sm">{c.cedula}</TableCell>
                        <TableCell><EstadoBadge estado={c.estado} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </section>
        )}
      </div>
      <PedidoForm abierto={!!pedido} pedidoId={pedido} onCerrar={() => { setPedido(null); qc.invalidateQueries({ queryKey: ["orders", "calidad"] }); }} />
    </AppLayout>
  );
}

function Indicador({ titulo, detalle, icono: Icono, valor, activo, onClick }: { titulo: string; detalle: string; icono: LucideIcon; valor: number | undefined; activo: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={activo}
      className={cn("flex items-start justify-between gap-3 rounded-xl border bg-card shadow-card p-5 text-left transition-colors hover:bg-muted", activo && "border-primary ring-1 ring-primary")}>
      <span>
        <span className="block text-sm font-medium">{titulo}</span>
        <span className="mt-1 block text-xs text-muted-foreground">{detalle}</span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <Icono className="size-5 text-primary" />
        <span className={cn("text-2xl font-bold tabular-nums", valor ? "text-foreground" : "text-state-activo")}>{valor ?? "—"}</span>
      </span>
    </button>
  );
}
