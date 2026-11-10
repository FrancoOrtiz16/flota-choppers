import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Clock, Lightbulb } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { ahoraInputLocal, inputLocalAIso, isoAInputLocal } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import { GRAVEDADES, aplicaA, sugerirConsecuencia, textoVez, traducirErrorIncidencia, useResponsables, useTiposIncidencia, type Sugerencia } from "@/lib/incidencias";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Datos con los que se abre el formulario (p. ej. desde una tardanza «No justificado»).
export type InicialIncidencia = {
  chopperId?: string | null; pedidoId?: string | null; codigoPedido?: string | null; tipo?: string;
  gravedad?: string; descripcion?: string; justificacionId?: string | null; ocurridoAt?: string | null;
};
const SIN = "__sin";

// Registrar una incidencia: al elegir chopper, tipo y fecha se sugiere la consecuencia de la escalera de su régimen
// (Fijos — Anexo G por tipo; Regulares — Anexo B por contador mensual) con las alertas que se activan.
export function IncidenciaForm({ inicial, onCerrar }: { inicial: InicialIncidencia | null; onCerrar: () => void }) {
  const qc = useQueryClient();
  const { perfil } = useAuth();
  const { data: choppers } = useChoppers();
  const { data: tipos } = useTiposIncidencia();
  const { data: responsables } = useResponsables();
  const [f, setF] = useState({ chopperId: "", tipo: "", gravedad: "Leve", ocurrido: ahoraInputLocal(), codigo: "", descripcion: "", consecuencia: "", responsable: "", reporto: false });
  const [sugerida, setSugerida] = useState<Sugerencia | null>(null);
  const tipo = tipos?.find((t) => t.nombre === f.tipo);
  const disciplinaria = tipo?.disciplinaria ?? false;
  const regimen = choppers?.find((c) => c.id === f.chopperId)?.tipo ?? null;

  useEffect(() => {
    if (!inicial) return;
    const t = tipos?.find((x) => x.nombre === inicial.tipo);
    setF({
      chopperId: inicial.chopperId ?? "", tipo: inicial.tipo ?? "", gravedad: inicial.gravedad ?? t?.gravedad ?? "Leve",
      ocurrido: inicial.ocurridoAt ? isoAInputLocal(inicial.ocurridoAt) : ahoraInputLocal(),
      codigo: inicial.codigoPedido ?? "", descripcion: inicial.descripcion ?? "", consecuencia: "", responsable: perfil?.id ?? "", reporto: false,
    });
    setSugerida(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial]);

  // Consecuencia sugerida y alertas (las faltas llevan consecuencia; los sucesos solo alertas); se puede cambiar antes de guardar.
  useEffect(() => {
    if (!inicial || !f.chopperId || !f.tipo) { setSugerida(null); return; }
    let vigente = true;
    sugerirConsecuencia(f.chopperId, f.tipo, inputLocalAIso(f.ocurrido) ?? undefined, f.reporto).then((s) => {
      if (!vigente) return;
      setSugerida(s);
      setF((x) => ({ ...x, consecuencia: disciplinaria ? s.consecuencia ?? "" : "" }));
    }).catch(() => setSugerida(null));
    return () => { vigente = false; };
  }, [inicial, f.chopperId, f.tipo, f.ocurrido, f.reporto, disciplinaria]);

  const crear = useMutation({
    mutationFn: async () => {
      if (!f.chopperId) throw new Error("Elige el chopper.");
      if (!f.tipo) throw new Error("Elige el tipo de incidencia.");
      const { error } = await supabase.from("incidencias").insert({
        chopper_id: f.chopperId, tipo: f.tipo, gravedad: f.gravedad, descripcion: f.descripcion.trim(),
        ocurrido_at: inputLocalAIso(f.ocurrido) ?? new Date().toISOString(),
        pedido_id: inicial?.pedidoId ?? null, codigo_pedido: inicial?.pedidoId ? null : f.codigo.trim() || null,
        consecuencia: disciplinaria ? f.consecuencia.trim() : "", responsable: f.responsable || null,
        justificacion_id: inicial?.justificacionId ?? null, reporto_a_tiempo: f.reporto,
      });
      if (error) throw new Error(traducirErrorIncidencia(error.message));
    },
    onSuccess: () => { toast.success("Incidencia registrada"); qc.invalidateQueries({ queryKey: ["incidencias"] }); onCerrar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const activos = (choppers ?? []).filter((c) => c.estado !== "Retirado" || c.id === f.chopperId);
  return (
    <Dialog open={!!inicial} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Registrar incidencia</DialogTitle>
          <DialogDescription>Las faltas llevan la consecuencia de la escalera del régimen del chopper (Fijos — Anexo G, Regulares — Anexo B); los sucesos (accidente, salud…) no.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); crear.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2"><Label>Chopper</Label>
              <Select value={f.chopperId || SIN} onValueChange={(v) => setF({ ...f, chopperId: v === SIN ? "" : v })} disabled={!!inicial?.chopperId}>
                <SelectTrigger><SelectValue placeholder="Elegir chopper" /></SelectTrigger>
                <SelectContent><SelectItem value={SIN}>Elegir chopper</SelectItem>{activos.map((c) => <SelectItem key={c.id} value={c.id ?? ""}>{c.nombre} · {c.codigo}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Tipo</Label>
              <Select value={f.tipo || SIN} onValueChange={(v) => { const t = tipos?.find((x) => x.nombre === v); setF({ ...f, tipo: v === SIN ? "" : v, gravedad: t?.gravedad ?? f.gravedad }); }}>
                <SelectTrigger><SelectValue placeholder="Elegir tipo" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={SIN}>Elegir tipo</SelectItem>
                  {(tipos ?? []).filter((t) => (t.activo && aplicaA(t, regimen)) || t.nombre === f.tipo).map((t) => <SelectItem key={t.id} value={t.nombre}>{t.codigo && `${t.codigo} · `}{t.nombre}{!t.disciplinaria && " (suceso)"}</SelectItem>)}
                </SelectContent>
              </Select>
              {tipo?.descripcion && <p className="text-xs text-muted-foreground">{tipo.descripcion}</p>}
            </div>
            <div className="space-y-1"><Label>Gravedad</Label>
              <Select value={f.gravedad} onValueChange={(v) => setF({ ...f, gravedad: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{GRAVEDADES.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>¿Cuándo ocurrió?</Label>
              <div className="flex gap-2">
                <Input type="datetime-local" required value={f.ocurrido} onChange={(e) => setF({ ...f, ocurrido: e.target.value })} />
                <Button type="button" size="icon" variant="outline" aria-label="Ahora" onClick={() => setF({ ...f, ocurrido: ahoraInputLocal() })}><Clock className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="space-y-1"><Label>Pedido (opcional)</Label><Input placeholder="Código del pedido" value={f.codigo} disabled={!!inicial?.pedidoId} onChange={(e) => setF({ ...f, codigo: e.target.value })} /></div>
          </div>
          <div className="space-y-1"><Label>Descripción</Label><Textarea rows={3} required minLength={5} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} placeholder="Qué pasó, dónde y con quién." /></div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={f.reporto} onCheckedChange={(c) => setF({ ...f, reporto: c === true })} className="mt-0.5" />
            <span>Reportó a tiempo con evidencia<span className="block text-xs text-muted-foreground">Fijos: escudo G.6, sin consecuencia económica. Regulares: evento no imputable reportado en máx. 10 min con soporte visual.</span></span>
          </label>
          {disciplinaria && (
            <div className="space-y-1">
              <Label>Consecuencia aplicada</Label>
              <Input maxLength={200} value={f.consecuencia} onChange={(e) => setF({ ...f, consecuencia: e.target.value })} placeholder="Ej.: advertencia" />
              {sugerida?.consecuencia && <p className="flex items-start gap-1 text-xs text-muted-foreground"><Lightbulb className="h-3.5 w-3.5 shrink-0" />{sugerida.regimen} · {textoVez(sugerida) ?? "sin escalera"}: se sugiere «{sugerida.consecuencia}».</p>}
            </div>
          )}
          {!!sugerida?.alertas.length && (
            <ul className="space-y-1 rounded-lg border border-state-error/30 bg-state-error/10 p-3 text-sm text-state-error">
              {sugerida.alertas.map((a) => <li key={a} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{a}</li>)}
            </ul>
          )}
          <div className="space-y-1"><Label>Responsable</Label>
            <Select value={f.responsable || SIN} onValueChange={(v) => setF({ ...f, responsable: v === SIN ? "" : v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={SIN}>Sin responsable</SelectItem>{(responsables ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre || r.email}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={onCerrar}>Cancelar</Button><Button type="submit" disabled={crear.isPending}>{crear.isPending ? "Guardando…" : "Registrar"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
