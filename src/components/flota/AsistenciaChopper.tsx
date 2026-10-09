import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { diaCaracas, formatFecha, formatHora12, nombreMes } from "@/lib/format";
import { DIAS } from "@/lib/flota";
import {
  estadoAsistenciaClase,
  mesActualAsistencia,
  moverMes,
  traducirErrorAsistencia,
  useAsistenciaChopper,
  useFaltasPendientes,
  type DiaAsistencia,
} from "@/lib/asistencia";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const hoyIso = () => diaCaracas(new Date().toISOString());
const NO_EDITABLES = new Set(["Antes de su ingreso", "Programado"]);
const fechaTexto = (f: string) =>
  new Date(`${f}T12:00:00-04:00`).toLocaleDateString("es-VE", {
    timeZone: "America/Caracas",
    weekday: "long",
    day: "numeric",
    month: "long",
  });

// Calendario mensual de asistencia de un chopper fijo. Los días del horario sin registro cuentan como trabajados;
// al tocar un día pasado se marca falta o justificada (días del horario) o compensación (días libres).
export function AsistenciaChopper({
  chopperId,
  nombre,
  mesInicial,
}: {
  chopperId: string;
  nombre: string;
  mesInicial?: string;
}) {
  const qc = useQueryClient();
  const [mes, setMes] = useState(() => mesInicial ?? mesActualAsistencia());
  const { data: dias, isLoading } = useAsistenciaChopper(chopperId, mes);
  const { data: pendientes } = useFaltasPendientes(chopperId);
  const [dia, setDia] = useState<DiaAsistencia | null>(null);
  const [nota, setNota] = useState("");
  const [tipo, setTipo] = useState("Falta");
  const [faltaId, setFaltaId] = useState("");

  const refrescar = () => qc.invalidateQueries({ queryKey: ["asistencias"] });
  const listo = (msg: string) => {
    toast.success(msg);
    setDia(null);
    refrescar();
  };
  const registrar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("asistencias").insert({
        chopper_id: chopperId,
        fecha: dia!.fecha,
        tipo,
        nota,
        compensa_falta_id: tipo === "Compensación" ? faltaId || null : null,
      });
      if (error) throw new Error(traducirErrorAsistencia(error.message));
    },
    onSuccess: () => listo("Asistencia registrada"),
    onError: (e: Error) => toast.error(e.message),
  });
  const guardarNota = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("asistencias")
        .update({ nota })
        .eq("id", dia!.asistencia_id!);
      if (error) throw new Error(traducirErrorAsistencia(error.message));
    },
    onSuccess: () => listo("Nota guardada"),
    onError: (e: Error) => toast.error(e.message),
  });
  const quitar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("asistencias").delete().eq("id", dia!.asistencia_id!);
      if (error) throw new Error(traducirErrorAsistencia(error.message));
    },
    onSuccess: () => listo("Registro quitado: el día vuelve a su estado según el horario"),
    onError: (e: Error) => toast.error(e.message),
  });

  const abrir = (d: DiaAsistencia) => {
    if (NO_EDITABLES.has(d.estado) || d.fecha > hoyIso()) return;
    setDia(d);
    setNota(d.nota ?? "");
    setTipo(d.estado === "Trabajado" ? "Falta" : "Compensación");
    setFaltaId(pendientes?.[0]?.id ?? "");
  };

  const lista = dias ?? [];
  const cuenta = (...estados: string[]) => lista.filter((d) => estados.includes(d.estado)).length;
  const sinPedidos = lista.filter((d) => d.estado === "Trabajado" && d.pedidos === 0).length;
  const huecos = lista.length ? (new Date(`${lista[0]!.fecha}T12:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const delHorario = dia?.estado === "Trabajado";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Mes anterior"
          onClick={() => setMes(moverMes(mes, -1))}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <p className="min-w-40 text-center font-semibold">{nombreMes(mes.slice(0, 7))}</p>
        <Button
          variant="outline"
          size="icon"
          aria-label="Mes siguiente"
          onClick={() => setMes(moverMes(mes, 1))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        {mes !== mesActualAsistencia() && (
          <Button variant="ghost" size="sm" onClick={() => setMes(mesActualAsistencia())}>
            Mes actual
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          [
            "Días trabajados",
            cuenta("Trabajado", "Compensación"),
            "Del horario más compensaciones",
          ],
          [
            "Faltas del mes",
            cuenta("Falta", "Falta compensada"),
            `${cuenta("Falta compensada")} ya compensadas`,
          ],
          ["Justificadas", cuenta("Justificada"), "Permisos o reposos: se pagan"],
          ["Compensaciones", cuenta("Compensación"), "Días libres trabajados"],
        ].map(([t, v, d]) => (
          <Card key={t as string} className="p-4">
            <p className="text-xs text-muted-foreground">{t}</p>
            <p className="text-2xl font-bold">{v}</p>
            <p className="text-xs text-muted-foreground">{d}</p>
          </Card>
        ))}
        <Card
          className={`p-4 ${pendientes?.length ? "border-state-error/50 bg-state-error/5" : ""}`}
        >
          <p className="text-xs text-muted-foreground">Faltas sin pagar</p>
          <p className={`text-2xl font-bold ${pendientes?.length ? "text-state-error" : ""}`}>
            {pendientes?.length ?? 0}
          </p>
          <p className="text-xs text-muted-foreground">
            {pendientes?.length
              ? `Desde el ${formatFecha(pendientes[0]!.fecha)}`
              : "Todas compensadas"}
          </p>
        </Card>
      </div>

      {sinPedidos > 0 && (
        <p className="text-sm text-state-inactivo">
          {sinPedidos} {sinPedidos === 1 ? "día del horario figura" : "días del horario figuran"}{" "}
          como trabajado sin pedidos registrados: revisa si fueron faltas.
        </p>
      )}

      {isLoading ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="overflow-x-auto">
          <div className="grid min-w-[640px] grid-cols-7 gap-1.5">
            {DIAS.map((d) => (
              <p
                key={d.campo}
                className="pb-1 text-center text-xs font-semibold text-muted-foreground"
              >
                {d.corto}
              </p>
            ))}
            {Array.from({ length: huecos }, (_, i) => (
              <div key={`h${i}`} />
            ))}
            {lista.map((d) => {
              const editable = !NO_EDITABLES.has(d.estado) && d.fecha <= hoyIso();
              return (
                <button
                  key={d.fecha}
                  type="button"
                  disabled={!editable}
                  onClick={() => abrir(d)}
                  title={d.nota || undefined}
                  className={`flex min-h-24 flex-col items-start gap-1 rounded-lg border p-2 text-left text-xs transition-colors ${estadoAsistenciaClase[d.estado] ?? "text-muted-foreground"} ${editable ? "hover:ring-2 hover:ring-primary/40" : "cursor-default opacity-70"}`}
                >
                  <span className="text-sm font-bold text-foreground">
                    {Number(d.fecha.slice(8))}
                  </span>
                  {d.hora_inicio && (
                    <span className="text-muted-foreground">
                      {d.turno} · {formatHora12(d.hora_inicio)}–{formatHora12(d.hora_fin)}
                    </span>
                  )}
                  <span className="font-semibold">{d.estado}</span>
                  {d.compensa_fecha && (
                    <span>Paga la falta del {formatFecha(d.compensa_fecha)}</span>
                  )}
                  {d.compensada_por && <span>Pagada el {formatFecha(d.compensada_por)}</span>}
                  {d.estado !== "Antes de su ingreso" &&
                    d.estado !== "Programado" &&
                    d.pedidos > 0 && (
                      <span className="text-muted-foreground">{d.pedidos} pedidos</span>
                    )}
                  {d.estado === "Trabajado" && d.pedidos === 0 && (
                    <span className="text-state-inactivo">Sin pedidos</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <Dialog open={!!dia} onOpenChange={(v) => !v && setDia(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="first-letter:uppercase">
              {dia && fechaTexto(dia.fecha)}
            </DialogTitle>
            <DialogDescription>
              {nombre} ·{" "}
              {dia?.hora_inicio
                ? `turno ${dia.turno} (${formatHora12(dia.hora_inicio)}–${formatHora12(dia.hora_fin)})`
                : "día libre"}
              {dia ? ` · ${dia.pedidos} pedidos` : ""}
            </DialogDescription>
          </DialogHeader>

          {dia?.asistencia_id ? (
            <p className="text-sm">
              Registrado como <b>{dia.estado}</b>
              {dia.compensa_fecha && `, paga la falta del ${formatFecha(dia.compensa_fecha)}`}
              {dia.compensada_por && `, compensada el ${formatFecha(dia.compensada_por)}`}.
            </p>
          ) : delHorario ? (
            <div>
              <Label>¿Qué pasó ese día?</Label>
              <Select value={tipo} onValueChange={setTipo}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Falta">Falta: no se paga hasta compensarla</SelectItem>
                  <SelectItem value="Justificada">
                    Justificada: permiso o reposo, se paga
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : pendientes?.length ? (
            <div>
              <Label>Trabajó este día libre para pagar la falta del</Label>
              <Select value={faltaId} onValueChange={setFaltaId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pendientes.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {formatFecha(f.fecha)}
                      {f.nota ? ` · ${f.nota}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Es un día libre y no tiene faltas pendientes, así que no hay nada que compensar.
            </p>
          )}

          {(dia?.asistencia_id || delHorario || !!pendientes?.length) && (
            <div>
              <Label htmlFor="asistencia-nota">Nota</Label>
              <Textarea
                id="asistencia-nota"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Motivo, quién avisó, comprobante…"
              />
            </div>
          )}

          <DialogFooter className="gap-2">
            {dia?.asistencia_id ? (
              <>
                <Button
                  variant="outline"
                  disabled={quitar.isPending}
                  onClick={() => quitar.mutate()}
                >
                  Quitar registro
                </Button>
                <Button disabled={guardarNota.isPending} onClick={() => guardarNota.mutate()}>
                  Guardar nota
                </Button>
              </>
            ) : (
              (delHorario || !!pendientes?.length) && (
                <Button disabled={registrar.isPending} onClick={() => registrar.mutate()}>
                  {delHorario
                    ? `Marcar ${tipo === "Falta" ? "falta" : "justificada"}`
                    : "Registrar compensación"}
                </Button>
              )
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
