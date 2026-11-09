import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Slack } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { enviarTiemposSlack } from "@/lib/slack.functions";
import { diaCaracas, formatFechaHora } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const TODOS = "todos";
const PAGINA = 1000;
const siguiente = (dia: string) =>
  diaCaracas(new Date(Date.parse(`${dia}T00:00:00-04:00`) + 86_400_000).toISOString());

// Abre un diálogo para publicar en Slack los tiempos por etapa: se elige el rango de días (por defecto hoy), el chopper
// (en la vista general) y qué pedidos entregados del rango incluir. Con chopperId fijo, solo los de ese chopper.
// Con «abierto» y «onAbiertoChange» lo abre otro control (p. ej. el menú Compartir del perfil) y no muestra su botón.
export function EnviarSlack({ chopperId, className, abierto: abiertoExterno, onAbiertoChange }: {
  chopperId?: string;
  className?: string;
  abierto?: boolean;
  onAbiertoChange?: (abierto: boolean) => void;
}) {
  const hoy = diaCaracas(new Date().toISOString());
  const [abiertoPropio, setAbiertoPropio] = useState(false);
  const controlado = abiertoExterno !== undefined;
  const abierto = controlado ? abiertoExterno : abiertoPropio;
  const setAbierto = (v: boolean) => (controlado ? onAbiertoChange?.(v) : setAbiertoPropio(v));
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [chopper, setChopper] = useState(TODOS);
  const [buscar, setBuscar] = useState("");
  // Se guardan los pedidos quitados: así, por defecto, entran todos los del rango.
  const [quitados, setQuitados] = useState<Set<string>>(new Set());
  const rangoValido = !!desde && !!hasta && desde <= hasta;

  const { data: pedidos, isLoading } = useQuery({
    queryKey: ["orders", "slack", chopperId ?? TODOS, desde, hasta],
    enabled: abierto && rangoValido,
    queryFn: async () => {
      const filas = [];
      for (let pag = 0; ; pag += PAGINA) {
        let q = supabase
          .from("orders_tiempos")
          .select("id, codigo_pedido, chopper_id, chopper_nombre, entregado_at")
          .gte("entregado_at", `${desde}T00:00:00-04:00`)
          .lt("entregado_at", `${siguiente(hasta)}T00:00:00-04:00`)
          .or("cancelado.is.null,cancelado.eq.false")
          .eq("es_prueba", false)
          .order("entregado_at")
          .range(pag, pag + PAGINA - 1);
        if (chopperId) q = q.eq("chopper_id", chopperId);
        const { data, error } = await q;
        if (error) throw error;
        filas.push(...data);
        if (data.length < PAGINA) break;
      }
      return filas;
    },
  });

  const choppers = useMemo(
    () =>
      [
        ...new Map(
          (pedidos ?? [])
            .filter((o) => o.chopper_id)
            .map((o) => [o.chopper_id!, o.chopper_nombre ?? "—"]),
        ),
      ].sort((a, b) => a[1].localeCompare(b[1])),
    [pedidos],
  );
  const delChopper = (pedidos ?? []).filter((o) => chopper === TODOS || o.chopper_id === chopper);
  const texto = buscar.trim().toLowerCase();
  const visibles = texto
    ? delChopper.filter((o) =>
        `${o.codigo_pedido ?? ""} ${o.chopper_nombre ?? ""}`.toLowerCase().includes(texto),
      )
    : delChopper;
  const elegidos = delChopper.filter((o) => o.id && !quitados.has(o.id));
  const marcar = (ids: (string | null)[], incluir: boolean) =>
    setQuitados((prev) => {
      const s = new Set(prev);
      for (const id of ids) {
        if (!id) continue;
        if (incluir) s.delete(id);
        else s.add(id);
      }
      return s;
    });

  const enviarFn = useServerFn(enviarTiemposSlack);
  const enviar = useMutation({
    mutationFn: () =>
      enviarFn({
        data: {
          chopperId: chopperId ?? (chopper === TODOS ? undefined : chopper),
          desde,
          hasta,
          // Si van todos los del rango no hace falta mandar la lista.
          pedidoIds: elegidos.length === delChopper.length ? undefined : elegidos.map((o) => o.id!),
        },
      }),
    onSuccess: (r) => {
      toast.success(
        r.pedidos
          ? `Enviado a Slack: ${r.pedidos} pedidos`
          : "Enviado a Slack: no hay pedidos entregados en el período",
      );
      setAbierto(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cambiarRango = (d: string, h: string) => {
    setDesde(d);
    setHasta(h);
    setQuitados(new Set());
    setChopper(TODOS);
  };

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      {!controlado && <DialogTrigger asChild>
        <Button
          variant="outline"
          className={className}
          title={
            chopperId
              ? "Publica en Slack los tiempos de este chopper, pedido por pedido"
              : "Publica en Slack los tiempos por etapa de los entregados, con el detalle por chopper"
          }
        >
          <Slack className="mr-1 h-4 w-4" />
          Enviar a Slack
        </Button>
      </DialogTrigger>}
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar tiempos a Slack</DialogTitle>
          <DialogDescription>
            Elige el período y los pedidos entregados que quieres publicar.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="slack-desde">Desde</Label>
            <Input
              id="slack-desde"
              type="date"
              value={desde}
              max={hasta || hoy}
              onChange={(e) => cambiarRango(e.target.value, hasta)}
            />
          </div>
          <div>
            <Label htmlFor="slack-hasta">Hasta</Label>
            <Input
              id="slack-hasta"
              type="date"
              value={hasta}
              min={desde || undefined}
              max={hoy}
              onChange={(e) => cambiarRango(desde, e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => cambiarRango(hoy, hoy)}>
            Hoy
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              const ayer = diaCaracas(
                new Date(Date.parse(`${hoy}T12:00:00-04:00`) - 86_400_000).toISOString(),
              );
              cambiarRango(ayer, ayer);
            }}
          >
            Ayer
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              cambiarRango(
                diaCaracas(
                  new Date(Date.parse(`${hoy}T12:00:00-04:00`) - 6 * 86_400_000).toISOString(),
                ),
                hoy,
              )
            }
          >
            Últimos 7 días
          </Button>
        </div>
        {!chopperId && (
          <div>
            <Label>Chopper</Label>
            <Select value={chopper} onValueChange={setChopper}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos los choppers</SelectItem>
                {choppers.map(([id, nombre]) => (
                  <SelectItem key={id} value={id}>
                    {nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label>
              Pedidos · {elegidos.length} de {delChopper.length}
            </Label>
            <div className="flex gap-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!visibles.length}
                onClick={() =>
                  marcar(
                    visibles.map((o) => o.id),
                    true,
                  )
                }
              >
                Todos
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!visibles.length}
                onClick={() =>
                  marcar(
                    visibles.map((o) => o.id),
                    false,
                  )
                }
              >
                Ninguno
              </Button>
            </div>
          </div>
          <Input
            placeholder="Buscar por ID o chopper"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
          />
          <div className="min-h-24 flex-1 overflow-y-auto rounded-md border">
            {!rangoValido ? (
              <p className="p-3 text-sm text-muted-foreground">
                Revisa las fechas: «desde» no puede ser posterior a «hasta».
              </p>
            ) : isLoading ? (
              <p className="p-3 text-sm text-muted-foreground">Cargando pedidos…</p>
            ) : !visibles.length ? (
              <p className="p-3 text-sm text-muted-foreground">
                No hay pedidos entregados en el período.
              </p>
            ) : (
              visibles.map((o) => (
                <label
                  key={o.id}
                  className="flex cursor-pointer items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0 hover:bg-muted"
                >
                  <Checkbox
                    checked={!!o.id && !quitados.has(o.id)}
                    onCheckedChange={(v) => marcar([o.id], v === true)}
                  />
                  <span className="font-medium">{o.codigo_pedido ?? "—"}</span>
                  {!chopperId && (
                    <span className="truncate text-muted-foreground">
                      {o.chopper_nombre ?? "Sin chopper"}
                    </span>
                  )}
                  <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
                    {formatFechaHora(o.entregado_at)}
                  </span>
                </label>
              ))
            )}
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={enviar.isPending || !rangoValido || isLoading || !elegidos.length}
            onClick={() => enviar.mutate()}
          >
            <Slack className="mr-1 h-4 w-4" />
            {enviar.isPending
              ? "Enviando…"
              : `Enviar ${elegidos.length} ${elegidos.length === 1 ? "pedido" : "pedidos"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
