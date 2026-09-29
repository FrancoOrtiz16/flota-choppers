import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clock, Plus, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ahoraInputLocal, formatFechaHora, inputLocalAIso } from "@/lib/format";
import { ESTADOS_INCIDENCIA, GRAVEDADES, TIPOS_INCIDENCIA, estadoIncidenciaClase, gravedadClase, type Incidencia } from "@/lib/incidencias";
import { EstadoVacio } from "@/components/EstadoVacio";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const nueva = () => ({ ocurrido_at: ahoraInputLocal(), tipo: "Accidente" as string, gravedad: "Media" as string, descripcion: "", codigo_pedido: "" });

function traducir(msg: string) {
  if (msg.includes("incidencia_resolucion")) return "Para cerrar la incidencia describe cómo se resolvió.";
  if (msg.includes("incidencias_descripcion_check")) return "Describe qué ocurrió (mínimo 5 caracteres).";
  if (msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  return "No se pudo guardar la incidencia.";
}

export function IncidenciasChopper({ chopperId }: { chopperId: string }) {
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState(nueva);
  const [seguimiento, setSeguimiento] = useState<{ inc: Incidencia; estado: string; resolucion: string } | null>(null);

  const { data: incidencias } = useQuery({
    queryKey: ["incidencias", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase.from("incidencias").select("*").eq("chopper_id", chopperId).order("ocurrido_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const refrescar = () => qc.invalidateQueries({ queryKey: ["incidencias"] });
  const crear = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("incidencias").insert({
        chopper_id: chopperId, tipo: form.tipo, gravedad: form.gravedad, descripcion: form.descripcion.trim(),
        codigo_pedido: form.codigo_pedido.trim() || null, ocurrido_at: inputLocalAIso(form.ocurrido_at) ?? new Date().toISOString(),
      });
      if (error) throw new Error(traducir(error.message));
    },
    onSuccess: () => { toast.success("Incidencia registrada"); setAbierto(false); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const actualizar = useMutation({
    mutationFn: async (s: { id: string; estado: string; resolucion: string }) => {
      const { error } = await supabase.from("incidencias").update({ estado: s.estado, resolucion: s.resolucion.trim() }).eq("id", s.id);
      if (error) throw new Error(traducir(error.message));
    },
    onSuccess: () => { toast.success("Incidencia actualizada"); setSeguimiento(null); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const abiertas = (incidencias ?? []).filter((i) => i.estado !== "Resuelta").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{incidencias?.length ?? 0} incidencias · <b className={abiertas ? "text-state-error" : "text-foreground"}>{abiertas} sin resolver</b></p>
        <Button onClick={() => { setForm(nueva()); setAbierto(true); }}><Plus className="mr-1 h-4 w-4" />Registrar incidencia</Button>
      </div>

      <Card className="divide-y">
        {!incidencias?.length ? (
          <EstadoVacio icono={ShieldAlert} titulo="Sin incidencias" descripcion="Registra aquí lo que le ocurra al chopper: accidentes, fallas, robos, problemas con clientes o comercios." />
        ) : incidencias.map((i) => (
          <div key={i.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <b>{i.tipo}</b>
              <EtiquetaBadge valor={i.gravedad} clases={gravedadClase} />
              <EtiquetaBadge valor={i.estado} clases={estadoIncidenciaClase} />
              <span className="text-sm text-muted-foreground">{formatFechaHora(i.ocurrido_at)}{i.codigo_pedido && <> · Pedido <span className="font-mono">{i.codigo_pedido}</span></>}</span>
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => setSeguimiento({ inc: i, estado: i.estado, resolucion: i.resolucion })}>Seguimiento</Button>
            </div>
            <p className="whitespace-pre-line text-sm">{i.descripcion}</p>
            {i.resolucion && <p className="rounded-md bg-muted p-2 text-sm"><span className="text-muted-foreground">Resolución{i.resuelta_at && ` (${formatFechaHora(i.resuelta_at)})`}: </span>{i.resolucion}</p>}
          </div>
        ))}
      </Card>

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Registrar incidencia</DialogTitle></DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); crear.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Tipo</Label>
                <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{TIPOS_INCIDENCIA.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Gravedad</Label>
                <Select value={form.gravedad} onValueChange={(v) => setForm({ ...form, gravedad: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{GRAVEDADES.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>¿Cuándo ocurrió?</Label>
                <div className="flex gap-2">
                  <Input type="datetime-local" required value={form.ocurrido_at} onChange={(e) => setForm({ ...form, ocurrido_at: e.target.value })} />
                  <Button type="button" size="icon" variant="outline" aria-label="Ahora" onClick={() => setForm({ ...form, ocurrido_at: ahoraInputLocal() })}><Clock className="h-4 w-4" /></Button>
                </div>
              </div>
              <div className="space-y-1"><Label>Pedido (opcional)</Label><Input placeholder="Código del pedido" value={form.codigo_pedido} onChange={(e) => setForm({ ...form, codigo_pedido: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label>¿Qué le ocurrió?</Label><Textarea rows={4} required minLength={5} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} placeholder="Describe lo sucedido, dónde fue y cómo quedó el chopper." /></div>
            <DialogFooter><Button type="submit" disabled={crear.isPending}>{crear.isPending ? "Guardando…" : "Registrar"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!seguimiento} onOpenChange={(o) => !o && setSeguimiento(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Seguimiento · {seguimiento?.inc.tipo}</DialogTitle></DialogHeader>
          {seguimiento && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); actualizar.mutate({ id: seguimiento.inc.id, estado: seguimiento.estado, resolucion: seguimiento.resolucion }); }}>
              <div className="space-y-1"><Label>Estado</Label>
                <Select value={seguimiento.estado} onValueChange={(v) => setSeguimiento({ ...seguimiento, estado: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{ESTADOS_INCIDENCIA.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Resolución / notas de seguimiento{seguimiento.estado === "Resuelta" && " (obligatoria)"}</Label>
                <Textarea rows={3} required={seguimiento.estado === "Resuelta"} value={seguimiento.resolucion} onChange={(e) => setSeguimiento({ ...seguimiento, resolucion: e.target.value })} />
              </div>
              <DialogFooter><Button type="submit" disabled={actualizar.isPending}>Guardar</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
