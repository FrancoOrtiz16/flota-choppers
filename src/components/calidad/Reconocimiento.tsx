import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, CheckCircle2, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { diaCaracas, formatFecha, nombreMes } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Últimos 12 meses (día 1), del más reciente al más antiguo.
const meses = () => {
  const [a, m] = diaCaracas(new Date().toISOString()).split("-").map(Number) as [number, number];
  return Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(a, m - 1 - i, 1)); return d.toISOString().slice(0, 10); });
};
// Condición cumplida o no, con ícono y texto (no solo color).
function Marca({ ok, texto }: { ok: boolean; texto: string }) {
  return <span className={`inline-flex items-center gap-1 ${ok ? "text-state-activo" : "text-state-error"}`}>{ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}{texto}</span>;
}
type Candidato = { chopper_id: string; nombre: string; codigo: string; fuera_turno_a_tiempo: number };

// Reconocimiento a choppers fijos: la base propone a quienes en el mes hicieron al menos N pedidos fuera de su turno
// a tiempo, sin tardanzas sin justificar en esos pedidos ni incidencias disciplinarias. La directiva decide y se registra.
export function Reconocimiento() {
  const qc = useQueryClient();
  const opciones = meses();
  const [mes, setMes] = useState(opciones[1] ?? opciones[0]!);
  const [soloCumplen, setSoloCumplen] = useState(false);
  const [otorgar, setOtorgar] = useState<(Candidato & { reconocimiento: string; nota: string }) | null>(null);
  const { data: choppers } = useChoppers();
  const { data: candidatos, isLoading } = useQuery({
    queryKey: ["reconocimientos", "candidatos", mes],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("candidatos_reconocimiento", { _mes: mes });
      if (error) throw error;
      return (data ?? []).sort((a, b) => Number(b.cumple) - Number(a.cumple) || b.fuera_turno_a_tiempo - a.fuera_turno_a_tiempo);
    },
  });
  const { data: historial } = useQuery({
    queryKey: ["reconocimientos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("reconocimientos").select("*").order("mes", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const registrar = useMutation({
    mutationFn: async (o: NonNullable<typeof otorgar>) => {
      const { error } = await supabase.from("reconocimientos").insert({ mes, chopper_id: o.chopper_id, reconocimiento: o.reconocimiento.trim(), nota: o.nota.trim(), pedidos_fuera_turno: o.fuera_turno_a_tiempo });
      if (error) throw new Error(error.message.includes("solo para choppers fijos") ? "El reconocimiento es solo para choppers fijos." : error.message.includes("duplicate key") ? "Ese chopper ya tiene un reconocimiento este mes." : error.message.includes("row-level security") ? "No tienes permiso para registrar reconocimientos." : "No se pudo registrar el reconocimiento.");
    },
    onSuccess: () => { toast.success("Reconocimiento registrado"); setOtorgar(null); qc.invalidateQueries({ queryKey: ["reconocimientos"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const reconocido = (id: string) => (historial ?? []).some((h) => h.mes === mes && h.chopper_id === id);
  const minimo = candidatos?.[0]?.minimo;
  const lista = (candidatos ?? []).filter((c) => !soloCumplen || c.cumple);
  const chopper = (id: string) => choppers?.find((c) => c.id === id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Solo choppers <b>fijos</b>. Son candidatos los que en el mes hicieron al menos {minimo ?? "N"} pedidos <b>fuera de su turno</b> a tiempo
          (ninguna etapa de esos pedidos sobre el máximo sin justificar) y sin incidencias disciplinarias. El turno es el de su horario semanal vigente.
          La directiva decide el reconocimiento; aquí se registra lo otorgado. El mínimo se cambia en Configuración → Estándares de tiempo.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={soloCumplen} onCheckedChange={(v) => setSoloCumplen(v === true)} />Solo los que cumplen</label>
          <Select value={mes} onValueChange={setMes}><SelectTrigger className="w-48" aria-label="Mes"><SelectValue /></SelectTrigger><SelectContent>{opciones.map((m) => <SelectItem key={m} value={m}>{nombreMes(m.slice(0, 7))}</SelectItem>)}</SelectContent></Select>
        </div>
      </div>
      {isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p> : !lista.length ? <EstadoVacio icono={Award} titulo={soloCumplen ? "Ningún fijo cumple este mes" : "Sin choppers fijos"} /> : (
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Chopper fijo</TableHead><TableHead className="text-right">Pedidos del mes</TableHead><TableHead>Fuera de turno a tiempo</TableHead><TableHead>Tiempos</TableHead><TableHead>Incidencias</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {lista.map((c) => (
                <TableRow key={c.chopper_id} className={c.cumple ? "" : "text-muted-foreground"}>
                  <TableCell className="font-medium text-foreground">{c.nombre}<span className="block text-xs font-normal text-muted-foreground">{c.codigo}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{c.pedidos}</TableCell>
                  <TableCell><Marca ok={c.fuera_turno_a_tiempo >= c.minimo} texto={`${c.fuera_turno_a_tiempo} de ${c.minimo}`} />{c.fuera_turno > c.fuera_turno_a_tiempo && <span className="block text-xs text-muted-foreground">{c.fuera_turno} fuera de turno en total</span>}</TableCell>
                  <TableCell><Marca ok={c.tardanzas_sin_justificar === 0} texto={c.tardanzas_sin_justificar ? `${c.tardanzas_sin_justificar} etapas sin justificar` : "Cumple"} /></TableCell>
                  <TableCell><Marca ok={c.incidencias === 0} texto={c.incidencias ? `${c.incidencias} en el mes` : "Sin incidencias"} /></TableCell>
                  <TableCell className="text-right">
                    {reconocido(c.chopper_id) ? <span className="text-xs text-state-activo">Reconocido</span>
                      : c.cumple && <Button size="sm" onClick={() => setOtorgar({ ...c, reconocimiento: "", nota: "" })}><Award className="mr-1 h-4 w-4" />Registrar</Button>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <section className="space-y-2">
        <h3 className="text-lg font-bold">Historial de reconocidos</h3>
        {!historial?.length ? <p className="text-sm text-muted-foreground">Todavía no hay reconocimientos registrados.</p> : (
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Mes</TableHead><TableHead>Chopper</TableHead><TableHead className="text-right">Fuera de turno</TableHead><TableHead>Reconocimiento</TableHead><TableHead>Registrado</TableHead></TableRow></TableHeader>
              <TableBody>
                {historial.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="whitespace-nowrap">{nombreMes(h.mes.slice(0, 7))}</TableCell>
                    <TableCell>{chopper(h.chopper_id)?.nombre ?? "—"}<span className="block text-xs text-muted-foreground">{chopper(h.chopper_id)?.codigo}</span></TableCell>
                    <TableCell className="text-right tabular-nums">{h.pedidos_fuera_turno ?? "—"}</TableCell>
                    <TableCell className="text-sm">{h.reconocimiento}{h.nota && <span className="block text-xs text-muted-foreground">{h.nota}</span>}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{formatFecha(h.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </section>

      <Dialog open={!!otorgar} onOpenChange={(o) => !o && setOtorgar(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reconocimiento · {otorgar?.nombre}</DialogTitle><DialogDescription>{nombreMes(mes.slice(0, 7))}: {otorgar?.fuera_turno_a_tiempo} pedidos fuera de turno a tiempo y sin incidencias. Registra lo que aprobó la directiva.</DialogDescription></DialogHeader>
          {otorgar && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); registrar.mutate(otorgar); }}>
              <div className="space-y-1"><Label htmlFor="rec-texto">Reconocimiento otorgado</Label><Input id="rec-texto" required minLength={2} maxLength={200} value={otorgar.reconocimiento} onChange={(e) => setOtorgar({ ...otorgar, reconocimiento: e.target.value })} placeholder="Ej.: bono aprobado por la directiva" /></div>
              <div className="space-y-1"><Label htmlFor="rec-nota">Nota (opcional)</Label><Textarea id="rec-nota" rows={2} maxLength={500} value={otorgar.nota} onChange={(e) => setOtorgar({ ...otorgar, nota: e.target.value })} placeholder="Acta o fecha de la reunión de directiva" /></div>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setOtorgar(null)}>Cancelar</Button><Button type="submit" disabled={registrar.isPending}>Registrar</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
