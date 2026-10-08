import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { LifeBuoy, Pencil, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFechaHora } from "@/lib/format";
import {
  HORAS_ARQUEO,
  traducirErrorStock,
  useBuffers,
  useConteos,
  useUbicaciones,
  type TipoMovimiento,
} from "@/lib/stock";
import {
  MovimientoStockDialog,
  type MovimientoInicial,
} from "@/components/stock/MovimientoStockDialog";
import { ConteoStockDialog } from "@/components/stock/ConteoStockDialog";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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

const TIPOS_BUFFER: TipoMovimiento[] = [
  "Salida de buffer",
  "Entrega desde buffer",
  "Retorno de buffer",
  "Merma",
];

type FormBuffer = { id?: string; nombre: string; responsable_id: string; activo: boolean };

// Buffers de Soporte: la reserva que cada persona de Soporte saca de la sede para repartir en la calle.
export function SoporteStock() {
  const { esAdmin } = useAuth();
  const { data: buffers } = useBuffers();
  const { data: ubicaciones } = useUbicaciones();
  const { data: revision } = useConteos({ enRevision: true });
  const { data: personal } = useQuery({
    queryKey: ["profiles", "activos"],
    enabled: esAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, nombre, email")
        .eq("activo", true)
        .order("nombre");
      if (error) throw error;
      return data;
    },
  });
  const [mov, setMov] = useState<MovimientoInicial | null>(null);
  const [arqueo, setArqueo] = useState<{ id: string; nombre: string; producto: string } | null>(
    null,
  );
  const [form, setForm] = useState<FormBuffer | null>(null);
  const [revisar, setRevisar] = useState<{ id: string; nota: string } | null>(null);
  const idSede = ubicaciones?.find((u) => u.tipo === "Sede")?.id;

  const guardarBuffer = useMutation({
    mutationFn: async (f: FormBuffer) => {
      if (!f.responsable_id) throw new Error("Elige el responsable.");
      const fila = { nombre: f.nombre.trim(), responsable_id: f.responsable_id, activo: f.activo };
      const { error } = f.id
        ? await supabase.from("stock_ubicaciones").update(fila).eq("id", f.id)
        : await supabase.from("stock_ubicaciones").insert({ ...fila, tipo: "Buffer" });
      if (error) throw new Error(traducirErrorStock(error.message));
    },
    onSuccess: () => {
      toast.success("Buffer guardado");
      setForm(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const revision_ = useMutation({
    mutationFn: async (r: { id: string; nota: string }) => {
      const { error } = await supabase.rpc("revisar_conteo_stock", {
        _conteo_id: r.id,
        _nota: r.nota,
      });
      if (error) throw new Error(traducirErrorStock(error.message));
    },
    onSuccess: () => {
      toast.success("Diferencia revisada");
      setRevisar(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Una tarjeta por buffer (la vista trae una fila por buffer y producto).
  const grupos = Object.values(
    (buffers ?? []).reduce<Record<string, NonNullable<typeof buffers>>>((acc, b) => {
      (acc[b.ubicacion_id!] ??= []).push(b);
      return acc;
    }, {}),
  );
  const todosBuffers = (ubicaciones ?? []).filter((u) => u.tipo === "Buffer");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Cada persona de Soporte sale de la sede con una reserva (buffer) para entregar en la
          calle. Al volver se hace el <b>arqueo</b>: se cuenta lo que le queda. Si no cuadra, la
          diferencia queda a su nombre para que administración la revise; no se convierte en deuda.
        </p>
        {esAdmin && (
          <Button onClick={() => setForm({ nombre: "", responsable_id: "", activo: true })}>
            <Plus className="mr-1 h-4 w-4" />
            Nuevo buffer
          </Button>
        )}
      </div>

      {!!revision?.length && (
        <Card className="border-state-error/40">
          <p className="border-b p-4 font-semibold text-state-error">
            Diferencias de arqueo en revisión ({revision.length})
          </p>
          <div className="divide-y">
            {revision.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
              >
                <p>
                  <b>{r.stock_ubicaciones?.nombre}</b> · {r.productos?.nombre}: el sistema tenía{" "}
                  {r.saldo_sistema}, se contaron {r.contado} (
                  <span className="text-state-error">{r.diferencia}</span>) ·{" "}
                  {formatFechaHora(r.fecha)}
                  {r.nota && ` · ${r.nota}`}
                </p>
                {esAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setRevisar({ id: r.id, nota: "" })}
                  >
                    Revisar
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {!todosBuffers.length ? (
        <EstadoVacio
          icono={LifeBuoy}
          titulo="Sin buffers de Soporte"
          descripcion={
            esAdmin
              ? "Crea un buffer por cada persona de Soporte que reparte en la calle."
              : "Administración crea los buffers de Soporte."
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {todosBuffers.map((u) => {
            const filas = grupos.find((g) => g[0]?.ubicacion_id === u.id) ?? [];
            const primera = filas[0];
            return (
              <Card key={u.id} className={`space-y-3 p-5 ${u.activo ? "" : "opacity-60"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {u.nombre}
                      {!u.activo && " · Desactivado"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Responsable:{" "}
                      {primera?.responsable_nombre || primera?.responsable_email || "—"}
                    </p>
                  </div>
                  {esAdmin && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Editar buffer"
                      onClick={() =>
                        setForm({
                          id: u.id,
                          nombre: u.nombre,
                          responsable_id: u.responsable_id ?? "",
                          activo: u.activo,
                        })
                      }
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                {filas.map((b) => {
                  const tarde = Number(b.saldo) > 0 && Number(b.horas_sin_arqueo) > HORAS_ARQUEO;
                  return (
                    <div key={b.producto_id} className="space-y-2 rounded-lg border p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-medium">{b.producto_nombre}</p>
                        <p className="metric-value text-2xl">
                          {b.saldo}{" "}
                          <span className="text-sm font-normal text-muted-foreground">
                            {b.unidad}
                          </span>
                        </p>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {b.ultima_salida
                          ? `Salió con ${b.cantidad_salida} el ${formatFechaHora(b.ultima_salida)} · entregó ${b.entregado_desde_salida} desde entonces`
                          : "Sin salidas todavía"}
                      </p>
                      <p
                        className={`text-xs ${tarde ? "font-medium text-state-error" : "text-muted-foreground"}`}
                      >
                        {b.ultimo_arqueo
                          ? `Último arqueo ${formatFechaHora(b.ultimo_arqueo)}`
                          : "Sin arqueos"}
                        {b.horas_sin_arqueo != null && ` · ${b.horas_sin_arqueo} h sin arqueo`}
                        {!!b.en_revision && ` · ${b.en_revision} diferencia(s) en revisión`}
                      </p>
                      {u.activo && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setMov({
                                tipo: "Salida de buffer",
                                producto_id: b.producto_id!,
                                cantidad:
                                  Math.max(Number(b.buffer_soporte) - Number(b.saldo), 0) ||
                                  Number(b.buffer_soporte),
                                destino_id: u.id,
                                ...(idSede ? { origen_id: idSede } : {}),
                              })
                            }
                          >
                            Salida
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={Number(b.saldo) <= 0}
                            onClick={() =>
                              setMov({
                                tipo: "Entrega desde buffer",
                                producto_id: b.producto_id!,
                                origen_id: u.id,
                              })
                            }
                          >
                            Entregar a chopper
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={Number(b.saldo) <= 0}
                            onClick={() =>
                              setMov({
                                tipo: "Retorno de buffer",
                                producto_id: b.producto_id!,
                                cantidad: Number(b.saldo),
                                origen_id: u.id,
                                ...(idSede ? { destino_id: idSede } : {}),
                              })
                            }
                          >
                            Retorno
                          </Button>
                          <Button
                            size="sm"
                            onClick={() =>
                              setArqueo({ id: u.id, nombre: u.nombre, producto: b.producto_id! })
                            }
                          >
                            Arqueo
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </Card>
            );
          })}
        </div>
      )}

      <MovimientoStockDialog
        abierto={!!mov}
        onCerrar={() => setMov(null)}
        inicial={mov ?? undefined}
        tipos={TIPOS_BUFFER}
      />
      <ConteoStockDialog
        abierto={!!arqueo}
        onCerrar={() => setArqueo(null)}
        ubicacion={arqueo ? { id: arqueo.id, nombre: arqueo.nombre, tipo: "Buffer" } : null}
        productoId={arqueo?.producto}
      />

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar buffer" : "Nuevo buffer de Soporte"}</DialogTitle>
          </DialogHeader>
          {form && (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                guardarBuffer.mutate(form);
              }}
            >
              <div className="space-y-1">
                <Label>Nombre</Label>
                <Input
                  required
                  minLength={2}
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                  placeholder="Buffer Soporte Caracas"
                />
              </div>
              <div className="space-y-1">
                <Label>Responsable</Label>
                <Select
                  value={form.responsable_id}
                  onValueChange={(v) => setForm({ ...form, responsable_id: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar" />
                  </SelectTrigger>
                  <SelectContent>
                    {personal?.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nombre || p.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={form.activo}
                  onCheckedChange={(v) => setForm({ ...form, activo: v })}
                />
                <Label>Activo</Label>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForm(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={guardarBuffer.isPending}>
                  Guardar
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!revisar} onOpenChange={(o) => !o && setRevisar(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revisar diferencia de arqueo</DialogTitle>
            <DialogDescription>
              El saldo ya se ajustó al arqueo. Escribe qué se concluyó para cerrar la alerta.
            </DialogDescription>
          </DialogHeader>
          {revisar && (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                revision_.mutate(revisar);
              }}
            >
              <Textarea
                required
                minLength={3}
                value={revisar.nota}
                onChange={(e) => setRevisar({ ...revisar, nota: e.target.value })}
                placeholder="Ej.: se entregaron sin registrar a MC-004"
              />
              <DialogFooter>
                <Button type="submit" disabled={revision_.isPending}>
                  Marcar revisada
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
