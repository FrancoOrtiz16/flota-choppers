import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFechaHora } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const CLASE: Record<string, string> = {
  enviado: "border-state-activo/30 bg-state-activo/15 text-state-activo",
  fallido: "border-state-error/30 bg-state-error/15 text-state-error",
  pendiente: "border-state-inactivo/30 bg-state-inactivo/15 text-state-inactivo",
};
const TEXTO: Record<string, string> = { enviado: "Enviado", fallido: "Falló", pendiente: "Enviando" };

// Avisos de faltantes por pedido a Slack (edge function enviar-aviso-slack): interruptor, últimos avisos y reintento.
export function AvisosFaltantes() {
  const { esAdmin } = useAuth();
  const qc = useQueryClient();
  const { data: ajustes } = useQuery({
    queryKey: ["ajustes_operacion", "avisos_faltantes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ajustes_operacion").select("avisos_faltantes_slack").maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const { data: avisos, isLoading, error } = useQuery({
    queryKey: ["avisos_faltantes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("avisos_faltantes")
        .select("id, codigo_pedido, cantidad, estado, error, intentos, created_at, enviado_at").order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return data;
    },
  });

  const cambiar = useMutation({
    mutationFn: async (activo: boolean) => {
      const { error } = await supabase.from("ajustes_operacion").update({ avisos_faltantes_slack: activo }).eq("id", true);
      if (error) throw new Error(error.message.includes("row-level security") ? "Solo Administración puede cambiar este ajuste." : "No se pudo guardar el ajuste.");
      return activo;
    },
    onSuccess: (activo) => { qc.invalidateQueries({ queryKey: ["ajustes_operacion"] }); toast.success(activo ? "Avisos de faltantes activados" : "Avisos de faltantes desactivados"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const reintentar = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.functions.invoke("enviar-aviso-slack", { body: { reintentar: id } });
      if (error) throw new Error("No se pudo contactar la función de avisos (enviar-aviso-slack).");
      const r = data as { enviados?: number; error?: string | null };
      if (r.error) throw new Error(`Volvió a fallar: ${r.error}`);
      return r;
    },
    onSuccess: () => toast.success("Aviso enviado a Slack"),
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ["avisos_faltantes"] }),
  });

  return (
    <section className="space-y-4 rounded-xl border bg-card shadow-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Avisos de faltantes a Slack</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Al importar pedidos en Tiempos, cada pedido con productos «faltante» manda un mensaje al canal de faltantes (secreto
            SLACK_WEBHOOK_FALTANTES). No se avisan los cancelados ni los que tienen productos pendientes, y un faltante ya avisado
            no se repite: si el pedido se vuelve a importar con un faltante nuevo, se avisa solo ese.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <Switch checked={!!ajustes?.avisos_faltantes_slack} disabled={!esAdmin || !ajustes || cambiar.isPending} onCheckedChange={(v) => cambiar.mutate(v)} aria-label="Avisos de faltantes a Slack" />
          Avisos de faltantes a Slack
        </label>
      </div>

      <h3 className="font-semibold">Últimos avisos</h3>
      {error ? <p className="text-sm text-destructive">No se pudieron cargar los avisos.</p>
        : isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p>
        : !avisos?.length ? <p className="text-sm text-muted-foreground">Todavía no se ha enviado ningún aviso de faltantes.</p>
        : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>Pedido</TableHead><TableHead>Fecha</TableHead><TableHead className="text-right">Faltantes</TableHead><TableHead>Resultado</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {avisos.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono font-semibold">{a.codigo_pedido}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(a.enviado_at ?? a.created_at)}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.cantidad}</TableCell>
                    <TableCell className="max-w-96">
                      <Badge variant="outline" className={CLASE[a.estado] ?? ""}>{TEXTO[a.estado] ?? a.estado}</Badge>
                      {a.intentos > 1 && <span className="ml-2 text-xs text-muted-foreground">{a.intentos} intentos</span>}
                      {a.estado === "fallido" && a.error && <p className="mt-1 break-words text-xs text-state-error">{a.error}</p>}
                    </TableCell>
                    <TableCell className="text-right">
                      {(a.estado === "fallido" || (a.estado === "pendiente" && Date.now() - Date.parse(a.created_at) > 5 * 60_000)) && (
                        <Button size="sm" variant="outline" disabled={reintentar.isPending} onClick={() => reintentar.mutate(a.id)}>
                          <RotateCcw className="mr-1 h-4 w-4" />Reintentar
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
    </section>
  );
}
