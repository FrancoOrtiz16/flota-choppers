import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { diaCaracas, formatFecha } from "@/lib/format";
import { DIAS, fechaDeSemana, rotativoTexto, traducirErrorDb, turnoTexto, useExcepcionesHorario, useTurnos, type Chopper } from "@/lib/flota";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Pestaña Horario de la ficha: la semana en curso tal como la calcula la base (semanal, rotativo y cambios por
// fecha), el horario base y los cambios puntuales por fecha («hoy no puede», «mañana viene aunque no le toca»).
export function HorarioChopper({ c }: { c: Chopper }) {
  const qc = useQueryClient();
  const { data: turnos } = useTurnos();
  const hoy = diaCaracas(new Date().toISOString());
  const desde = c.semana_desde ?? hoy;
  const { data: excepciones } = useExcepcionesHorario(c.id!, desde);
  const [nuevo, setNuevo] = useState({ fecha: hoy, turno: "LIB", motivo: "" });
  const conHorario = (turnos ?? []).filter((t) => t.aplica_a === "Ambos" || t.aplica_a === c.tipo);
  const cambioDe = (fecha: string) => excepciones?.find((e) => e.fecha === fecha);

  const refrescar = () => qc.invalidateQueries({ queryKey: ["choppers"] });
  const agregar = useMutation({
    mutationFn: async () => {
      if (!nuevo.fecha) throw new Error("Elige la fecha.");
      const { error } = await supabase.from("turnos_excepciones").insert({ chopper_id: c.id!, fecha: nuevo.fecha, turno: nuevo.turno, motivo: nuevo.motivo.trim() });
      if (error) throw new Error(traducirErrorDb(error.message));
    },
    onSuccess: () => { toast.success(`Cambio guardado para el ${formatFecha(nuevo.fecha)}`); setNuevo({ ...nuevo, motivo: "" }); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const quitar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("turnos_excepciones").delete().eq("id", id);
      if (error) throw new Error(traducirErrorDb(error.message));
    },
    onSuccess: () => { toast.success("Cambio borrado: vuelve a su horario"); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">Esta semana</h3>
          <p className="text-sm text-muted-foreground">
            {c.rotativo_turno ? <>Rotativo: <b className="text-foreground">{rotativoTexto(c)}</b> desde el {formatFecha(c.rotativo_desde)}</> : "Horario semanal"}
          </p>
        </div>
        {c.tipo === "Regular" && <p className="text-sm text-muted-foreground">El horario del chopper Regular es una preferencia de disponibilidad, no un turno obligatorio.</p>}
        <div className="grid gap-2 sm:grid-cols-7">
          {DIAS.map((d, i) => {
            const fecha = fechaDeSemana(desde, i);
            const cod = c.semana?.[i] ?? null;
            const cambio = cambioDe(fecha);
            return (
              <div key={d.campo} className={`rounded-lg border p-3 ${fecha === hoy ? "ring-2 ring-primary" : ""} ${!cod ? "border-state-error/50 bg-state-error/5" : ""}`}>
                <p className="text-xs font-semibold text-muted-foreground">{d.largo} {formatFecha(fecha).slice(0, 5)}</p>
                <p className={`mt-1 text-sm font-medium ${!cod ? "text-state-error" : ""}`}>{turnoTexto(cod, turnos)}</p>
                {cambio && <p className="mt-1 text-[11px] text-muted-foreground" title={cambio.motivo || undefined}>Cambio puntual{cambio.motivo ? `: ${cambio.motivo}` : ""}</p>}
              </div>
            );
          })}
        </div>
        {!c.rotativo_turno && excepciones?.length ? (
          <p className="text-xs text-muted-foreground">Horario semanal base: {DIAS.map((d) => `${d.corto} ${c[d.campo] ?? "—"}`).join(" · ")}</p>
        ) : null}
      </Card>

      <Card className="space-y-4 p-5">
        <div>
          <h3 className="flex items-center gap-2 font-semibold"><CalendarClock className="h-4 w-4" />Cambios por fecha</h3>
          <p className="text-sm text-muted-foreground">Para un día puntual: «Libre» si no puede, o el turno que hará si viene aunque no le toque. Manda sobre su horario solo ese día; Mapas, cobertura, Slack y Asistencia lo toman.</p>
        </div>
        <form className="grid gap-3 sm:grid-cols-[10rem_14rem_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); agregar.mutate(); }}>
          <div className="space-y-1"><Label>Fecha</Label><Input type="date" value={nuevo.fecha} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} /></div>
          <div className="space-y-1">
            <Label>Ese día</Label>
            <Select value={nuevo.turno} onValueChange={(t) => setNuevo({ ...nuevo, turno: t })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {conHorario.map((t) => <SelectItem key={t.codigo} value={t.codigo}>{t.codigo === "LIB" ? "Libre (no trabaja)" : `${t.codigo} · ${t.nombre}`}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>Motivo (opcional)</Label><Input maxLength={300} placeholder="Ej. tiene clases" value={nuevo.motivo} onChange={(e) => setNuevo({ ...nuevo, motivo: e.target.value })} /></div>
          <Button type="submit" disabled={agregar.isPending}>{agregar.isPending ? "Guardando…" : "Agregar"}</Button>
        </form>
        {excepciones?.length ? (
          <ul className="divide-y rounded-md border">
            {excepciones.map((e) => (
              <li key={e.id} className="flex items-center gap-3 p-3 text-sm">
                <span className="w-24 font-mono">{formatFecha(e.fecha)}</span>
                <span className="font-medium">{e.turno === "LIB" ? "Libre" : turnoTexto(e.turno, turnos)}</span>
                <span className="flex-1 text-muted-foreground">{e.motivo}</span>
                <Button size="icon" variant="ghost" aria-label={`Borrar el cambio del ${formatFecha(e.fecha)}`} disabled={quitar.isPending} onClick={() => quitar.mutate(e.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No hay cambios cargados desde esta semana.</p>}
      </Card>
    </div>
  );
}
