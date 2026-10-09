import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Slack } from "lucide-react";
import { toast } from "sonner";
import { enviarChoppersActivosSlack } from "@/lib/slack.functions";
import { diaCaracas, formatHora12 } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import { DIAS, FLOTAS, useTurnos } from "@/lib/flota";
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

// Abre un diálogo que pregunta la fecha y publica en Slack los choppers activos ese día con la hora de su turno.
// La vista previa usa el mismo criterio que el servidor: estado «Activo» y turno con horario en ese día de la semana.
export function EnviarActivosSlack({ className }: { className?: string }) {
  const hoy = diaCaracas(new Date().toISOString());
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(hoy);
  const { data: choppers, isLoading } = useChoppers();
  const { data: turnos } = useTurnos();

  const dia = fecha ? DIAS[(new Date(`${fecha}T12:00:00-04:00`).getUTCDay() + 6) % 7]! : null;
  const turno = new Map((turnos ?? []).map((t) => [t.codigo, t]));
  const delDia = (choppers ?? [])
    .filter((c) => c.estado === "Activo" && dia)
    .map((c) => ({ c, t: turno.get(c[dia!.campo] ?? "") }));
  const activos = delDia
    .filter((x) => x.t?.hora_inicio)
    .sort(
      (a, b) =>
        a.t!.hora_inicio!.localeCompare(b.t!.hora_inicio!) ||
        (a.c.nombre ?? "").localeCompare(b.c.nombre ?? ""),
    );
  const porConfirmar = delDia.filter((x) => x.c[dia!.campo] === "NC").length;

  const enviarFn = useServerFn(enviarChoppersActivosSlack);
  const enviar = useMutation({
    mutationFn: () => enviarFn({ data: { fecha } }),
    onSuccess: (r) => {
      toast.success(
        r.choppers
          ? `Enviado a Slack: ${r.choppers} ${r.choppers === 1 ? "chopper activo" : "choppers activos"}`
          : "Enviado a Slack: no hay choppers con turno ese día",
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
        if (v) setFecha(hoy);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={className}
          title="Publica en Slack los choppers activos de un día con su horario"
        >
          <Slack className="mr-1 h-4 w-4" />
          Enviar a Slack
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar choppers activos a Slack</DialogTitle>
          <DialogDescription>
            ¿De qué fecha quieres enviar los choppers activos? Se publican con la hora de su turno.
          </DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor="activos-fecha">Fecha</Label>
          <Input
            id="activos-fecha"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => setFecha(hoy)}>
            Hoy
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setFecha(mover(hoy, 1))}>
            Mañana
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <Label>
            {dia ? `${dia.largo} · ` : ""}
            {activos.length} {activos.length === 1 ? "chopper activo" : "choppers activos"}
            {porConfirmar > 0 && ` · ${porConfirmar} por confirmar`}
          </Label>
          <div className="min-h-24 flex-1 overflow-y-auto rounded-md border">
            {!fecha ? (
              <p className="p-3 text-sm text-muted-foreground">Elige una fecha.</p>
            ) : isLoading ? (
              <p className="p-3 text-sm text-muted-foreground">Cargando choppers…</p>
            ) : !activos.length ? (
              <p className="p-3 text-sm text-muted-foreground">
                No hay choppers con turno ese día.
              </p>
            ) : (
              FLOTAS.map((f) => {
                const lista = activos.filter((x) => x.c.flota === f.codigo);
                if (!lista.length) return null;
                return (
                  <div key={f.codigo} className="border-b last:border-b-0">
                    <p className="bg-muted px-3 py-1.5 text-xs font-semibold">
                      {f.nombre} · {lista.length}
                    </p>
                    {lista.map(({ c, t }) => (
                      <div key={c.id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                        <span className="truncate font-medium">{c.nombre}</span>
                        <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
                          {formatHora12(t!.hora_inicio)} – {formatHora12(t!.hora_fin)}
                          {t!.break_inicio && ` · break ${formatHora12(t!.break_inicio)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })
            )}
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={enviar.isPending || !fecha || isLoading}
            onClick={() => enviar.mutate()}
          >
            <Slack className="mr-1 h-4 w-4" />
            {enviar.isPending ? "Enviando…" : "Enviar a Slack"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
