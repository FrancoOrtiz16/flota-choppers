import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageSquareWarning } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora } from "@/lib/format";
import { useResponsables } from "@/lib/incidencias";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Calificacion } from "@/components/pedidos/Calificacion";
import { PedidoForm } from "@/components/pedidos/PedidoForm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SIN = "__sin";
type Caso = { id: string; estado: string; responsable: string; nota: string; codigo: string };

// Casos abiertos por calificación ≤ 3 o por palabras clave del comentario (Configuración → Calidad).
export function CasosCalificacion() {
  const qc = useQueryClient();
  const [estado, setEstado] = useState("Abierto");
  const [pedido, setPedido] = useState<string | null>(null);
  const [caso, setCaso] = useState<Caso | null>(null);
  const { data: responsables } = useResponsables();
  const { data: casos } = useQuery({
    queryKey: ["casos_calificacion", estado],
    queryFn: async () => {
      const { data, error } = await supabase.from("casos_calificacion_detalle").select("*").eq("estado", estado).order("pedido_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data;
    },
  });
  const guardar = useMutation({
    mutationFn: async (c: Caso) => {
      const { error } = await supabase.from("casos_calificacion").update({ estado: c.estado, responsable: c.responsable || null, nota_cierre: c.nota.trim() }).eq("id", c.id);
      if (error) throw new Error(error.message.includes("casos_calificacion_cierre") ? "Para cerrar el caso escribe la nota de cierre." : "No se pudo guardar el caso.");
    },
    onSuccess: () => { toast.success("Caso actualizado"); setCaso(null); qc.invalidateQueries({ queryKey: ["casos_calificacion"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">Se abre un caso solo cuando un pedido recibe calificación de 3 o menos, o un comentario con las palabras clave de Configuración → Calidad. Asigna un responsable y ciérralo con una nota.</p>
        <Select value={estado} onValueChange={setEstado}><SelectTrigger className="w-40" aria-label="Estado"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Abierto">Abiertos</SelectItem><SelectItem value="Cerrado">Cerrados</SelectItem></SelectContent></Select>
      </div>
      <Card className="divide-y">
        {!casos?.length ? <EstadoVacio icono={MessageSquareWarning} titulo={estado === "Abierto" ? "Sin casos abiertos" : "Sin casos cerrados"} /> : casos.map((c) => (
          <div key={c.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0 space-y-1">
              <p className="text-sm"><button type="button" className="font-mono font-semibold text-primary hover:underline" onClick={() => setPedido(c.pedido_id)}>{c.codigo_pedido}</button> · {c.comercio} · {formatFechaHora(c.pedido_at)} · {c.chopper_nombre ? `${c.chopper_nombre} (${c.chopper_codigo})` : "Sin chopper"}</p>
              <Calificacion valor={c.calificacion_cliente} comentario={c.comentario_cliente} predefinidos={c.comentarios_predefinidos} />
              <p className="text-xs text-muted-foreground">Motivo: {c.motivo}{c.responsable_nombre && ` · Responsable: ${c.responsable_nombre}`}</p>
              {c.nota_cierre && <p className="rounded-md bg-muted p-2 text-sm">{c.nota_cierre}</p>}
            </div>
            <Button size="sm" variant="outline" onClick={() => setCaso({ id: c.id!, estado: c.estado ?? "Abierto", responsable: c.responsable ?? "", nota: c.nota_cierre ?? "", codigo: c.codigo_pedido ?? "" })}>Seguimiento</Button>
          </div>
        ))}
      </Card>
      <Dialog open={!!caso} onOpenChange={(o) => !o && setCaso(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Caso del pedido {caso?.codigo}</DialogTitle><DialogDescription>Asigna un responsable y, al resolverlo, ciérralo con una nota.</DialogDescription></DialogHeader>
          {caso && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); guardar.mutate(caso); }}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label>Estado</Label><Select value={caso.estado} onValueChange={(v) => setCaso({ ...caso, estado: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Abierto">Abierto</SelectItem><SelectItem value="Cerrado">Cerrado</SelectItem></SelectContent></Select></div>
                <div className="space-y-1"><Label>Responsable</Label><Select value={caso.responsable || SIN} onValueChange={(v) => setCaso({ ...caso, responsable: v === SIN ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value={SIN}>Sin responsable</SelectItem>{(responsables ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre || r.email}</SelectItem>)}</SelectContent></Select></div>
              </div>
              <div className="space-y-1"><Label>Nota de cierre{caso.estado === "Cerrado" && " (obligatoria)"}</Label><Textarea rows={3} maxLength={2000} required={caso.estado === "Cerrado"} value={caso.nota} onChange={(e) => setCaso({ ...caso, nota: e.target.value })} placeholder="Qué se habló con el cliente o el chopper y cómo se resolvió." /></div>
              <DialogFooter><Button type="submit" disabled={guardar.isPending}>Guardar</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <PedidoForm abierto={!!pedido} pedidoId={pedido} onCerrar={() => setPedido(null)} />
    </div>
  );
}
