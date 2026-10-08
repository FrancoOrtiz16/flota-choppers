import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useChoppers } from "@/lib/operaciones";
import { formatUSD } from "@/lib/format";
import {
  MOTIVOS_MERMA,
  TIPOS_MOVIMIENTO,
  traducirErrorStock,
  useProductos,
  useUbicaciones,
  type TipoMovimiento,
} from "@/lib/stock";
import { Button } from "@/components/ui/button";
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

export type MovimientoInicial = {
  tipo?: TipoMovimiento;
  producto_id?: string;
  cantidad?: number;
  origen_id?: string;
  destino_id?: string;
};
type Form = {
  tipo: TipoMovimiento;
  producto_id: string;
  cantidad: string;
  origen_id: string;
  destino_id: string;
  ajuste: "sumar" | "restar";
  motivo_merma: string;
  nota: string;
  cobrar: boolean;
  cuotas: string;
};

const nuevo = (i: MovimientoInicial = {}, tipos: readonly TipoMovimiento[]): Form => ({
  tipo: i.tipo ?? tipos[0] ?? "Entrega a chopper",
  producto_id: i.producto_id ?? "",
  cantidad: i.cantidad ? String(i.cantidad) : "",
  origen_id: i.origen_id ?? "",
  destino_id: i.destino_id ?? "",
  ajuste: "sumar",
  motivo_merma: "",
  nota: "",
  cobrar: false,
  cuotas: "",
});

// Registra un movimiento del libro de inventario con registrar_movimiento_stock.
// Con «chopper» (ficha del chopper) ese lado queda fijo y solo se eligen la sede, el punto o el buffer.
export function MovimientoStockDialog({
  abierto,
  onCerrar,
  inicial,
  tipos,
  chopper,
}: {
  abierto: boolean;
  onCerrar: () => void;
  inicial?: MovimientoInicial | undefined;
  tipos?: readonly TipoMovimiento[] | undefined;
  chopper?: { ubicacionId: string; nombre: string } | undefined;
}) {
  const { esAdmin } = useAuth();
  const { data: productos } = useProductos();
  const { data: ubicaciones } = useUbicaciones();
  const { data: choppers } = useChoppers();
  const { data: ubicChoppers } = useQuery({
    queryKey: ["stock", "ubicaciones-choppers"],
    enabled: abierto && !chopper,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_ubicaciones")
        .select("id, chopper_id")
        .eq("tipo", "Chopper");
      if (error) throw error;
      return data;
    },
  });
  const permitidos = useMemo(
    () => TIPOS_MOVIMIENTO.filter((t) => !tipos || tipos.includes(t.valor)),
    [tipos],
  );
  const [f, setF] = useState<Form>(() =>
    nuevo(
      inicial,
      permitidos.map((t) => t.valor),
    ),
  );

  // Opciones de ubicación según los lados que admite el tipo. Los choppers se eligen por nombre.
  const opciones = (lados: readonly string[]) => [
    ...(ubicaciones ?? [])
      .filter((u) => u.activo && lados.includes(u.tipo))
      .map((u) => ({ id: u.id, nombre: u.nombre })),
    ...(lados.includes("Chopper")
      ? chopper
        ? [{ id: chopper.ubicacionId, nombre: chopper.nombre }]
        : (choppers ?? [])
            .filter((c) => c.estado !== "Retirado")
            .flatMap((c) => {
              const u = ubicChoppers?.find((x) => x.chopper_id === c.id);
              return u ? [{ id: u.id, nombre: `${c.nombre} · ${c.codigo}` }] : [];
            })
      : []),
  ];
  const todos = ["Sede", "Punto", "Buffer", "Chopper"];
  // Rellena el lado del chopper fijo y cualquier lado con una sola opción; no pisa lo ya elegido.
  const conDefaults = (base: Form): Form => {
    const r = TIPOS_MOVIMIENTO.find((t) => t.valor === base.tipo)!;
    const lados = (l: readonly string[]) =>
      chopper && l.includes("Chopper")
        ? chopper.ubicacionId
        : (() => {
            const o = opciones(l);
            return o.length === 1 ? o[0]!.id : "";
          })();
    return {
      ...base,
      origen_id:
        base.origen_id || lados(base.tipo === "Ajuste" ? (chopper ? ["Chopper"] : []) : r.origen),
      destino_id: base.destino_id || lados(r.destino),
    };
  };
  useEffect(() => {
    if (abierto)
      setF(
        conDefaults(
          nuevo(
            inicial,
            permitidos.map((t) => t.valor),
          ),
        ),
      );
  }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (abierto) setF((prev) => conDefaults(prev));
  }, [ubicaciones, ubicChoppers, choppers]); // eslint-disable-line react-hooks/exhaustive-deps

  const regla = TIPOS_MOVIMIENTO.find((t) => t.valor === f.tipo)!;
  const esAjuste = f.tipo === "Ajuste";
  const origenes = opciones(esAjuste ? todos : regla.origen);
  const destinos = opciones(regla.destino);
  const cambiarTipo = (tipo: TipoMovimiento) =>
    setF(
      conDefaults({ ...f, tipo, origen_id: "", destino_id: "", motivo_merma: "", cobrar: false }),
    );

  // En un ajuste se elige una ubicación (origen_id) y si suma o resta.
  const origen = esAjuste ? (f.ajuste === "restar" ? f.origen_id : "") : f.origen_id;
  const destino = esAjuste ? (f.ajuste === "sumar" ? f.origen_id : "") : f.destino_id;
  const { data: saldoOrigen } = useQuery({
    queryKey: ["stock", "saldo", origen, f.producto_id],
    enabled: abierto && !!origen && !!f.producto_id,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("saldo_stock", {
        _ubicacion: origen,
        _producto: f.producto_id,
      });
      if (error) throw error;
      return data;
    },
  });

  const producto = productos?.find((p) => p.id === f.producto_id);
  const cantidad = Math.trunc(Number(f.cantidad) || 0);
  const mermaDeChopper =
    f.tipo === "Merma" &&
    !!origen &&
    (chopper ? origen === chopper.ubicacionId : !!ubicChoppers?.some((u) => u.id === origen));

  const guardar = useMutation({
    mutationFn: async () => {
      if (!f.producto_id) throw new Error("Elige un producto.");
      if (cantidad <= 0) throw new Error("La cantidad debe ser mayor que cero.");
      if (regla.origen.length && !origen && !esAjuste) throw new Error("Elige de dónde sale.");
      if (regla.destino.length && !destino) throw new Error("Elige a dónde llega.");
      if (esAjuste && !f.origen_id) throw new Error("Elige la ubicación a corregir.");
      const { data: id, error } = await supabase.rpc("registrar_movimiento_stock", {
        _tipo: f.tipo,
        _producto_id: f.producto_id,
        _cantidad: cantidad,
        ...(origen ? { _origen_id: origen } : {}),
        ...(destino ? { _destino_id: destino } : {}),
        _nota: f.nota.trim(),
        ...(f.tipo === "Merma" && f.motivo_merma ? { _motivo_merma: f.motivo_merma } : {}),
      });
      if (error) throw new Error(traducirErrorStock(error.message));
      if (f.cobrar && mermaDeChopper) {
        const { error: e2 } = await supabase.rpc("confirmar_deuda_merma", {
          _movimiento_id: id,
          ...(f.cuotas ? { _numero_cuotas: Number(f.cuotas) } : {}),
        });
        if (e2)
          throw new Error(
            `La merma quedó registrada, pero no se creó la deuda: ${traducirErrorStock(e2.message)} Puedes cobrarla desde el historial.`,
          );
        return "Merma registrada y cobrada en Bolsos y Deudas";
      }
      return "Movimiento registrado";
    },
    onSuccess: (msg) => {
      toast.success(msg);
      onCerrar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const selUbicacion = (
    valor: string,
    onChange: (v: string) => void,
    lista: { id: string; nombre: string }[],
    placeholder: string,
  ) => (
    <Select
      value={valor}
      onValueChange={onChange}
      disabled={!!chopper && lista.length === 1 && lista[0]!.id === chopper.ubicacionId}
    >
      <SelectTrigger>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {lista.map((u) => (
          <SelectItem key={u.id} value={u.id}>
            {u.nombre}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Movimiento de stock</DialogTitle>
          <DialogDescription>{regla.ayuda}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar.mutate();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            {permitidos.length > 1 && (
              <div className="col-span-2 space-y-1">
                <Label>Tipo</Label>
                <Select value={f.tipo} onValueChange={(v) => cambiarTipo(v as TipoMovimiento)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {permitidos.map((t) => (
                      <SelectItem key={t.valor} value={t.valor}>
                        {t.valor}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="col-span-2 space-y-1">
              <Label>Producto</Label>
              <Select value={f.producto_id} onValueChange={(v) => setF({ ...f, producto_id: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar" />
                </SelectTrigger>
                <SelectContent>
                  {productos
                    ?.filter((p) => p.activo)
                    .map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nombre} · {p.codigo}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              {!productos?.some((p) => p.activo) && (
                <p className="text-xs text-muted-foreground">
                  No hay productos activos. Administración los crea en Stock → Productos.
                </p>
              )}
            </div>
            {esAjuste ? (
              <>
                <div className="space-y-1">
                  <Label>Ubicación</Label>
                  {selUbicacion(
                    f.origen_id,
                    (v) => setF({ ...f, origen_id: v }),
                    origenes,
                    "Seleccionar",
                  )}
                </div>
                <div className="space-y-1">
                  <Label>Corrección</Label>
                  <Select
                    value={f.ajuste}
                    onValueChange={(v) => setF({ ...f, ajuste: v as Form["ajuste"] })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sumar">Sumar unidades</SelectItem>
                      <SelectItem value="restar">Restar unidades</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </>
            ) : (
              <>
                {regla.origen.length > 0 && (
                  <div className={`space-y-1 ${regla.destino.length ? "" : "col-span-2"}`}>
                    <Label>Sale de</Label>
                    {selUbicacion(
                      f.origen_id,
                      (v) => setF({ ...f, origen_id: v }),
                      origenes,
                      "Seleccionar",
                    )}
                  </div>
                )}
                {regla.destino.length > 0 && (
                  <div className={`space-y-1 ${regla.origen.length ? "" : "col-span-2"}`}>
                    <Label>Llega a</Label>
                    {selUbicacion(
                      f.destino_id,
                      (v) => setF({ ...f, destino_id: v }),
                      destinos,
                      "Seleccionar",
                    )}
                  </div>
                )}
              </>
            )}
            <div className="space-y-1">
              <Label>Cantidad</Label>
              <Input
                type="number"
                min="1"
                step="1"
                required
                value={f.cantidad}
                onChange={(e) => setF({ ...f, cantidad: e.target.value })}
              />
            </div>
            {origen && f.producto_id && saldoOrigen != null && (
              <p
                className={`self-end pb-2 text-sm ${cantidad > saldoOrigen ? "text-state-error" : "text-muted-foreground"}`}
              >
                Hay {saldoOrigen} {producto?.unidad ?? ""} disponibles
              </p>
            )}
            {f.tipo === "Merma" && (
              <div className="col-span-2 space-y-1">
                <Label>Motivo de la merma</Label>
                <Select
                  value={f.motivo_merma}
                  onValueChange={(v) => setF({ ...f, motivo_merma: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar" />
                  </SelectTrigger>
                  <SelectContent>
                    {MOTIVOS_MERMA.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="space-y-1">
            <Label>Nota{esAjuste && " (obligatoria: explica el error que corriges)"}</Label>
            <Textarea
              rows={2}
              required={esAjuste}
              minLength={esAjuste ? 5 : undefined}
              value={f.nota}
              onChange={(e) => setF({ ...f, nota: e.target.value })}
            />
          </div>
          {mermaDeChopper && esAdmin && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <Switch checked={f.cobrar} onCheckedChange={(v) => setF({ ...f, cobrar: v })} />
                <Label>Cobrar al chopper (crea la deuda «Merma de stock»)</Label>
              </div>
              {f.cobrar && (
                <div className="grid grid-cols-2 items-end gap-3">
                  <div className="space-y-1">
                    <Label>Número de cuotas</Label>
                    <Input
                      type="number"
                      min="1"
                      placeholder="Sin plan"
                      value={f.cuotas}
                      onChange={(e) => setF({ ...f, cuotas: e.target.value })}
                    />
                  </div>
                  <p className="pb-2 text-sm">
                    {producto && Number(producto.precio_venta) > 0 ? (
                      <>
                        Monto: <b>{formatUSD(cantidad * Number(producto.precio_venta))}</b> (
                        {formatUSD(Number(producto.precio_venta))} c/u)
                      </>
                    ) : (
                      <span className="text-state-error">
                        Falta el precio de venta del producto.
                      </span>
                    )}
                  </p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardar.isPending}>
              {guardar.isPending ? "Guardando…" : "Registrar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
