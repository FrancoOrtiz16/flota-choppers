import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFecha, formatUSD } from "@/lib/format";
import { traducirErrorDeuda, type Debt } from "@/lib/operaciones";
import { FRECUENCIAS_CUOTA, estadoCuotaClase, nombreFrecuencia, previsualizarCuotas, primeraCuotaSugerida, type FrecuenciaCuota } from "@/lib/cuotas";
import { useCuotasDeuda } from "@/lib/cuotas-datos";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Texto corto de la próxima cuota y lo vencido de una deuda (debts_resumen), para tablas y fichas.
export function ProximaCuota({ d }: { d: Pick<Debt, "proxima_cuota" | "proxima_cuota_monto" | "cuotas_vencidas" | "monto_vencido" | "cuotas_calendario" | "saldo" | "numero_cuotas"> }) {
  if (Number(d.saldo ?? 0) <= 0) return null;
  if (!d.cuotas_calendario) return d.numero_cuotas ? <span className="block text-xs text-state-inactivo">Sin fechas de cobro</span> : null;
  return (
    <>
      {!!d.cuotas_vencidas && <span className="block text-xs font-semibold text-state-error">{d.cuotas_vencidas} {d.cuotas_vencidas === 1 ? "vencida" : "vencidas"} · {formatUSD(Number(d.monto_vencido))}</span>}
      {d.proxima_cuota && <span className="block text-xs text-muted-foreground">Próxima: {formatFecha(d.proxima_cuota)} · {formatUSD(Number(d.proxima_cuota_monto))}</span>}
    </>
  );
}

// Calendario de cobro de una deuda: plan (1.ª cuota y frecuencia) y la fecha de cada cuota, que se puede mover.
export function CalendarioCuotasDialog({ deuda, onCerrar }: { deuda: Debt | null; onCerrar: () => void }) {
  const { rol } = useAuth();
  const puedeEditar = rol === "admin" || rol === "soporte";
  const { data: cuotas, isLoading } = useCuotasDeuda(deuda?.id);
  const [plan, setPlan] = useState<{ frecuencia: FrecuenciaCuota; primera: string }>({ frecuencia: "semanal", primera: "" });
  useEffect(() => {
    if (deuda) setPlan({
      frecuencia: (deuda.frecuencia_cuotas as FrecuenciaCuota | null) ?? "semanal",
      primera: deuda.fecha_primera_cuota ?? primeraCuotaSugerida(deuda.fecha_inicio ?? new Date().toISOString().slice(0, 10)),
    });
  }, [deuda]);

  const guardarPlan = useMutation({
    mutationFn: async () => {
      if (!deuda?.id || !plan.primera) throw new Error("Elige la fecha de la primera cuota.");
      const { error } = await supabase.from("debts").update({ frecuencia_cuotas: plan.frecuencia, fecha_primera_cuota: plan.primera }).eq("id", deuda.id);
      if (error) throw new Error(traducirErrorDeuda(error.message));
    },
    onSuccess: () => toast.success("Calendario de cobro guardado"),
    onError: (e: Error) => toast.error(e.message),
  });
  const moverCuota = useMutation({
    mutationFn: async ({ id, fecha }: { id: string; fecha: string }) => {
      if (!fecha) throw new Error("Elige una fecha.");
      const { error } = await supabase.from("debt_cuotas").update({ fecha }).eq("id", id);
      if (error) throw new Error(traducirErrorDeuda(error.message));
    },
    onSuccess: () => toast.success("Fecha de la cuota actualizada"),
    onError: (e: Error) => toast.error(e.message),
  });

  const sinCuotas = !deuda?.numero_cuotas;
  const cambiaPlan = !!deuda && (plan.frecuencia !== deuda.frecuencia_cuotas || plan.primera !== deuda.fecha_primera_cuota);
  const vista = !cuotas?.length && deuda?.numero_cuotas ? previsualizarCuotas(Number(deuda.monto_total), deuda.numero_cuotas, plan.primera, plan.frecuencia) : [];

  return (
    <Dialog open={!!deuda} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-primary" />Calendario de cobro · {deuda?.codigo}</DialogTitle>
          <DialogDescription>
            {deuda?.chopper_nombre} · {deuda?.concepto} · {formatUSD(Number(deuda?.monto_total ?? 0))} en {deuda?.numero_cuotas ?? "—"} cuotas · saldo {formatUSD(Number(deuda?.saldo ?? 0))}
          </DialogDescription>
        </DialogHeader>

        {deuda && Number(deuda.monto_total)>0 && <div className="space-y-2 rounded-xl bg-muted/50 p-4">
          <div className="flex flex-wrap justify-between gap-2 text-sm"><strong>Cubierto {formatUSD(deuda.total_cubierto)} de {formatUSD(deuda.monto_total)}</strong><span>{deuda.cuotas_pagadas} de {deuda.numero_cuotas} cuotas completas</span></div>
          <progress aria-label="Monto cubierto" className="h-2 w-full accent-primary" value={deuda.total_cubierto} max={Number(deuda.monto_total)} />
          {deuda.falta_cuota!=null&&<p className="text-sm">Cuota {(deuda.cuotas_pagadas??0)+1} · abonado {formatUSD(deuda.abono_actual)} · <strong>faltan {formatUSD(deuda.falta_cuota)}</strong></p>}
        </div>}
        {sinCuotas ? (
          <p className="rounded-lg border bg-muted/40 p-3 text-sm">Esta deuda no tiene plan de cuotas, así que no lleva calendario. Se cobra el saldo completo.</p>
        ) : (
          <div className="space-y-5">
            <section className="space-y-3 rounded-lg border p-3">
              <p className="text-sm font-semibold">Plan de cobro <span className="font-normal text-muted-foreground">· {nombreFrecuencia(deuda?.frecuencia_cuotas)}</span></p>
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <div className="space-y-1"><Label>Frecuencia</Label>
                  <Select value={plan.frecuencia} onValueChange={(v) => setPlan({ ...plan, frecuencia: v as FrecuenciaCuota })} disabled={!puedeEditar}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{FRECUENCIAS_CUOTA.map((f) => <SelectItem key={f.valor} value={f.valor}>{f.nombre}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label htmlFor="primera-cuota">Fecha de la 1.ª cuota</Label>
                  <Input id="primera-cuota" type="date" value={plan.primera} disabled={!puedeEditar} onChange={(e) => setPlan({ ...plan, primera: e.target.value })} />
                </div>
                {puedeEditar && <Button disabled={!cambiaPlan || !plan.primera || guardarPlan.isPending} onClick={() => guardarPlan.mutate()}>{cuotas?.length ? "Rehacer fechas" : "Crear calendario"}</Button>}
              </div>
              {!!cuotas?.length && cambiaPlan && <p className="text-xs text-state-inactivo">Al rehacer el calendario se recalculan todas las fechas; las que moviste a mano se pierden.</p>}
            </section>

            {isLoading ? <p className="text-sm text-muted-foreground">Cargando cuotas…</p> : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted"><tr>{["Cuota", "Fecha de cobro", "Monto", "Estado"].map((x) => <th key={x} className="p-2.5">{x}</th>)}</tr></thead>
                  <tbody>
                    {cuotas?.length ? cuotas.map((q) => {
                      const editable = puedeEditar && q.estado !== "Pagada" && q.estado !== "Sin efecto";
                      return (
                        <tr key={q.id} className="border-t">
                          <td className="p-2.5 tabular-nums">{q.numero} / {deuda?.numero_cuotas}</td>
                          <td className="p-2.5">
                            {editable ? (
                              <Input key={`${q.id}-${q.fecha}`} type="date" className="h-8 w-40" aria-label={`Fecha de la cuota ${q.numero}`} defaultValue={q.fecha ?? ""} disabled={moverCuota.isPending}
                                onBlur={(e) => e.target.value && e.target.value !== q.fecha && moverCuota.mutate({ id: q.id!, fecha: e.target.value })} />
                            ) : formatFecha(q.fecha)}
                          </td>
                          <td className="p-2.5 tabular-nums">{formatUSD(Number(q.monto))}
                            {q.pendiente > 0 && q.pendiente < Number(q.monto) && <strong className="block text-xs">Faltan {formatUSD(q.pendiente)}</strong>}
                          </td>
                          <td className="p-2.5"><EtiquetaBadge valor={q.estado} clases={estadoCuotaClase} />{q.dias_atraso != null && <span className="ml-2 text-xs text-state-error">{q.dias_atraso} {q.dias_atraso === 1 ? "día" : "días"} de atraso</span>}</td>
                        </tr>
                      );
                    }) : vista.map((q) => (
                      <tr key={q.numero} className="border-t text-muted-foreground">
                        <td className="p-2.5 tabular-nums">{q.numero} / {deuda?.numero_cuotas}</td>
                        <td className="p-2.5">{formatFecha(q.fecha)}</td>
                        <td className="p-2.5 tabular-nums">{formatUSD(q.monto)}</td>
                        <td className="p-2.5 text-xs">Vista previa: guarda el plan para crearlo</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">Los abonos se suman por número de cuota. Solo al cubrirla completa se marca pagada. El excedente pasa a la siguiente. Las cuotas pagadas antes de registrar la deuda ya aparecen como pagadas. Cambia una fecha y sal del campo para guardarla.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
