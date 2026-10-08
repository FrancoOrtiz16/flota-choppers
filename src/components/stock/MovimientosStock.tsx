import { useMemo, useState } from "react";
import { Download, History } from "lucide-react";
import { diaCaracas, formatFechaHora } from "@/lib/format";
import { downloadCsv } from "@/lib/operaciones";
import { TIPOS_MOVIMIENTO, useProductos, useStockHistorial } from "@/lib/stock";
import { DetalleMovimiento } from "@/components/stock/DetalleMovimiento";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const TIPOS_FILTRO = [
  ...TIPOS_MOVIMIENTO.map((t) => t.valor),
  "Saldo inicial",
  "Ajuste por conteo",
  "Consumo por pedido",
];

// Libro de inventario (últimos 2000 movimientos). El consumo por pedido se trae solo si se pide.
export function MovimientosStock() {
  const [tipo, setTipo] = useState("todos");
  const [consumo, setConsumo] = useState(false);
  const { data: historial, isLoading } = useStockHistorial({
    limite: 2000,
    sinConsumo: !consumo && tipo !== "Consumo por pedido",
  });
  const { data: productos } = useProductos();
  const [producto, setProducto] = useState("todos");
  const [busca, setBusca] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");

  const filas = useMemo(() => {
    const t = busca.toLowerCase().trim();
    return (historial ?? []).filter((h) => {
      if (tipo !== "todos" && h.tipo !== tipo) return false;
      if (producto !== "todos" && h.producto_id !== producto) return false;
      const dia = h.fecha ? diaCaracas(h.fecha) : "";
      if (desde && dia < desde) return false;
      if (hasta && dia > hasta) return false;
      return (
        !t ||
        [
          h.origen_nombre,
          h.destino_nombre,
          h.nota,
          h.codigo_pedido,
          h.registrado_por_email,
          h.deuda_codigo,
        ].some((x) => x?.toLowerCase().includes(t))
      );
    });
  }, [historial, tipo, producto, busca, desde, hasta]);

  const csv = () =>
    downloadCsv(
      "movimientos-stock.csv",
      filas.map((h) => ({
        fecha: formatFechaHora(h.fecha),
        tipo: h.tipo,
        producto: h.producto_nombre,
        cantidad: h.cantidad,
        sale_de: h.origen_nombre ?? "",
        llega_a: h.destino_nombre ?? "",
        saldo_origen: h.saldo_origen ?? "",
        saldo_destino: h.saldo_destino ?? "",
        motivo_merma: h.motivo_merma ?? "",
        pedido: h.codigo_pedido ?? "",
        nota: h.nota ?? "",
        deuda: h.deuda_codigo ?? "",
        registrado_por: h.registrado_por_email ?? "",
        pedido_cancelado: h.cancelado ? "Sí" : "",
      })),
    );

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Input
          placeholder="Buscar ubicación, chopper, nota o pedido…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="max-w-xs"
        />
        <Select value={tipo} onValueChange={setTipo}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los tipos</SelectItem>
            {TIPOS_FILTRO.map((x) => (
              <SelectItem key={x} value={x}>
                {x}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={producto} onValueChange={setProducto}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los productos</SelectItem>
            {productos?.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.nombre}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="space-y-1">
          <Label className="text-xs">Desde</Label>
          <Input
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className="w-40"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Hasta</Label>
          <Input
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            className="w-40"
          />
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Switch checked={consumo} onCheckedChange={setConsumo} />
          <Label>Consumo por pedido</Label>
        </div>
        <Button variant="outline" className="ml-auto" disabled={!filas.length} onClick={csv}>
          <Download className="mr-1 h-4 w-4" />
          CSV
        </Button>
      </Card>

      <Card className="overflow-x-auto">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : !filas.length ? (
          <EstadoVacio
            icono={History}
            titulo="Sin movimientos"
            descripcion="Nada coincide con los filtros."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Producto</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead>Detalle</TableHead>
                <TableHead className="text-right">Saldo después</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((h) => (
                <TableRow key={h.id} className={h.cancelado ? "opacity-50" : ""}>
                  <TableCell className="whitespace-nowrap text-sm">
                    {formatFechaHora(h.fecha)}
                  </TableCell>
                  <TableCell>
                    {h.tipo}
                    {h.cancelado && (
                      <span className="block text-xs text-destructive">Pedido cancelado</span>
                    )}
                  </TableCell>
                  <TableCell>{h.producto_nombre}</TableCell>
                  <TableCell
                    className={`text-right font-semibold tabular-nums ${h.cancelado ? "line-through" : ""}`}
                  >
                    {h.cantidad}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    <DetalleMovimiento h={h} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground tabular-nums">
                    {h.saldo_origen != null && (
                      <span className="block">
                        {h.origen_nombre}: {h.saldo_origen}
                      </span>
                    )}
                    {h.saldo_destino != null && (
                      <span className="block">
                        {h.destino_nombre}: {h.saldo_destino}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {(historial?.length ?? 0) >= 2000 && (
        <p className="text-xs text-muted-foreground">
          Se muestran los 2000 movimientos más recientes.
        </p>
      )}
    </div>
  );
}
