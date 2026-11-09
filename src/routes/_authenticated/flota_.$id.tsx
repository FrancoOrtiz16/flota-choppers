import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle, Pencil, Trash2, AlertTriangle } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { ChopperForm } from "@/components/flota/ChopperForm";
import { PedidosChopper } from "@/components/flota/PedidosChopper";
import { IncidenciasChopper } from "@/components/flota/IncidenciasChopper";
import { StockChopper } from "@/components/flota/StockChopper";
import { DeudasChopper } from "@/components/flota/DeudasChopper";
import { AsistenciaChopper } from "@/components/flota/AsistenciaChopper";
import { ScoreChopper } from "@/components/flota/ScoreChopper";
import { PlanMejora } from "@/components/flota/PlanMejora";
import { EstadoBadge, FlotaBadge, TipoBadge } from "@/components/flota/Badges";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFecha, formatFechaHora } from "@/lib/format";
import { DIAS, flotaInfo, turnoTexto, useTurnos, traducirErrorDb, type Chopper } from "@/lib/flota";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/flota_/$id")({
  head: () => ({
    meta: [
      { title: "Ficha del chopper — Choppi Flota" },
      { name: "description", content: "Datos, horario e historial de un chopper." },
      { property: "og:title", content: "Ficha del chopper — Choppi Flota" },
      { property: "og:description", content: "Datos, horario e historial de un chopper." },
    ],
  }),
  component: Ficha,
});

function Ficha() {
  const { id } = Route.useParams();
  const enviarWhatsApp = useEnviarWhatsApp();
  const { esAdmin } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: turnos } = useTurnos();
  const [editar, setEditar] = useState(false);
  const [borrar, setBorrar] = useState(false);

  const { data: c, isLoading } = useQuery({
    queryKey: ["choppers", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("choppers_resumen").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as Chopper | null;
    },
  });
  const { data: historial } = useQuery({
    queryKey: ["choppers", id, "historial"],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_log").select("*").eq("tabla", "choppers").eq("registro_id", id).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const eliminar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("choppers").delete().eq("id", id);
      if (error) throw new Error(traducirErrorDb(error.message));
    },
    onSuccess: () => { toast.success("Chopper eliminado"); qc.invalidateQueries({ queryKey: ["choppers"] }); navigate({ to: "/flota", search: { q: undefined } }); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <AppLayout titulo="Chopper"><Skeleton className="h-64" /></AppLayout>;
  if (!c) return <AppLayout titulo="Chopper" breadcrumbs={["Inicio", "Flota"]}><EstadoVacio titulo="Chopper no encontrado" accion="Volver a la flota" onAccion={() => navigate({ to: "/flota", search: { q: undefined } })} /></AppLayout>;

  const f = flotaInfo(c.flota);
  const dato = (l: string, v: React.ReactNode) => <div><dt className="text-xs text-muted-foreground">{l}</dt><dd className="font-medium">{v || "—"}</dd></div>;

  return (
    <AppLayout titulo={c.nombre ?? "Chopper"} breadcrumbs={["Inicio", "Flota", c.codigo ?? ""]}
      acciones={<div className="flex gap-2">
        <Button variant="outline" onClick={() => enviarWhatsApp({ telefono: c.whatsapp, destinatario: c.nombre ?? "Chopper", plantilla: "contacto_chopper", variables: { nombre: c.nombre, codigo: c.codigo } })}><MessageCircle className="mr-1 h-4 w-4" />WhatsApp</Button>
        <Button onClick={() => setEditar(true)}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
        {esAdmin && <Button variant="outline" onClick={() => setBorrar(true)} aria-label="Borrar"><Trash2 className="h-4 w-4 text-destructive" /></Button>}
      </div>}>
      <div className="space-y-4">
        <Card className={`border-l-4 ${f.borde} flex flex-wrap items-center gap-4 p-5`}>
          <div className="font-mono text-2xl font-bold">{c.codigo}</div>
          <FlotaBadge flota={c.flota} /><TipoBadge tipo={c.tipo} /><EstadoBadge estado={c.estado} />
          <div className="ml-auto flex gap-6 text-right">
            <div><p className="text-xs text-muted-foreground">Horas / semana</p><p className="metric-value text-2xl">{Number(c.horas_semana)}</p></div>
            <div><p className="text-xs text-muted-foreground">Días / semana</p><p className="metric-value text-2xl">{c.dias_semana}</p></div>
          </div>
          {(c.alerta_sin_horario || c.alerta_por_confirmar) && (
            <div className="flex w-full flex-wrap gap-2">
              {c.alerta_sin_horario && <span className="inline-flex items-center gap-1 rounded bg-state-error/10 px-2 py-1 text-sm text-state-error"><AlertTriangle className="h-4 w-4" />Activo sin horario</span>}
              {c.alerta_por_confirmar && <span className="inline-flex items-center gap-1 rounded bg-state-inactivo/10 px-2 py-1 text-sm text-state-inactivo"><AlertTriangle className="h-4 w-4" />Días por confirmar</span>}
            </div>
          )}
        </Card>

        <Tabs defaultValue="datos">
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="datos">Datos</TabsTrigger>
            <TabsTrigger value="horario">Horario</TabsTrigger>
            {esAdmin && c.tipo === "Fijo" && <TabsTrigger value="asistencia">Asistencia</TabsTrigger>}
            <TabsTrigger value="deudas">Deudas y pagos</TabsTrigger>
            <TabsTrigger value="tiempos">Pedidos y tiempos</TabsTrigger>
            <TabsTrigger value="score">Score</TabsTrigger>
            <TabsTrigger value="plan">Plan de mejora</TabsTrigger>
            <TabsTrigger value="stock">Stock</TabsTrigger>
            <TabsTrigger value="incidencias">Incidencias</TabsTrigger>
            <TabsTrigger value="historial">Historial de cambios</TabsTrigger>
          </TabsList>
          <TabsContent value="datos">
            <Card className="p-5"><dl className="grid gap-4 sm:grid-cols-3">
              {dato("Nombre completo", c.nombre)}{dato("Cédula", `V-${c.cedula}`)}{dato("WhatsApp", c.whatsapp)}
              {dato("Correo", c.correo)}{dato("Flota", f.nombre)}{dato("Vehículo", c.vehiculo)}
              {dato("¿Tiene camisa?", c.tiene_camisa ? "Sí" : "No")}{dato("¿Firmó contrato?", c.firmo_contrato ? "Sí" : "No")}{dato("ID en sistema de pedidos", c.id_sistema)}
              {dato("Registrado", formatFecha(c.created_at))}
              <div className="sm:col-span-3">{dato("Comentarios", c.comentarios)}</div>
            </dl></Card>
          </TabsContent>
          <TabsContent value="horario">
            <Card className="p-5">
              {c.tipo === "Regular" && <p className="mb-3 text-sm text-muted-foreground">El horario del chopper Regular es una preferencia de disponibilidad, no un turno obligatorio.</p>}
              <div className="grid gap-2 sm:grid-cols-7">
                {DIAS.map((d) => {
                  const cod = c[d.campo];
                  return (
                    <div key={d.campo} className={`rounded-lg border p-3 ${!cod ? "border-state-error/50 bg-state-error/5" : ""}`}>
                      <p className="text-xs font-semibold text-muted-foreground">{d.largo}</p>
                      <p className={`mt-1 text-sm font-medium ${!cod ? "text-state-error" : ""}`}>{turnoTexto(cod, turnos)}</p>
                    </div>
                  );
                })}
              </div>
            </Card>
          </TabsContent>
          {esAdmin && c.tipo === "Fijo" && <TabsContent value="asistencia"><AsistenciaChopper chopperId={id} nombre={c.nombre ?? "Chopper"} /></TabsContent>}
          <TabsContent value="deudas"><DeudasChopper chopperId={id} vehiculo={c.vehiculo} /></TabsContent>
          <TabsContent value="tiempos"><PedidosChopper chopperId={id} vehiculo={c.vehiculo} /></TabsContent>
          <TabsContent value="score"><ScoreChopper chopperId={id} /></TabsContent>
          <TabsContent value="plan"><PlanMejora chopperId={id} /></TabsContent>
          <TabsContent value="stock"><StockChopper chopperId={id} nombre={c.nombre ?? "Chopper"} whatsapp={c.whatsapp} /></TabsContent>
          <TabsContent value="incidencias"><IncidenciasChopper chopperId={id} /></TabsContent>
          <TabsContent value="historial">
            <Card className="divide-y">
              {!historial?.length ? <EstadoVacio titulo="Sin cambios registrados" /> : historial.map((h) => {
                const antes = (h.valor_anterior ?? {}) as Record<string, unknown>;
                const despues = (h.valor_nuevo ?? {}) as Record<string, unknown>;
                const cambios = h.accion === "editar" ? Object.keys(despues).filter((k) => k !== "updated_at" && JSON.stringify(antes[k]) !== JSON.stringify(despues[k])) : [];
                return (
                  <div key={h.id} className="p-4 text-sm">
                    <p><b className="capitalize">{h.accion}</b> · {h.user_email ?? "Sistema"} · <span className="text-muted-foreground">{formatFechaHora(h.created_at)}</span></p>
                    {cambios.map((k) => <p key={k} className="text-muted-foreground">{k}: {String(antes[k] ?? "—")} → <span className="text-foreground">{String(despues[k] ?? "—")}</span></p>)}
                  </div>
                );
              })}
            </Card>
          </TabsContent>
        </Tabs>
      </div>
      <ChopperForm abierto={editar} onCerrar={() => setEditar(false)} chopper={c} />
      <AlertDialog open={borrar} onOpenChange={setBorrar}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>¿Borrar a {c.nombre}?</AlertDialogTitle>
            <AlertDialogDescription>Esta acción no se puede deshacer. Si solo dejó de trabajar, es mejor marcarlo como Retirado.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => eliminar.mutate()}>Borrar</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
