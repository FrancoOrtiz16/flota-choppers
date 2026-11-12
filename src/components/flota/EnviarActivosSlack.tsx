import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Slack } from "lucide-react";
import { toast } from "sonner";
import { enviarChoppersActivosSlack } from "@/lib/slack.functions";
import { supabase } from "@/integrations/supabase/client";
import { diaCaracas, formatFecha, formatHora12 } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import {
  DIAS,
  ZONAS,
  type ZonaCodigo,
  flotasDeZona,
  zonaDeFlota,
  useTurnos,
} from "@/lib/flota";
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
import { Textarea } from "@/components/ui/textarea";

const DIA_MS = 86_400_000;
const mover = (dia: string, dias: number) =>
  diaCaracas(new Date(Date.parse(`${dia}T12:00:00-04:00`) + dias * DIA_MS).toISOString());

// Abre un diálogo que pregunta una o dos fechas y publica en Slack los choppers activos de UNA zona
// (Caracas o Guarenas-Guatire), agrupados por flota: un mensaje por fecha. La vista previa usa el mismo
// criterio que el servidor: estado «Activo» y turno con horario en esa fecha (turnos_en_fechas: semanal,
// rotativo y cambios por fecha).
export function EnviarActivosSlack({
  zona,
  className,
}: {
  zona: ZonaCodigo;
  className?: string;
}) {
  const hoy = diaCaracas(new Date().toISOString());
  const manana = mover(hoy, 1);
  const z = ZONAS.find((x) => x.codigo === zona) ?? ZONAS[0]!;
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(hoy);
  const [fecha2, setFecha2] = useState("");
  const [comentarios, setComentarios] = useState<Record<string, string>>({});
  const { data: choppers, isLoading } = useChoppers();
  const { data: turnos } = useTurnos();

  const turno = new Map((turnos ?? []).map((t) => [t.codigo, t]));
  const fechas = [...new Set([fecha, fecha2].filter(Boolean))].sort();
  const { data: programados } = useQuery({
    queryKey: ["choppers", "turnos_en_fechas", fechas],
    enabled: abierto && fechas.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("turnos_en_fechas", { _fechas: fechas });
      if (error) throw error;
      return new Map(data.map((x) => [`${x.fecha}|${x.chopper_id}`, x.turno]));
    },
  });
  const vistas = fechas.map((f) => {
    const dia = DIAS[(new Date(`${f}T12:00:00-04:00`).getUTCDay() + 6) % 7]!;
    const delDia = (choppers ?? [])
      .filter((c) => c.estado === "Activo" && zonaDeFlota(c.flota).codigo === z.codigo)
      .map((c) => {
        const codigo = programados?.get(`${f}|${c.id}`) ?? null;
        return { c, codigo, t: turno.get(codigo ?? "") };
      });
    const activos = delDia
      .filter((x) => x.t?.hora_inicio)
      .sort(
        (a, b) =>
          a.t!.hora_inicio!.localeCompare(b.t!.hora_inicio!) ||
          (a.c.nombre ?? "").localeCompare(b.c.nombre ?? ""),
      );
    const porConfirmar = delDia.filter((x) => x.codigo === "NC").length;
    return { fecha: f, dia, activos, porConfirmar };
  });

  const enviarFn = useServerFn(enviarChoppersActivosSlack);
  const enviar = useMutation({
    mutationFn: () =>
      enviarFn({
        data: {
          fechas,
          zona,
          comentarios: Object.fromEntries(
            fechas.map((f) => [f, (comentarios[f] ?? "").trim()]).filter(([, t]) => t),
          ),
        },
      }),
    onSuccess: (r) => {
      const n = (k: number) => `${k} ${k === 1 ? "chopper activo" : "choppers activos"}`;
      toast.success(
        r.dias.length === 1
          ? r.dias[0]!.choppers
            ? `Enviado a Slack (${z.nombre}): ${n(r.dias[0]!.choppers)}`
            : `Enviado a Slack (${z.nombre}): no hay choppers con turno ese día`
          : `Enviado a Slack (${z.nombre}): ${r.dias.map((d) => `${formatFecha(d.fecha)} ${n(d.choppers)}`).join(" · ")}`,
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
          setComentarios({});
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={className}
          title={`Publica en Slack los choppers activos de ${z.nombre} de uno o dos días con su horario`}
        >
          <Slack className="mr-1 h-4 w-4" />
          Enviar {z.nombre}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar choppers activos de {z.nombre} a Slack</DialogTitle>
          <DialogDescription>
            ¿De qué fechas quieres enviar los choppers activos de {z.nombre}? Puedes elegir hasta dos;
            se publica un mensaje por fecha con la hora de su turno.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`activos-fecha-${z.codigo}`}>Fecha</Label>
            <Input
              id={`activos-fecha-${z.codigo}`}
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`activos-fecha2-${z.codigo}`}>Segunda fecha (opcional)</Label>
            <Input
              id={`activos-fecha2-${z.codigo}`}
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
              vistas.map(({ fecha: f, dia, activos, porConfirmar }) => (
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
                    flotasDeZona(z).map((fl) => {
                      const lista = activos.filter((x) => x.c.flota === fl.codigo);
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
                                {t!.break_inicio && ` · break ${formatHora12(t!.break_inicio)}`}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })
                  )}
                </div>
              ))
            )}
          </div>
          {vistas.map(({ fecha: f, dia }) => (
            <div key={`c-${f}`} className="space-y-1">
              <Label htmlFor={`coment-${z.codigo}-${f}`}>
                Comentarios del {dia.largo.toLowerCase()} {formatFecha(f)} (opcional)
              </Label>
              <Textarea
                id={`coment-${z.codigo}-${f}`}
                rows={2}
                maxLength={1500}
                value={comentarios[f] ?? ""}
                onChange={(e) => setComentarios((c) => ({ ...c, [f]: e.target.value }))}
              />
            </div>
          ))}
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
                ? `Enviar 2 días de ${z.nombre}`
                : `Enviar ${z.nombre} a Slack`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
