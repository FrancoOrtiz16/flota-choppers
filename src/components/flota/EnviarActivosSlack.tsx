import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Slack } from "lucide-react";
import { toast } from "sonner";
import { enviarChoppersActivosSlack } from "@/lib/slack.functions";
import { diaCaracas, formatFecha, formatHora12 } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import { DIAS, FLOTAS, ZONAS, flotasDeZona, zonaDeFlota, useTurnos } from "@/lib/flota";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const DIA_MS = 86_400_000;
const mover = (dia: string, dias: number) =>
  diaCaracas(new Date(Date.parse(`${dia}T12:00:00-04:00`) + dias * DIA_MS).toISOString());

// Abre un diálogo que pregunta una o dos fechas y publica en Slack los choppers activos de cada una con la hora de su
// turno (un mensaje por fecha). La vista previa usa el mismo criterio que el servidor: estado «Activo» y turno con
// horario en ese día de la semana.
export function EnviarActivosSlack({ className }: { className?: string }) {
  const hoy = diaCaracas(new Date().toISOString());
  const manana = mover(hoy, 1);
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(hoy);
  const [fecha2, setFecha2] = useState("");
  const { data: choppers, isLoading } = useChoppers();
  const { data: turnos } = useTurnos();

  const turno = new Map((turnos ?? []).map((t) => [t.codigo, t]));
  const fechas = [...new Set([fecha, fecha2].filter(Boolean))].sort();
  const vistas = fechas.map((f) => {
    const dia = DIAS[(new Date(`${f}T12:00:00-04:00`).getUTCDay() + 6) % 7]!;
    const delDia = (choppers ?? [])
      .filter((c) => c.estado === "Activo")
      .map((c) => ({ c, t: turno.get(c[dia.campo] ?? "") }));
    const activos = delDia
      .filter((x) => x.t?.hora_inicio)
      .sort(
        (a, b) =>
          a.t!.hora_inicio!.localeCompare(b.t!.hora_inicio!) ||
          (a.c.nombre ?? "").localeCompare(b.c.nombre ?? ""),
      );
    const porConfirmar = delDia.filter((x) => x.c[dia.campo] === "NC").length;
    return { fecha: f, dia, activos, porConfirmar, delDia };
  });

  const enviarFn = useServerFn(enviarChoppersActivosSlack);
  const enviar = useMutation({
    mutationFn: () => enviarFn({ data: { fechas } }),
    onSuccess: (r) => {
      const n = (k: number) => `${k} ${k === 1 ? "chopper activo" : "choppers activos"}`;
      toast.success(
        r.dias.length === 1
          ? r.dias[0]!.choppers
            ? `Enviado a Slack: ${n(r.dias[0]!.choppers)}`
            : "Enviado a Slack: no hay choppers con turno ese día"
          : `Enviado a Slack: ${r.dias.map((d) => `${formatFecha(d.fecha)} ${n(d.choppers)}`).join(" · ")}`,
      );
      setAbierto(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog
      open={abierto}
      onOpenChange={(v) => {
        setAbierto(v);
        if (v) {
          setFecha(hoy);
          setFecha2("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={className}
          title="Publica en Slack los choppers activos de uno o dos días con su horario"
        >
          <Slack className="mr-1 h-4 w-4" />
          Enviar a Slack
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar choppers activos a Slack</DialogTitle>
          <DialogDescription>
            ¿De qué fechas quieres enviar los choppers activos? Puedes elegir hasta dos; se publica
            un mensaje por fecha con la hora de su turno.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="activos-fecha">Fecha</Label>
            <Input
              id="activos-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="activos-fecha2">Segunda fecha (opcional)</Label>
            <Input
              id="activos-fecha2"
              type="date"
              value={fecha2}
              onChange={(e) => setFecha2(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setFecha(hoy);
              setFecha2("");
            }}
          >
            Hoy
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setFecha(manana);
              setFecha2("");
            }}
          >
            Mañana
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setFecha(hoy);
              setFecha2(manana);
            }}
          >
            Hoy y mañana
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="min-h-24 flex-1 overflow-y-auto rounded-md border">
            {!fechas.length ? (
              <p className="p-3 text-sm text-muted-foreground">Elige una fecha.</p>
            ) : isLoading ? (
              <p className="p-3 text-sm text-muted-foreground">Cargando choppers…</p>
            ) : (
              vistas.map(({ fecha: f, dia, activos, porConfirmar, delDia }) => (
                <div key={f} className="border-b last:border-b-0">
                  <p className="sticky top-0 bg-primary/10 px-3 py-1.5 text-sm font-semibold">
                    {dia.largo} {formatFecha(f)} · {activos.length}{" "}
                    {activos.length === 1 ? "chopper activo" : "choppers activos"}
                    {porConfirmar > 0 && ` · ${porConfirmar} por confirmar`}
                  </p>
                  {!activos.length ? (
                    <p className="p-3 text-sm text-muted-foreground">
                      No hay choppers con turno ese día.
                    </p>
                  ) : (
                    ZONAS.map((z) => {
                      const delZona = activos.filter(
                        (x) => zonaDeFlota(x.c.flota).codigo === z.codigo,
                      );
                      if (!delZona.length) return null;
                      const pendientes = delDia.filter(
                        (x) =>
                          x.c[dia.campo] === "NC" && zonaDeFlota(x.c.flota).codigo === z.codigo,
                      ).length;
                      return (
                        <div key={z.codigo} className="border-b last:border-b-0">
                          <p className="bg-primary/15 px-3 py-1.5 text-xs font-bold uppercase tracking-wide">
                            {z.nombre} · {delZona.length}{" "}
                            {delZona.length === 1 ? "chopper activo" : "choppers activos"}
                            {pendientes > 0 && ` · ${pendientes} por confirmar`}
                          </p>
                          {flotasDeZona(z).map((fl) => {
                            const lista = delZona.filter((x) => x.c.flota === fl.codigo);
                            if (!lista.length) return null;
                            return (
                              <div key={fl.codigo}>
                                <p className="bg-muted px-3 py-1.5 text-xs font-semibold">
                                  {fl.nombre} · {lista.length}
                                </p>
                                {lista.map(({ c, t }) => (
                                  <div
                                    key={c.id}
                                    className="flex items-center gap-3 px-3 py-1.5 text-sm"
                                  >
                                    <span className="truncate font-medium">{c.nombre}</span>
                                    <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
                                      {formatHora12(t!.hora_inicio)} – {formatHora12(t!.hora_fin)}
                                      {t!.break_inicio &&
                                        ` · break ${formatHora12(t!.break_inicio)}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })
                  )}

                </div>
              ))
            )}
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={enviar.isPending || !fechas.length || isLoading}
            onClick={() => enviar.mutate()}
          >
            <Slack className="mr-1 h-4 w-4" />
            {enviar.isPending
              ? "Enviando…"
              : fechas.length > 1
                ? "Enviar 2 días a Slack"
                : "Enviar a Slack"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
