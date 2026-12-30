import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle, Package, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFechaHora } from "@/lib/format";
import {
  DIAS_CONTEO,
  estadoStockClase,
  traducirErrorStock,
  useStock,
  useStockHistorial,
  useUbicacionChopper,
  type TipoMovimiento,
} from "@/lib/stock";
import {
  MovimientoStockDialog,
  type MovimientoInicial,
} from "@/components/stock/MovimientoStockDialog";
import { DetalleMovimiento } from "@/components/stock/DetalleMovimiento";
import { ConteoStockDialog } from "@/components/stock/ConteoStockDialog";
import { EstadoVacio } from "@/components/EstadoVacio";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const TIPOS_CHOPPER: TipoMovimiento[] = [
  "Entrega a chopper",
  "Entrega desde buffer",
  "Entrega desde punto",
  "Devolución",
  "Merma",
  "Ajuste",
];

export function StockChopper({
  chopperId,
  nombre,
  whatsapp,
}: {
  chopperId: string;
  nombre: string;
  whatsapp?: string | null | undefined;
}) {
  const { esAdmin } = useAuth();
  const enviarWhatsApp = useEnviarWhatsApp();
  const { data: stock } = useStock(chopperId);
  const { data: historial } = useStockHistorial({ chopperId, limite: 300 });
  const { data: ubicacion } = useUbicacionChopper(chopperId);
  const [mov, setMov] = useState<MovimientoInicial | null>(null);
  // Conteo: producto preseleccionado ("" = elegir en el diálogo).
  const [conteo, setConteo] = useState<string | null>(null);

  const cobrar = useMutation({
    mutationFn: async (movimientoId: string) => {
      const { error } = await supabase.rpc("confirmar_deuda_merma", {
        _movimiento_id: movimientoId,
      });
      if (error) throw new Error(traducirErrorStock(error.message));
    },
    onSuccess: () => toast.success("Deuda creada en Cobranza"),
    onError: (e: Error) => toast.error(e.message),
  });

  const abrir = (tipo: TipoMovimiento, producto_id?: string | null, cantidad?: number | null) =>
    setMov({ tipo, ...(producto_id ? { producto_id } : {}), ...(cantidad ? { cantidad } : {}) });
  const congelado = stock?.some((s) => s.estado_stock === "Congelado");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          El disponible baja solo con cada pedido no cancelado. Si perdió o regaló productos, usa{" "}
          <b>Contar</b>: escribes cuántos tiene en la mano y el saldo se ajusta solo. Los
          movimientos no se anulan.
          {congelado && " El chopper no está activo: su stock no genera alertas."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => abrir("Devolución")}>
            Devolución
          </Button>
          <Button variant="outline" onClick={() => abrir("Merma")}>
            Merma
          </Button>
          <Button variant="outline" onClick={() => abrir("Ajuste")}>
            Ajuste
          </Button>
          <Button variant="outline" onClick={() => setConteo("")}>
            Contar
          </Button>
          <Button onClick={() => abrir("Entrega a chopper")}>
            <Plus className="mr-1 h-4 w-4" />
            Entregar
          </Button>
        </div>
      </div>

      {!stock?.length ? (
        <EstadoVacio
          icono={Package}
          titulo="Sin stock"
          descripcion="Entrega desde la sede los productos que el chopper lleva encima."
          accion="Entregar"
          onAccion={() => abrir("Entrega a chopper")}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stock.map((s) => (
            <Card key={s.producto_id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{s.producto_nombre}</p>
                  <p className="font-mono text-xs text-muted-foreground">{s.producto_codigo}</p>
                </div>
                <EtiquetaBadge valor={s.estado_stock} clases={estadoStockClase} />
              </div>
              <p
                className={`metric-value text-3xl ${Number(s.disponible) < 0 ? "text-state-error" : ""}`}
              >
                {s.disponible}{" "}
                <span className="text-sm font-normal text-muted-foreground">{s.unidad}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                Tope {s.tope} ({s.personalizado ? "individual" : s.chopper_tipo})
                {s.porcentaje != null && ` · ${s.porcentaje}% del tope`} · alerta en {s.minimo} (
                {s.minimo_pct}%)
              </p>
              <p className="text-xs text-muted-foreground">
                {!!s.saldo_inicial && `Saldo inicial ${s.saldo_inicial} · `}Entregado {s.cargado} ·
                Devuelto {s.devuelto} · Merma {s.merma} · Ajustes {s.ajustes} · Usado en pedidos{" "}
                {s.consumido}
              </p>
              <p
                className={`text-xs ${Number(s.dias_sin_conteo) > DIAS_CONTEO ? "font-medium text-state-error" : "text-muted-foreground"}`}
              >
                {s.ultimo_conteo
                  ? `Último conteo hace ${s.dias_sin_conteo} días`
                  : "Nunca se ha contado"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => abrir("Entrega a chopper", s.producto_id, s.para_tope)}
                >
                  {s.para_tope ? `Entregar ${s.para_tope} hasta el tope` : "Entregar"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConteo(s.producto_id ?? "")}>
                  Contar
                </Button>
                {["Bajo", "Agotado", "Negativo"].includes(s.estado_stock ?? "") && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      enviarWhatsApp({
                        telefono: whatsapp,
                        destinatario: nombre,
                        plantilla: "reponer_stock",
                        variables: {
                          nombre,
                          codigo: s.chopper_codigo,
                          producto: s.producto_nombre,
                          disponible: s.disponible,
                          tope: s.tope,
                          faltan: s.para_tope,
                        },
                      })
                    }
                  >
                    <MessageCircle className="mr-1 h-4 w-4" />
                    Avisar
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="overflow-x-auto">
        <div className="border-b p-4">
          <h3 className="font-semibold">Movimientos</h3>
        </div>
        {!historial?.length ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Sin movimientos.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Producto</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead>Detalle</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {historial.map((h) => {
                const efecto = Number(h.efecto_chopper ?? 0);
                return (
                  <TableRow key={h.id} className={h.cancelado ? "opacity-50" : ""}>
                    <TableCell className="whitespace-nowrap text-sm">
                      {formatFechaHora(h.fecha)}
                    </TableCell>
                    <TableCell>{h.producto_nombre}</TableCell>
                    <TableCell>
                      {h.tipo}
                      {h.cancelado && (
                        <span className="block text-xs text-destructive">Pedido cancelado</span>
                      )}
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold tabular-nums ${efecto < 0 ? "text-state-error" : "text-state-activo"} ${h.cancelado ? "line-through" : ""}`}
                    >
                      {efecto > 0 ? `+${efecto}` : efecto}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      <DetalleMovimiento h={h} desdeChopper />
                    </TableCell>
                    <TableCell>
                      {esAdmin && h.tipo === "Merma" && h.movimiento_id && !h.deuda_id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={cobrar.isPending}
                          onClick={() => cobrar.mutate(h.movimiento_id!)}
                        >
                          Cobrar
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <ConteoStockDialog
        abierto={conteo !== null}
        onCerrar={() => setConteo(null)}
        ubicacion={ubicacion ? { id: ubicacion.id, nombre, tipo: "Chopper" } : null}
        productoId={conteo || undefined}
      />
      {ubicacion && (
        <MovimientoStockDialog
          abierto={!!mov}
          onCerrar={() => setMov(null)}
          inicial={mov ?? undefined}
          tipos={TIPOS_CHOPPER}
          chopper={{ ubicacionId: ubicacion.id, nombre }}
        />
      )}
    </div>
  );
}
