import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { PackageX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const DIAS = 30;

// Productos marcados «No encontrado» en los pedidos de este comercio (últimos 30 días, sin pedidos de prueba), del más
// repetido al menos. Los que cruzan el umbral de Configuración se marcan: son los que se avisan por Slack.
export function ProductosNoEncontrados({ comercio }: { comercio: string }) {
  const desde = useMemo(() => new Date(Date.now() - DIAS * 86_400_000).toISOString(), []);
  const { data, isLoading, error } = useQuery({
    queryKey: ["comercios", "no-encontrados", comercio],
    queryFn: async () => {
      const [lineas, alertas] = await Promise.all([
        supabase.from("pedido_articulos")
          .select("producto_clave, sku, nombre, orders!inner(codigo_pedido, comercio, creado_at, es_prueba)")
          .eq("estado", "No encontrado").eq("orders.comercio", comercio).eq("orders.es_prueba", false).gte("orders.creado_at", desde)
          .limit(2000),
        supabase.from("productos_no_encontrados_alertas").select("producto_clave, veces, dias, ultimo_aviso").eq("comercio", comercio),
      ]);
      if (lineas.error) throw lineas.error;
      if (alertas.error) throw alertas.error;
      return { lineas: lineas.data, alertas: alertas.data };
    },
  });

  const filas = useMemo(() => {
    const mapa = new Map<string, { clave: string; nombre: string; sku: string; pedidos: Set<string>; ultima: string }>();
    for (const l of data?.lineas ?? []) {
      const clave = l.producto_clave ?? `${l.sku}|${l.nombre}`;
      const f = mapa.get(clave) ?? { clave, nombre: l.nombre || l.sku, sku: l.sku, pedidos: new Set<string>(), ultima: "" };
      f.pedidos.add(l.orders.codigo_pedido);
      if ((l.orders.creado_at ?? "") > f.ultima) f.ultima = l.orders.creado_at ?? "";
      mapa.set(clave, f);
    }
    return [...mapa.values()].sort((a, b) => b.pedidos.size - a.pedidos.size || b.ultima.localeCompare(a.ultima));
  }, [data]);
  const alerta = (clave: string) => data?.alertas.find((a) => a.producto_clave === clave);

  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-lg font-bold"><PackageX className="h-5 w-5 text-state-error" />Productos no encontrados · últimos {DIAS} días</h2>
      {error ? <p className="text-sm text-destructive">No se pudieron cargar los productos no encontrados.</p>
        : isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p>
        : !filas.length ? <p className="text-sm text-muted-foreground">Ningún producto marcado «No encontrado» en este comercio. (Solo cuentan los pedidos cargados con su lista de productos.)</p>
        : (
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Producto</TableHead><TableHead className="text-right">Pedidos</TableHead><TableHead>Último</TableHead><TableHead>Pedidos donde pasó</TableHead></TableRow></TableHeader>
              <TableBody>
                {filas.map((f) => {
                  const a = alerta(f.clave);
                  return (
                    <TableRow key={f.clave}>
                      <TableCell className="font-medium">{f.nombre}{f.sku && <span className="block text-xs font-normal text-muted-foreground">{f.sku}</span>}
                        {a && <span className="block text-xs font-semibold text-state-error">{a.veces} veces en {a.dias} días{a.ultimo_aviso ? ` · avisado ${formatFechaHora(a.ultimo_aviso)}` : " · aviso pendiente"}</span>}</TableCell>
                      <TableCell className={`text-right font-semibold tabular-nums ${a ? "text-state-error" : ""}`}>{f.pedidos.size}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(f.ultima)}</TableCell>
                      <TableCell className="max-w-80 truncate font-mono text-xs text-muted-foreground" title={[...f.pedidos].join(", ")}>{[...f.pedidos].join(", ")}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
    </section>
  );
}
