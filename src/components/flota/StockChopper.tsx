import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Package, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFechaHora } from "@/lib/format";
import { TIPOS_MOVIMIENTO, estadoStockClase, traducirErrorStock, useProductos, useStock, useStockHistorial, type StockHistorial, type TipoMovimiento } from "@/lib/stock";
import { EstadoVacio } from "@/components/EstadoVacio";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const vacio = () => ({ producto_id: "", tipo: "Carga" as TipoMovimiento, cantidad: "", nota: "" });

export function StockChopper({ chopperId }: { chopperId: string }) {
  const qc = useQueryClient();
  const { esAdmin } = useAuth();
  const { data: stock } = useStock(chopperId);
  const { data: historial } = useStockHistorial(chopperId);
  const { data: productos } = useProductos();
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState(vacio);
  const [anular, setAnular] = useState<{ mov: StockHistorial; motivo: string } | null>(null);

  const refrescar = () => qc.invalidateQueries({ queryKey: ["stock"] });
  const registrar = useMutation({
    mutationFn: async () => {
      const cantidad = Math.trunc(Number(form.cantidad));
      if (!form.producto_id) throw new Error("Elige un producto.");
      if (!cantidad) throw new Error("La cantidad no puede ser cero.");
      const { error } = await supabase.from("stock_movimientos").insert({ chopper_id: chopperId, producto_id: form.producto_id, tipo: form.tipo, cantidad, nota: form.nota.trim() });
      if (error) throw new Error(traducirErrorStock(error.message));
    },
    onSuccess: () => { toast.success("Movimiento registrado"); setAbierto(false); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const anulacion = useMutation({
    mutationFn: async (a: { id: string; motivo: string }) => {
      const { error } = await supabase.from("stock_movimientos").update({ anulado: true, motivo_anulacion: a.motivo.trim() }).eq("id", a.id);
      if (error) throw new Error(traducirErrorStock(error.message));
    },
    onSuccess: () => { toast.success("Movimiento anulado"); setAnular(null); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const abrir = (tipo: TipoMovimiento = "Carga", producto_id = "", cantidad = "") => { setForm({ ...vacio(), tipo, producto_id, cantidad }); setAbierto(true); };
  const ayuda = TIPOS_MOVIMIENTO.find((t) => t.valor === form.tipo)?.ayuda;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">El disponible baja solo con cada pedido no cancelado asignado a este chopper.</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => abrir("Devolución")}>Devolución</Button>
          <Button onClick={() => abrir("Carga")}><Plus className="mr-1 h-4 w-4" />Cargar stock</Button>
        </div>
      </div>

      {!stock?.length ? (
        <EstadoVacio icono={Package} titulo="Sin stock cargado" descripcion="Registra los productos que el chopper lleva encima." accion="Cargar stock" onAccion={() => abrir()} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stock.map((s) => (
            <Card key={s.producto_id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-semibold">{s.producto_nombre}</p><p className="font-mono text-xs text-muted-foreground">{s.producto_codigo}</p></div>
                <EtiquetaBadge valor={s.estado_stock} clases={estadoStockClase} />
              </div>
              <p className={`metric-value text-3xl ${s.estado_stock === "Negativo" ? "text-state-error" : ""}`}>{s.disponible} <span className="text-sm font-normal text-muted-foreground">{s.unidad}</span></p>
              <p className="text-sm text-muted-foreground">Tope {s.tope} ({s.chopper_tipo}){s.porcentaje != null && ` · ${s.porcentaje}% del tope`} · alerta en {s.minimo} ({s.minimo_pct}%)</p>
              <p className="text-xs text-muted-foreground">Cargado {s.cargado} · Devuelto {s.devuelto} · Ajustes {s.ajustes} · Usado en pedidos {s.consumido}</p>
              <Button size="sm" variant="outline" onClick={() => abrir("Carga", s.producto_id ?? "", s.para_tope ? String(s.para_tope) : "")}>{s.para_tope ? `Reponer ${s.para_tope} hasta el tope` : "Reponer"}</Button>
            </Card>
          ))}
        </div>
      )}

      <Card className="overflow-x-auto">
        <div className="border-b p-4"><h3 className="font-semibold">Movimientos</h3></div>
        {!historial?.length ? <p className="p-6 text-center text-sm text-muted-foreground">Sin movimientos.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Producto</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Cantidad</TableHead><TableHead>Detalle</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {historial.map((h) => (
                <TableRow key={h.id} className={h.anulado ? "opacity-50" : ""}>
                  <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(h.fecha)}</TableCell>
                  <TableCell>{h.producto_nombre}</TableCell>
                  <TableCell>{h.tipo}{h.anulado && <span className="block text-xs text-destructive">{h.motivo_anulacion ?? "Anulado"}</span>}</TableCell>
                  <TableCell className={`text-right font-semibold tabular-nums ${Number(h.cantidad) < 0 ? "text-state-error" : "text-state-activo"} ${h.anulado ? "line-through" : ""}`}>{Number(h.cantidad) > 0 ? `+${h.cantidad}` : h.cantidad}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{h.codigo_pedido ? <><span className="font-mono">{h.codigo_pedido}</span> · {h.nota}</> : h.nota}</TableCell>
                  <TableCell>{esAdmin && h.movimiento_id && !h.anulado && <Button size="icon" variant="ghost" aria-label="Anular" title="Anular" onClick={() => setAnular({ mov: h, motivo: "" })}><Ban className="h-4 w-4 text-destructive" /></Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogHeader><DialogTitle>Movimiento de stock</DialogTitle></DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); registrar.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1"><Label>Producto</Label>
                <Select value={form.producto_id} onValueChange={(v) => setForm({ ...form, producto_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                  <SelectContent>{productos?.filter((p) => p.activo).map((p) => <SelectItem key={p.id} value={p.id}>{p.nombre} · {p.codigo}</SelectItem>)}</SelectContent>
                </Select>
                {!productos?.some((p) => p.activo) && <p className="text-xs text-muted-foreground">No hay productos activos. Administración los crea en Stock → Productos.</p>}
              </div>
              <div className="space-y-1"><Label>Tipo</Label>
                <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v as TipoMovimiento })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{TIPOS_MOVIMIENTO.map((t) => <SelectItem key={t.valor} value={t.valor}>{t.valor}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Cantidad</Label><Input type="number" step="1" min={form.tipo === "Ajuste" ? undefined : 1} required value={form.cantidad} onChange={(e) => setForm({ ...form, cantidad: e.target.value })} /></div>
              {ayuda && <p className="col-span-2 text-xs text-muted-foreground">{ayuda}</p>}
            </div>
            <div className="space-y-1"><Label>Nota{form.tipo === "Ajuste" && " (obligatoria)"}</Label><Textarea rows={2} required={form.tipo === "Ajuste"} value={form.nota} onChange={(e) => setForm({ ...form, nota: e.target.value })} /></div>
            <DialogFooter><Button type="submit" disabled={registrar.isPending}>{registrar.isPending ? "Guardando…" : "Registrar"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!anular} onOpenChange={(o) => !o && setAnular(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Anular movimiento</DialogTitle></DialogHeader>
          {anular && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); anulacion.mutate({ id: anular.mov.movimiento_id!, motivo: anular.motivo }); }}>
              <p className="text-sm text-muted-foreground">{anular.mov.tipo} de {Math.abs(Number(anular.mov.cantidad))} · {anular.mov.producto_nombre}. La anulación no se puede deshacer.</p>
              <div className="space-y-1"><Label>Motivo</Label><Input required value={anular.motivo} onChange={(e) => setAnular({ ...anular, motivo: e.target.value })} /></div>
              <DialogFooter><Button type="submit" variant="destructive" disabled={anulacion.isPending}>Anular</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
