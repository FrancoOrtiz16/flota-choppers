import { Scale } from "lucide-react";
import { useConciliacion } from "@/lib/stock";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// Comprobación de seguridad: lo que entró menos lo que salió del inventario debe estar repartido entre la sede,
// el punto, los buffers de Soporte y los choppers. Las diferencias físicas reales aparecen en los conteos.
export function ConciliacionStock() {
  const { data, isLoading } = useConciliacion();
  const n = (v: number | null) => <span className="tabular-nums">{v ?? 0}</span>;
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        <b>Esperado</b> = ingresos del proveedor + saldo inicial + ajustes − mermas − consumo por
        pedido. <b>En ubicaciones</b> = sede + punto + buffers + choppers. Si la diferencia no es 0,
        avisa a soporte técnico: significa que algún movimiento quedó mal registrado.
      </p>
      <Card className="overflow-x-auto">
        {isLoading ? (
          <Skeleton className="m-4 h-24" />
        ) : !data?.length ? (
          <EstadoVacio icono={Scale} titulo="Sin productos" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead className="text-right">Ingresos</TableHead>
                <TableHead className="text-right">Saldo inicial</TableHead>
                <TableHead className="text-right">Ajustes</TableHead>
                <TableHead className="text-right">Mermas</TableHead>
                <TableHead className="text-right">Consumo</TableHead>
                <TableHead className="text-right">Esperado</TableHead>
                <TableHead className="text-right">Sede</TableHead>
                <TableHead className="text-right">Punto</TableHead>
                <TableHead className="text-right">Buffers</TableHead>
                <TableHead className="text-right">Choppers</TableHead>
                <TableHead className="text-right">En ubicaciones</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((c) => (
                <TableRow key={c.producto_id}>
                  <TableCell className="font-medium">{c.producto_nombre}</TableCell>
                  <TableCell className="text-right">{n(c.ingresado)}</TableCell>
                  <TableCell className="text-right">{n(c.saldo_inicial)}</TableCell>
                  <TableCell className="text-right">{n(c.ajustes)}</TableCell>
                  <TableCell className="text-right">{n(c.mermas)}</TableCell>
                  <TableCell className="text-right">{n(c.consumo)}</TableCell>
                  <TableCell className="text-right font-semibold">{n(c.esperado)}</TableCell>
                  <TableCell className="text-right">{n(c.sede)}</TableCell>
                  <TableCell className="text-right">{n(c.punto)}</TableCell>
                  <TableCell className="text-right">{n(c.buffers)}</TableCell>
                  <TableCell className="text-right">{n(c.choppers)}</TableCell>
                  <TableCell className="text-right font-semibold">{n(c.en_ubicaciones)}</TableCell>
                  <TableCell
                    className={`text-right text-lg font-bold ${Number(c.diferencia) !== 0 ? "text-state-error" : "text-state-activo"}`}
                  >
                    {n(c.diferencia)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
