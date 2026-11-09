import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Target } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatDia, sumarDias } from "@/lib/feedback";
import { isoToday } from "@/lib/operaciones";
import { usePlanesMejora } from "@/lib/calidad";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

// Plan de mejora del chopper: objetivo, acción acordada, fecha de revisión y resultado.
export function PlanMejora({ chopperId }: { chopperId: string }) {
  const qc = useQueryClient();
  const { data: planes } = usePlanesMejora(chopperId);
  const [nuevo, setNuevo] = useState<{ objetivo: string; accion: string; fecha: string } | null>(null);
  const [resultados, setResultados] = useState<Record<string, string>>({});
  const refrescar = () => qc.invalidateQueries({ queryKey: ["planes_mejora"] });
  const crear = useMutation({
    mutationFn: async (n: NonNullable<typeof nuevo>) => {
      const { error } = await supabase.from("planes_mejora").insert({ chopper_id: chopperId, objetivo: n.objetivo.trim(), accion: n.accion.trim(), fecha_revision: n.fecha });
      if (error) throw new Error(error.message.includes("check") ? "Escribe el objetivo y la acción (mínimo 3 caracteres)." : "No se pudo guardar el plan.");
    },
    onSuccess: () => { toast.success("Plan de mejora guardado"); setNuevo(null); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const guardarResultado = useMutation({
    mutationFn: async ({ id, resultado }: { id: string; resultado: string }) => {
      const { error } = await supabase.from("planes_mejora").update({ resultado: resultado.trim() }).eq("id", id);
      if (error) throw new Error("No se pudo guardar el resultado.");
    },
    onSuccess: () => { toast.success("Resultado guardado"); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">Lo acordado con el chopper para mejorar. Los planes sin resultado aparecen en el generador de feedback.</p>
        <Button onClick={() => setNuevo({ objetivo: "", accion: "", fecha: sumarDias(isoToday(), 14) })}><Plus className="mr-1 h-4 w-4" />Nuevo plan</Button>
      </div>
      {nuevo && (
        <Card className="space-y-3 p-4">
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); crear.mutate(nuevo); }}>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="pm-obj">Objetivo</Label><Input id="pm-obj" required minLength={3} maxLength={300} value={nuevo.objetivo} onChange={(e) => setNuevo({ ...nuevo, objetivo: e.target.value })} placeholder="Ej.: bajar la caja a menos de 12 min" /></div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="pm-acc">Acción acordada</Label><Textarea id="pm-acc" rows={2} required minLength={3} maxLength={500} value={nuevo.accion} onChange={(e) => setNuevo({ ...nuevo, accion: e.target.value })} placeholder="Qué va a hacer el chopper y cómo lo apoya Soporte" /></div>
            <div className="space-y-1"><Label htmlFor="pm-fec">Fecha de revisión</Label><Input id="pm-fec" type="date" required value={nuevo.fecha} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} /></div>
            <div className="flex items-end justify-end gap-2"><Button type="button" variant="outline" onClick={() => setNuevo(null)}>Cancelar</Button><Button type="submit" disabled={crear.isPending}>Guardar plan</Button></div>
          </form>
        </Card>
      )}
      {!planes?.length && !nuevo ? <EstadoVacio icono={Target} titulo="Sin plan de mejora" /> : (
        <Card className="divide-y">
          {(planes ?? []).map((p) => {
            const vencido = !p.resultado.trim() && p.fecha_revision < isoToday();
            const texto = resultados[p.id] ?? p.resultado;
            return (
              <div key={p.id} className="space-y-2 p-4">
                <p className="font-semibold">{p.objetivo}</p>
                <p className="text-sm"><span className="text-muted-foreground">Acción acordada: </span>{p.accion}</p>
                <p className={`text-sm ${vencido ? "font-medium text-state-error" : "text-muted-foreground"}`}>Revisión: {formatDia(p.fecha_revision)}{vencido && " · pendiente de revisar"}</p>
                <div className="flex flex-wrap items-end gap-2">
                  <Textarea aria-label="Resultado" rows={2} maxLength={1000} className="min-w-64 flex-1" placeholder="Resultado de la revisión" value={texto} onChange={(e) => setResultados({ ...resultados, [p.id]: e.target.value })} />
                  <Button size="sm" variant="outline" disabled={texto === p.resultado || guardarResultado.isPending} onClick={() => guardarResultado.mutate({ id: p.id, resultado: texto })}>Guardar resultado</Button>
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
