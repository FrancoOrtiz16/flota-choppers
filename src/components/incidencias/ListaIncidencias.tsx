import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora } from "@/lib/format";
import { ESTADOS_INCIDENCIA, GRAVEDADES, estadoIncidenciaClase, gravedadClase, traducirErrorIncidencia, useResponsables, type Incidencia } from "@/lib/incidencias";
import { EstadoVacio } from "@/components/EstadoVacio";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { IncidenciaForm, type InicialIncidencia } from "@/components/incidencias/IncidenciaForm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const TODAS = "todas";
const SIN = "__sin";

// Incidencias de un chopper (perfil) o de todos (sección Incidencias), con seguimiento y cierre.
export function ListaIncidencias({ chopperId }: { chopperId?: string }) {
  const qc = useQueryClient();
  const [nueva, setNueva] = useState<InicialIncidencia | null>(null);
  const [estado, setEstado] = useState<string>(chopperId ? TODAS : "Abierta");
  const [gravedad, setGravedad] = useState<string>(TODAS);
  const [busca, setBusca] = useState("");
  const [seguimiento, setSeguimiento] = useState<{ inc: Incidencia; estado: string; consecuencia: string; responsable: string; resolucion: string } | null>(null);
  const { data: responsables } = useResponsables();
  const { data: incidencias } = useQuery({
    queryKey: ["incidencias", chopperId ?? "todas"],
    queryFn: async () => {
      let q = supabase.from("incidencias_detalle").select("*").order("ocurrido_at", { ascending: false }).limit(1000);
      if (chopperId) q = q.eq("chopper_id", chopperId);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
  const actualizar = useMutation({
    mutationFn: async (s: NonNullable<typeof seguimiento>) => {
      const { error } = await supabase.from("incidencias").update({ estado: s.estado, consecuencia: s.consecuencia.trim(), responsable: s.responsable || null, resolucion: s.resolucion.trim() }).eq("id", s.inc.id!);
      if (error) throw new Error(traducirErrorIncidencia(error.message));
    },
    onSuccess: () => { toast.success("Incidencia actualizada"); setSeguimiento(null); qc.invalidateQueries({ queryKey: ["incidencias"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const t = busca.trim().toLowerCase();
  const lista = (incidencias ?? []).filter((i) => (estado === TODAS || i.estado === estado) && (gravedad === TODAS || i.gravedad === gravedad)
    && (!t || `${i.chopper_nombre} ${i.chopper_codigo} ${i.tipo} ${i.descripcion} ${i.codigo_pedido ?? ""}`.toLowerCase().includes(t)));
  const abiertas = (incidencias ?? []).filter((i) => i.estado === "Abierta").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          {!chopperId && <Input className="w-56" placeholder="Buscar chopper, tipo o pedido…" value={busca} onChange={(e) => setBusca(e.target.value)} />}
          <Select value={estado} onValueChange={setEstado}><SelectTrigger className="w-40" aria-label="Estado"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={TODAS}>Todos los estados</SelectItem>{ESTADOS_INCIDENCIA.map((e) => <SelectItem key={e} value={e}>{e}s</SelectItem>)}</SelectContent></Select>
          <Select value={gravedad} onValueChange={setGravedad}><SelectTrigger className="w-40" aria-label="Gravedad"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={TODAS}>Toda gravedad</SelectItem>{GRAVEDADES.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select>
          <p className="pb-2 text-sm text-muted-foreground">{incidencias?.length ?? 0} incidencias · <b className={abiertas ? "text-state-error" : "text-foreground"}>{abiertas} abiertas</b></p>
        </div>
        <Button onClick={() => setNueva({ chopperId: chopperId ?? null })}><Plus className="mr-1 h-4 w-4" />Registrar incidencia</Button>
      </div>

      <Card className="divide-y">
        {!lista.length ? (
          <EstadoVacio icono={ShieldAlert} titulo="Sin incidencias" descripcion="Faltas del Anexo G (con consecuencia escalonada) y sucesos como accidentes, fallas o problemas con clientes." />
        ) : lista.map((i) => (
          <div key={i.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <b>{i.tipo_codigo && `${i.tipo_codigo} · `}{i.tipo}</b>
              <EtiquetaBadge valor={i.gravedad} clases={gravedadClase} />
              <EtiquetaBadge valor={i.estado} clases={estadoIncidenciaClase} />
              {!i.disciplinaria && <span className="text-xs text-muted-foreground">suceso</span>}
              {i.origen === "slack" && <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">Slack</span>}
              <span className="text-sm text-muted-foreground">
                {formatFechaHora(i.ocurrido_at)}
                {!chopperId && <> · <Link to="/flota/$id" params={{ id: i.chopper_id ?? "" }} className="text-primary hover:underline">{i.chopper_nombre}</Link> {i.chopper_codigo}</>}
                {i.codigo_pedido && <> · Pedido <span className="font-mono">{i.codigo_pedido}</span></>}
                {i.responsable_nombre && <> · Responsable: {i.responsable_nombre}</>}
              </span>
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => setSeguimiento({ inc: i, estado: i.estado ?? "Abierta", consecuencia: i.consecuencia ?? "", responsable: i.responsable ?? "", resolucion: i.resolucion ?? "" })}>Seguimiento</Button>
            </div>
            <p className="whitespace-pre-line text-sm">{i.descripcion}</p>
            {i.caso_manual && <p className="whitespace-pre-line text-sm"><span className="text-muted-foreground">Caso{i.registrado_por_externo && ` (reportado por ${i.registrado_por_externo})`}: </span>{i.caso_manual}</p>}
            {i.consecuencia && <p className="text-sm"><span className="text-muted-foreground">Consecuencia{i.vez ? ` (${i.regimen} · ${i.vez}.ª vez)` : ""}: </span>{i.consecuencia}{Number(i.cargo_usd) > 0 && <span className="text-muted-foreground"> · cobrado USD {Number(i.cargo_usd)}</span>}</p>}
            {i.resolucion && <p className="rounded-md bg-muted p-2 text-sm"><span className="text-muted-foreground">Nota{i.resuelta_at && ` de cierre (${formatFechaHora(i.resuelta_at)})`}: </span>{i.resolucion}</p>}
          </div>
        ))}
      </Card>

      <IncidenciaForm inicial={nueva} onCerrar={() => setNueva(null)} />
      <Dialog open={!!seguimiento} onOpenChange={(o) => !o && setSeguimiento(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Seguimiento · {seguimiento?.inc.tipo}</DialogTitle></DialogHeader>
          {seguimiento && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); actualizar.mutate(seguimiento); }}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label>Estado</Label>
                  <Select value={seguimiento.estado} onValueChange={(v) => setSeguimiento({ ...seguimiento, estado: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{ESTADOS_INCIDENCIA.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select>
                </div>
                <div className="space-y-1"><Label>Responsable</Label>
                  <Select value={seguimiento.responsable || SIN} onValueChange={(v) => setSeguimiento({ ...seguimiento, responsable: v === SIN ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value={SIN}>Sin responsable</SelectItem>{(responsables ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre || r.email}</SelectItem>)}</SelectContent></Select>
                </div>
              </div>
              {seguimiento.inc.disciplinaria && <div className="space-y-1"><Label>Consecuencia aplicada</Label><Input maxLength={200} value={seguimiento.consecuencia} onChange={(e) => setSeguimiento({ ...seguimiento, consecuencia: e.target.value })} /></div>}
              <div className="space-y-1"><Label>Nota de seguimiento o de cierre{seguimiento.estado === "Cerrada" && " (obligatoria)"}</Label>
                <Textarea rows={3} required={seguimiento.estado === "Cerrada"} value={seguimiento.resolucion} onChange={(e) => setSeguimiento({ ...seguimiento, resolucion: e.target.value })} />
              </div>
              <DialogFooter><Button type="submit" disabled={actualizar.isPending}>Guardar</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
