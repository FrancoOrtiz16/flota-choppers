import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatUSD } from "@/lib/format";
import { MOTIVOS_MERMA, MOTIVO_MERMA_TEXTO, traducirErrorStock, useProductos } from "@/lib/stock";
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

// Conteo (o arqueo, en un buffer de Soporte): se escribe lo que hay en la mano y el sistema queda igual a eso.
// Si faltan, se registra una merma con el motivo (perdió, regaló…) y administración puede cobrarla como deuda.
export function ConteoStockDialog({
  abierto,
  onCerrar,
  ubicacion,
  productoId,
}: {
  abierto: boolean;
  onCerrar: () => void;
  ubicacion: { id: string; nombre: string; tipo: "Chopper" | "Sede" | "Punto" | "Buffer" } | null;
  productoId?: string | null | undefined;
}) {
  const { esAdmin } = useAuth();
  const { data: productos } = useProductos();
  const [producto, setProducto] = useState("");
  const [contado, setContado] = useState("");
  const [motivo, setMotivo] = useState("");
  const [nota, setNota] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [cobrar, setCobrar] = useState(false);
  const [cuotas, setCuotas] = useState("");
  useEffect(() => {
    if (!abierto) return;
    setProducto(productoId ?? productos?.filter((p) => p.activo).at(0)?.id ?? "");
    setContado("");
    setMotivo("");
    setNota("");
    setFoto(null);
    setCobrar(false);
    setCuotas("");
  }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: sistema } = useQuery({
    queryKey: ["stock", "saldo", ubicacion?.id, producto],
    enabled: abierto && !!ubicacion && !!producto,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("saldo_stock", {
        _ubicacion: ubicacion!.id,
        _producto: producto,
      });
      if (error) throw error;
      return data;
    },
  });

  const esBuffer = ubicacion?.tipo === "Buffer";
  const esChopper = ubicacion?.tipo === "Chopper";
  const p = productos?.find((x) => x.id === producto);
  const n = contado === "" ? null : Math.trunc(Number(contado));
  const dif = n == null || sistema == null ? null : n - sistema;
  const faltan = dif != null && dif < 0;

  const guardar = useMutation({
    mutationFn: async () => {
      if (!ubicacion || !producto) throw new Error("Elige un producto.");
      if (n == null || n < 0) throw new Error("Escribe cuántas hay (0 o más).");
      if (faltan && !motivo && !esBuffer) throw new Error("Indica por qué faltan.");
      let foto_path: string | undefined;
      if (foto) {
        const ext = foto.name.split(".").pop()?.toLowerCase() || "jpg";
        foto_path = `${ubicacion.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage
          .from("conteos-stock")
          .upload(foto_path, foto, { contentType: foto.type || "image/jpeg" });
        if (error) throw new Error("No se pudo subir la foto.");
      }
      const { data: conteoId, error } = await supabase.rpc("registrar_conteo_stock", {
        _ubicacion_id: ubicacion.id,
        _producto_id: producto,
        _contado: n,
        ...(faltan && motivo ? { _motivo: motivo } : {}),
        _nota: nota.trim(),
        ...(foto_path ? { _foto_path: foto_path } : {}),
      });
      if (error) throw new Error(traducirErrorStock(error.message));
      if (cobrar && faltan && esChopper) {
        const { data: c } = await supabase
          .from("stock_conteos")
          .select("movimiento_id")
          .eq("id", conteoId)
          .single();
        const { error: e2 } = await supabase.rpc("confirmar_deuda_merma", {
          _movimiento_id: c?.movimiento_id ?? "",
          ...(cuotas ? { _numero_cuotas: Number(cuotas) } : {}),
        });
        if (e2)
          throw new Error(
            `El conteo quedó guardado, pero no se creó la deuda: ${traducirErrorStock(e2.message)} Puedes cobrarla desde el historial.`,
          );
        return "Conteo guardado y merma cobrada en Bolsos y Deudas";
      }
      return dif === 0
        ? "Conteo guardado: cuadra"
        : esBuffer
          ? "Arqueo guardado: la diferencia queda en revisión"
          : "Conteo guardado y saldo ajustado";
    },
    onSuccess: (msg) => {
      toast.success(msg);
      onCerrar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {esBuffer ? "Arqueo" : "Conteo"} · {ubicacion?.nombre}
          </DialogTitle>
          <DialogDescription>
            Escribe cuántas hay de verdad en la mano. El sistema se ajusta a esa cantidad
            {esBuffer
              ? "; si no cuadra, la diferencia queda a nombre del responsable para que administración la revise."
              : "."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar.mutate();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1">
              <Label>Producto</Label>
              <Select value={producto} onValueChange={setProducto}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar" />
                </SelectTrigger>
                <SelectContent>
                  {productos
                    ?.filter((x) => x.activo)
                    .map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.nombre} · {x.codigo}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Según el sistema</Label>
              <p className="metric-value text-2xl">{sistema ?? "—"}</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="contado">Contadas</Label>
              <Input
                id="contado"
                type="number"
                min="0"
                step="1"
                required
                autoFocus
                value={contado}
                onChange={(e) => setContado(e.target.value)}
              />
            </div>
          </div>

          {dif != null && (
            <p
              className={`rounded-lg px-3 py-2 text-sm font-medium ${dif === 0 ? "bg-state-activo/10 text-state-activo" : dif < 0 ? "bg-state-error/10 text-state-error" : "bg-state-inactivo/10 text-state-inactivo"}`}
            >
              {dif === 0
                ? "Cuadra con el sistema."
                : dif < 0
                  ? `Faltan ${-dif} ${p?.unidad ?? ""}.`
                  : `Sobran ${dif} ${p?.unidad ?? ""}: se suman al saldo.`}
            </p>
          )}

          {faltan && (
            <div className="space-y-1">
              <Label>¿Por qué faltan?{esBuffer && " (opcional)"}</Label>
              <Select value={motivo} onValueChange={setMotivo}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar" />
                </SelectTrigger>
                <SelectContent>
                  {MOTIVOS_MERMA.map((m) => (
                    <SelectItem key={m} value={m}>
                      {MOTIVO_MERMA_TEXTO[m] ?? m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1">
            <Label>Nota</Label>
            <Textarea
              rows={2}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Opcional: a quién se las regaló, cómo se perdieron…"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="foto">Foto (opcional)</Label>
            <Input
              id="foto"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
            />
          </div>

          {faltan && esChopper && esAdmin && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <Switch checked={cobrar} onCheckedChange={setCobrar} />
                <Label>Cobrar al chopper las que faltan</Label>
              </div>
              {cobrar && (
                <div className="grid grid-cols-2 items-end gap-3">
                  <div className="space-y-1">
                    <Label>Número de cuotas</Label>
                    <Input
                      type="number"
                      min="1"
                      placeholder="Sin plan"
                      value={cuotas}
                      onChange={(e) => setCuotas(e.target.value)}
                    />
                  </div>
                  <p className="pb-2 text-sm">
                    {p && Number(p.precio_venta) > 0 ? (
                      <>
                        Monto: <b>{formatUSD(-dif! * Number(p.precio_venta))}</b>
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
              {guardar.isPending ? "Guardando…" : "Guardar conteo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
