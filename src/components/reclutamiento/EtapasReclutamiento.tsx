import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Flag, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { COLORES_ETAPA, colorEtapa, traducirErrorReclutamiento, useCandidatosPorZona, useEtapas, type EtapaReclutamiento } from "@/lib/reclutamiento";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Form = { nombre: string; descripcion: string; color: string; en_proceso: boolean; palabras: string };
const aForm = (e: EtapaReclutamiento): Form => ({ nombre: e.nombre, descripcion: e.descripcion, color: e.color, en_proceso: e.en_proceso, palabras: e.palabras_clave.join(", ") });
const palabrasDe = (t: string) => t.split(",").map((p) => p.trim()).filter((p) => p.length >= 2);

export function EtapasReclutamiento() {
  const qc = useQueryClient();
  const { esAdmin } = useAuth();
  const { etapas, isLoading } = useEtapas();
  const { data: zonas } = useCandidatosPorZona();
  const [nueva, setNueva] = useState({ nombre: "", color: "azul" });
  const [eliminar, setEliminar] = useState<{ etapa: EtapaReclutamiento; moverA: string } | null>(null);

  // Postulaciones en cada etapa (todas, incluidas las del Archivo).
  const conteo = useMemo(() => {
    const m: Record<string, number> = {};
    for (const z of zonas ?? []) m[z.etapa ?? ""] = (m[z.etapa ?? ""] ?? 0) + Number(z.total ?? 0);
    return m;
  }, [zonas]);
  const refrescar = () => qc.invalidateQueries({ queryKey: ["reclutamiento"] });
  const fallo = (e: Error) => toast.error(traducirErrorReclutamiento(e.message));

  const crear = useMutation({
    mutationFn: async () => {
      const orden = Math.max(0, ...etapas.map((e) => e.orden)) + 1;
      const { error } = await supabase.from("reclutamiento_etapas").insert({ nombre: nueva.nombre.trim(), color: nueva.color, orden });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(`Etapa «${nueva.nombre.trim()}» creada`); setNueva({ nombre: "", color: "azul" }); refrescar(); },
    onError: fallo,
  });

  const mover = useMutation({
    // Intercambia el lugar con la vecina y deja el orden numerado 1, 2, 3… sin huecos.
    mutationFn: async ({ indice, hacia }: { indice: number; hacia: -1 | 1 }) => {
      const lista = [...etapas];
      const [e] = lista.splice(indice, 1);
      lista.splice(indice + hacia, 0, e!);
      for (const [i, x] of lista.entries()) {
        if (x.orden !== i + 1) {
          const { error } = await supabase.from("reclutamiento_etapas").update({ orden: i + 1 }).eq("id", x.id);
          if (error) throw error;
        }
      }
    },
    onSuccess: refrescar,
    onError: fallo,
  });

  const marcarInicial = useMutation({
    mutationFn: async (e: EtapaReclutamiento) => {
      const { error } = await supabase.rpc("marcar_etapa_inicial", { _id: e.id });
      if (error) throw error;
      return e.nombre;
    },
    onSuccess: (nombre) => { toast.success(`Las postulaciones nuevas entrarán como «${nombre}»`); refrescar(); },
    onError: fallo,
  });

  const borrar = useMutation({
    mutationFn: async ({ etapa, moverA }: { etapa: EtapaReclutamiento; moverA: string }) => {
      const { data, error } = await supabase.rpc("eliminar_etapa_reclutamiento", { _id: etapa.id, _mover_a: moverA });
      if (error) throw error;
      return { nombre: etapa.nombre, movidas: Number(data ?? 0), moverA };
    },
    onSuccess: (r) => {
      toast.success(r.movidas ? `Etapa «${r.nombre}» eliminada; ${r.movidas} postulaciones pasaron a «${r.moverA}»` : `Etapa «${r.nombre}» eliminada`);
      setEliminar(null); refrescar();
    },
    onError: fallo,
  });

  if (isLoading) return <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>;

  return (
    <div className="max-w-4xl space-y-4">
      <p className="text-sm text-muted-foreground">
        Las etapas por las que pasa cada postulación. {esAdmin ? "Puedes renombrarlas, cambiar su color y orden, crear nuevas o eliminarlas." : "Solo Administración puede cambiarlas."}{" "}
        Al renombrar una etapa, las postulaciones que estaban en ella y su historial pasan al nombre nuevo.
      </p>

      {etapas.map((e, i) => (
        <EditorEtapa key={`${e.id}-${e.updated_at}`} etapa={e} total={conteo[e.nombre] ?? 0} editable={esAdmin} primera={i === 0} ultima={i === etapas.length - 1}
          onMover={(hacia) => mover.mutate({ indice: i, hacia })} moviendo={mover.isPending}
          onInicial={() => marcarInicial.mutate(e)}
          onEliminar={() => setEliminar({ etapa: e, moverA: etapas.find((x) => x.id !== e.id && x.inicial)?.nombre ?? etapas.find((x) => x.id !== e.id)?.nombre ?? "" })}
          onGuardado={refrescar} />
      ))}

      {esAdmin && (
        <Card className="p-4">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(ev) => { ev.preventDefault(); crear.mutate(); }}>
            <div className="min-w-48 flex-1 space-y-1"><Label htmlFor="etapa-nueva">Nueva etapa</Label><Input id="etapa-nueva" placeholder="Ej.: Documentos pendientes" maxLength={40} value={nueva.nombre} onChange={(ev) => setNueva({ ...nueva, nombre: ev.target.value })} /></div>
            <div className="space-y-1"><Label>Color</Label><SelectorColor valor={nueva.color} onCambio={(color) => setNueva({ ...nueva, color })} /></div>
            <Button type="submit" disabled={nueva.nombre.trim().length < 2 || crear.isPending}><Plus className="mr-1 h-4 w-4" />Agregar etapa</Button>
          </form>
        </Card>
      )}

      <Dialog open={!!eliminar} onOpenChange={(o) => !o && setEliminar(null)}>
        <DialogContent>
          {eliminar && <>
            <DialogHeader>
              <DialogTitle>Eliminar la etapa «{eliminar.etapa.nombre}»</DialogTitle>
              <DialogDescription>
                {conteo[eliminar.etapa.nombre] ? `Tiene ${conteo[eliminar.etapa.nombre]} postulaciones: elige a qué etapa pasan. El cambio queda en el historial de cada una.` : "No tiene postulaciones."}
              </DialogDescription>
            </DialogHeader>
            {!!conteo[eliminar.etapa.nombre] && (
              <div className="space-y-1">
                <Label>Pasar sus postulaciones a</Label>
                <Select value={eliminar.moverA} onValueChange={(v) => setEliminar({ ...eliminar, moverA: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{etapas.filter((x) => x.id !== eliminar.etapa.id).map((x) => <SelectItem key={x.id} value={x.nombre}>{x.nombre}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <DialogFooter>
              <Button variant="ghost" onClick={() => setEliminar(null)}>Cancelar</Button>
              <Button variant="destructive" disabled={borrar.isPending || (!!conteo[eliminar.etapa.nombre] && !eliminar.moverA)} onClick={() => borrar.mutate(eliminar)}>
                {borrar.isPending ? "Eliminando…" : "Eliminar etapa"}
              </Button>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EditorEtapa({ etapa, total, editable, primera, ultima, onMover, moviendo, onInicial, onEliminar, onGuardado }: {
  etapa: EtapaReclutamiento; total: number; editable: boolean; primera: boolean; ultima: boolean;
  onMover: (hacia: -1 | 1) => void; moviendo: boolean; onInicial: () => void; onEliminar: () => void; onGuardado: () => void;
}) {
  const [form, setForm] = useState<Form>(() => aForm(etapa));
  const original = aForm(etapa);
  const cambiado = JSON.stringify(form) !== JSON.stringify(original);
  const guardar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("reclutamiento_etapas").update({
        nombre: form.nombre.trim(), descripcion: form.descripcion.trim(), color: form.color, en_proceso: form.en_proceso, palabras_clave: palabrasDe(form.palabras),
      }).eq("id", etapa.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success(form.nombre.trim() !== etapa.nombre ? `Etapa renombrada a «${form.nombre.trim()}»` : "Etapa guardada"); onGuardado(); },
    onError: (e: Error) => toast.error(traducirErrorReclutamiento(e.message)),
  });

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`h-3 w-3 rounded-full ${colorEtapa(form.color).punto}`} aria-hidden />
        <Badge variant="outline" className={colorEtapa(form.color).clase}>{form.nombre || "—"}</Badge>
        {etapa.inicial && <Badge variant="secondary" title="Las postulaciones nuevas de la hoja entran en esta etapa"><Flag className="mr-1 h-3 w-3" />Inicial</Badge>}
        {form.en_proceso && <Badge variant="secondary" title="No pasa al Archivo aunque la postulación sea antigua">En proceso</Badge>}
        <span className="text-sm text-muted-foreground">{total === 1 ? "1 postulación" : `${total} postulaciones`}</span>
        {editable && (
          <div className="ml-auto flex gap-1">
            <Button size="icon" variant="ghost" disabled={primera || moviendo} onClick={() => onMover(-1)} aria-label="Subir"><ArrowUp className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" disabled={ultima || moviendo} onClick={() => onMover(1)} aria-label="Bajar"><ArrowDown className="h-4 w-4" /></Button>
            {!etapa.inicial && <Button size="sm" variant="ghost" onClick={onInicial} title="Las postulaciones nuevas de la hoja entrarán en esta etapa"><Flag className="mr-1 h-4 w-4" />Hacer inicial</Button>}
            {!etapa.inicial && <Button size="icon" variant="ghost" onClick={onEliminar} aria-label="Eliminar"><Trash2 className="h-4 w-4 text-destructive" /></Button>}
          </div>
        )}
      </div>
      {editable ? (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
          <div className="space-y-1"><Label>Nombre</Label><Input maxLength={40} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></div>
          <div className="space-y-1"><Label>Color</Label><SelectorColor valor={form.color} onCambio={(color) => setForm({ ...form, color })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Descripción (ayuda al elegirla)</Label><Input maxLength={200} value={form.descripcion} placeholder="Ej.: Falta entregar cédula o licencia." onChange={(e) => setForm({ ...form, descripcion: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2">
            <Label>Palabras de la columna «Estatus» de la hoja que llevan a esta etapa</Label>
            <Input value={form.palabras} placeholder="Ej.: documento, pendiente de papeles" onChange={(e) => setForm({ ...form, palabras: e.target.value })} />
            <p className="text-xs text-muted-foreground">Separadas por comas. También vale el nombre exacto de la etapa. Si un texto coincide con varias, gana la palabra más larga.</p>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={form.en_proceso} onCheckedChange={(v) => setForm({ ...form, en_proceso: v })} />En proceso: no pasa al Archivo aunque la postulación tenga más de 60 días
          </label>
          {cambiado && (
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={guardar.isPending || form.nombre.trim().length < 2}>{guardar.isPending ? "Guardando…" : "Guardar cambios"}</Button>
              <Button type="button" variant="ghost" onClick={() => setForm(original)}>Descartar</Button>
            </div>
          )}
        </form>
      ) : (
        <div className="text-sm text-muted-foreground">
          {etapa.descripcion && <p>{etapa.descripcion}</p>}
          {etapa.palabras_clave.length > 0 && <p className="text-xs">Desde la hoja: {etapa.palabras_clave.join(", ")}</p>}
        </div>
      )}
    </Card>
  );
}

function SelectorColor({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  return (
    <Select value={valor} onValueChange={onCambio}>
      <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
      <SelectContent>
        {COLORES_ETAPA.map((c) => (
          <SelectItem key={c.valor} value={c.valor}><span className="flex items-center gap-2"><span className={`h-3 w-3 rounded-full ${c.punto}`} />{c.nombre}</span></SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
