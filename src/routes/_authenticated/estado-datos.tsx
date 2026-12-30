import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock,
  DatabaseZap,
  FlaskConical,
  Link2,
  TimerOff,
  Unlink,
  UserX,
  UserCog,
  Upload,
} from "lucide-react";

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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// Indicadores de pedidos (vista pedidos_calidad_datos) y de choppers; cada uno abre su lista debajo.
const PEDIDOS = [
  {
    clave: "sin_chopper",
    titulo: "Pedidos sin chopper",
    detalle: "No se encontró su chopper por ID del sistema, cédula, teléfono ni nombre.",
    icono: Unlink,
  },
  {
    clave: "pendiente_24h",
    titulo: "Pendientes hace más de 24 h",
    detalle: "Ni entregados ni cancelados, creados hace más de un día.",
    icono: Clock,
  },
  {
    clave: "tiempos_incompletos",
    titulo: "Tiempos incompletos",
    detalle: "Entregados a los que les falta asignación, llegada, checkout o en camino.",
    icono: TimerOff,
  },
  {
    clave: "es_prueba",
    titulo: "Pedidos de prueba",
    detalle: "No entran en ningún cálculo.",
    icono: FlaskConical,
  },
] as const;
const CHOPPERS = [
  {
    clave: "sin_id",
    titulo: "Activos sin ID del sistema",
    detalle: "Sus pedidos solo se asocian por cédula, teléfono o nombre.",
    icono: UserX,
  },
  {
    clave: "por_completar",
    titulo: "Choppers «Por completar»",
    detalle: "Creados por la importación; faltan nombre, flota, tipo o vehículo.",
    icono: UserCog,
  },
] as const;
type Ver = (typeof PEDIDOS)[number]["clave"] | (typeof CHOPPERS)[number]["clave"];
const VER = [...PEDIDOS, ...CHOPPERS].map((x) => x.clave) as string[];

export const Route = createFileRoute("/_authenticated/estado-datos")({
  validateSearch: (s: Record<string, unknown>) => ({
    ver: typeof s["ver"] === "string" && VER.includes(s["ver"]) ? (s["ver"] as Ver) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Estado de los datos — Choppi Operations" },
      {
        name: "description",
        content: "Última importación de pedidos y datos que faltan o hay que revisar.",
      },
      { property: "og:title", content: "Estado de los datos — Choppi Operations" },
      {
        property: "og:description",
        content: "Última importación de pedidos y datos que faltan o hay que revisar.",
      },
    ],
  }),
  component: EstadoDatos,
});

function EstadoDatos() {
  const { ver: elegido } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const [pedido, setPedido] = useState<string | null>(null);
  const { data: choppers, isError: errorChoppers } = useChoppers();
  const { data: ultima } = useQuery({
    queryKey: ["importaciones_pedidos", "ultima"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ultima_importacion_pedidos")
        .select("*")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const { data: conteos, isError: errorConteos } = useQuery({
    queryKey: ["orders", "calidad", "conteos"],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          PEDIDOS.map(async (p) => {
            const { count, error } = await supabase
              .from("pedidos_calidad_datos")
              .select("id", { count: "exact", head: true })
              .eq(p.clave, true);
            if (error) throw error;
            return [p.clave, count ?? 0] as const;
          }),
        ),
      ),
  });
  const listaChoppers = (clave: string) =>
    (choppers ?? []).filter((c) =>
      clave === "sin_id" ? c.estado === "Activo" && !c.id_sistema : c.estado === "Por completar",
    );
  const indicadores = [...PEDIDOS, ...CHOPPERS].map((p) => ({
    ...p,
    valor:
      p.clave === "sin_id" || p.clave === "por_completar"
        ? choppers
          ? listaChoppers(p.clave).length
          : undefined
        : conteos?.[p.clave],
  }));
  const pendientes = indicadores.filter((p) => p.clave !== "es_prueba" && Number(p.valor) > 0);
  const ver = elegido ?? (conteos && choppers ? pendientes[0]?.clave : undefined);
  const esPedido = PEDIDOS.some((p) => p.clave === ver);
  const {
    data: pedidos,
    isLoading,
    isError: errorLista,
  } = useQuery({
    queryKey: ["orders", "calidad", ver],
    enabled: esPedido,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pedidos_calidad_datos")
        .select("*")
        .eq(ver as (typeof PEDIDOS)[number]["clave"], true)
        .order("fecha", { ascending: false })
        .limit(500);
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
    onSuccess: (n) => {
      toast.success(
        n
          ? `${n} pedidos asignados a su chopper`
          : "No se encontró chopper para los pedidos pendientes",
      );
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const elegir = (v: Ver) => navigate({ search: { ver: v } });
  const actual = [...PEDIDOS, ...CHOPPERS].find((x) => x.clave === ver);

  return (
    <AppLayout
      titulo="Revisar datos"
      descripcion="Resuelve los registros que necesitan atención después de cada carga."
      breadcrumbs={["Pedidos", "Revisar datos"]}
      acciones={
        <Button asChild>
          <Link to="/tiempos">
            <Upload />
            Importar pedidos
          </Link>
        </Button>
      }
    >
      <div className="space-y-5">
        <Card className="flex flex-wrap items-center gap-x-8 gap-y-4 p-5">
          <div className="flex items-center gap-3 mr-auto">
            <span className="rounded-xl bg-primary/15 p-3">
              <DatabaseZap className="size-5" />
            </span>
            <div>
              <p className="font-semibold">Última importación</p>
              <p className="text-sm text-muted-foreground">
                {ultima?.created_at
                  ? `${formatFechaHora(ultima.created_at)} · ${ultima.usuario_nombre ?? ultima.usuario_email ?? "Equipo"}`
                  : "Sin carga registrada"}
              </p>
            </div>
          </div>
          {ultima && (
            <div className="grid w-full grid-cols-3 divide-x sm:w-auto">
              {[
                ["Pedidos", ultima.total],
                ["Nuevos", ultima.nuevos],
                ["Actualizados", ultima.actualizados],
              ].map(([k, v]) => (
                <div key={k} className="px-2 text-center md:px-6">
                  <strong className="text-2xl tabular-nums">{v}</strong>
                  <p className="text-xs text-muted-foreground">{k}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
        {(errorConteos || errorChoppers) && (
          <p role="alert">No se pudieron cargar todos los indicadores.</p>
        )}
        <div className="grid items-start gap-5 lg:grid-cols-[305px_minmax(0,1fr)]">
          <Card className="p-3">
            {["Por resolver", "Otros controles"].map((titulo, i) => (
              <div key={titulo}>
                <h2 className="px-3 pb-2 pt-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {titulo}
                </h2>
                {i === 0 && !pendientes.length && (
                  <p className="px-3 pb-3 text-sm">
                    {errorConteos || errorChoppers
                      ? "Datos incompletos"
                      : conteos && choppers
                        ? "Todo al día"
                        : "Cargando…"}
                  </p>
                )}
                {indicadores
                  .filter((p) => pendientes.includes(p) === (i === 0))
                  .map((p) => (
                    <button
                      type="button"
                      key={p.clave}
                      onClick={() => elegir(p.clave)}
                      aria-pressed={p.clave === ver}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm hover:bg-muted",
                        p.clave === ver && "bg-primary/15 font-semibold",
                      )}
                    >
                      <p.icono className="size-4 shrink-0" />
                      <span className="flex-1">{p.titulo}</span>
                      <span
                        className={cn(
                          "rounded-md bg-muted px-2 py-0.5 font-bold tabular-nums",
                          !i && "bg-primary text-primary-foreground",
                        )}
                      >
                        {p.valor ?? "—"}
                      </span>
                    </button>
                  ))}
              </div>
            ))}
          </Card>
          {!actual && (
            <Card className="p-8">
              <EstadoVacio
                icono={CheckCircle2}
                titulo={
                  errorConteos || errorChoppers
                    ? "Faltan datos"
                    : !conteos || !choppers
                      ? "Cargando…"
                      : "Todo al día"
                }
                descripcion="Elige un control para consultar sus registros."
              />
            </Card>
          )}
          {actual && (
            <section className="min-w-0 space-y-4 rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">{actual.titulo}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{actual.detalle}</p>
                </div>
                {ver === "sin_chopper" && (
                  <Button
                    variant="outline"
                    disabled={vincular.isPending}
                    onClick={() => vincular.mutate()}
                  >
                    <Link2 className="size-4" />
                    {vincular.isPending ? "Buscando…" : "Vincular automáticamente"}
                  </Button>
                )}
              </div>
              {esPedido && !!pedidos?.length && (
                <p className="text-sm text-muted-foreground">
                  Selecciona un pedido para corregir sus datos.
                </p>
              )}
              {esPedido ? (
                errorLista ? (
                  <p role="alert">No se pudieron cargar los pedidos.</p>
                ) : isLoading ? (
                  <p className="text-sm text-muted-foreground">Cargando…</p>
                ) : !pedidos?.length ? (
                  <EstadoVacio
                    icono={CheckCircle2}
                    titulo="Nada que revisar"
                    descripcion="Ningún pedido está en esta lista."
                  />
                ) : (
                  <Card className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Pedido</TableHead>
                          <TableHead>Creado</TableHead>
                          <TableHead>Entregado</TableHead>
                          <TableHead>Chopper</TableHead>
                          <TableHead>Estado del sistema</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pedidos.map((o) => (
                          <TableRow
                            key={o.id}
                            className="cursor-pointer"
                            onClick={() => setPedido(o.id)}
                          >
                            <TableCell className="font-mono font-semibold">
                              <button
                                type="button"
                                className="hover:underline focus-visible:underline"
                                aria-label={`Editar pedido ${o.codigo_pedido}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setPedido(o.id);
                                }}
                              >
                                {o.codigo_pedido}
                              </button>
                              <span className="block font-sans text-xs font-normal text-muted-foreground">
                                {o.comercio}
                              </span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-sm">
                              {formatFechaHora(o.fecha)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-sm">
                              {o.entregado_at ? formatFechaHora(o.entregado_at) : "—"}
                            </TableCell>
                            <TableCell className="text-sm">
                              {o.chopper_nombre ? (
                                <>
                                  {o.chopper_nombre}
                                  <span className="block text-xs text-muted-foreground">
                                    {o.chopper_codigo}
                                  </span>
                                </>
                              ) : (
                                <span className="text-state-inactivo">
                                  Sin chopper
                                  {o.id_chopper_sistema || o.cedula_chopper
                                    ? ` (${[o.id_chopper_sistema && `ID ${o.id_chopper_sistema}`, o.cedula_chopper && `cédula ${o.cedula_chopper}`].filter(Boolean).join(", ")})`
                                    : ""}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-sm">{o.estado_origen ?? "—"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {pedidos.length === 500 && (
                      <p className="p-3 text-xs text-muted-foreground">
                        Se muestran los 500 más recientes.
                      </p>
                    )}
                  </Card>
                )
              ) : errorChoppers ? (
                <p role="alert">No se pudieron cargar los choppers.</p>
              ) : !listaChoppers(ver!).length ? (
                <EstadoVacio
                  icono={CheckCircle2}
                  titulo="Nada que revisar"
                  descripcion="Ningún chopper está en esta lista."
                />
              ) : (
                <Card className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Chopper</TableHead>
                        <TableHead>ID del sistema</TableHead>
                        <TableHead>Cédula</TableHead>
                        <TableHead>Estado</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {listaChoppers(ver!).map((c) => (
                        <TableRow key={c.id}>
                          <TableCell>
                            <Link
                              to="/flota/$id"
                              params={{ id: c.id ?? "" }}
                              className="font-medium text-primary hover:underline"
                            >
                              {c.nombre}
                            </Link>
                            <span className="block text-xs text-muted-foreground">{c.codigo}</span>
                          </TableCell>
                          <TableCell className="text-sm">{c.id_sistema ?? "—"}</TableCell>
                          <TableCell className="text-sm">{c.cedula}</TableCell>
                          <TableCell>
                            <EstadoBadge estado={c.estado} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
              )}
            </section>
          )}
        </div>
      </div>
      <PedidoForm
        abierto={!!pedido}
        pedidoId={pedido}
        onCerrar={() => {
          setPedido(null);
          qc.invalidateQueries({ queryKey: ["orders", "calidad"] });
        }}
      />
    </AppLayout>
  );
}
