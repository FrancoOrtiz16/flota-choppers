import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Timer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { STAGES, average, colorEntrega } from "@/lib/operaciones";
import { formatFechaHora } from "@/lib/format";
import { EstadoVacio } from "@/components/EstadoVacio";
import { PedidoForm } from "@/components/pedidos/PedidoForm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function PedidosChopper({ chopperId, vehiculo }: { chopperId: string; vehiculo: string | null }) {
  const [form, setForm] = useState<{ abierto: boolean; id: string | null }>({ abierto: false, id: null });
  const { data: pedidos } = useQuery({
    queryKey: ["orders", "chopper", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders_tiempos").select("*").eq("chopper_id", chopperId).order("creado_at", { ascending: false, nullsFirst: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
  const { data: standards } = useQuery({
    queryKey: ["standards"],
    queryFn: async () => {
      const { data, error } = await supabase.from("time_standards").select("*");
      if (error) throw error;
      return data;
    },
  });
  const validos = (pedidos ?? []).filter((o) => !o.cancelado);
  const evaluadas = validos.filter((o) => o.estado_entrega && o.estado_entrega !== "Revisar datos");
  const conRetraso = evaluadas.filter((o) => o.estado_entrega === "Retraso").length;
  const maximo = (etapa: string) => standards?.find((s) => s.etapa === etapa && s.vehiculo === (vehiculo === "Carro" ? "Carro" : "Moto"))?.maximo_min;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-6">
          <Card className="p-3"><p className="text-xs text-muted-foreground">Entregados</p><p className="metric-value text-xl">{validos.filter((o) => o.entregado_at).length}</p></Card>
          {STAGES.map((s) => {
            const v = average(validos.map((o) => o[s.key]));
            const max = maximo(s.key);
            return (
              <Card key={s.key} className="p-3">
                <p className="text-xs text-muted-foreground">{s.name}</p>
                <p className={`metric-value text-xl ${max && v && v > Number(max) ? "text-state-error" : ""}`}>{v == null ? "—" : `${v.toFixed(1)} min`}</p>
                {s.key === "entrega_cliente" && evaluadas.length > 0 && <p className={`text-xs ${conRetraso ? "text-state-error" : "text-muted-foreground"}`}>{conRetraso} de {evaluadas.length} con retraso por distancia</p>}
              </Card>
            );
          })}
        </div>
        <Button onClick={() => setForm({ abierto: true, id: null })}><Plus className="mr-1 h-4 w-4" />Cargar pedido</Button>
      </div>

      <Card className="overflow-x-auto">
        {!pedidos?.length ? (
          <EstadoVacio icono={Timer} titulo="Sin pedidos registrados" descripcion="Carga un pedido con sus tiempos o impórtalos desde Feedback." accion="Cargar pedido" onAccion={() => setForm({ abierto: true, id: null })} />
        ) : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Pedido</TableHead><TableHead>Creado</TableHead>
              {STAGES.map((s) => <TableHead key={s.key} className="text-right">{s.name}</TableHead>)}
              <TableHead className="text-right">Total</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {pedidos.map((o) => (
                <TableRow key={o.id} className="cursor-pointer" onClick={() => setForm({ abierto: true, id: o.id })}>
                  <TableCell className="font-mono font-semibold">{o.codigo_pedido}<p className="font-sans text-xs font-normal text-muted-foreground">{o.comercio}{o.cancelado && <span className="text-destructive"> · Cancelado</span>}</p></TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(o.creado_at)}</TableCell>
                  {STAGES.map((s) => {
                    const v = o[s.key];
                    const max = maximo(s.key);
                    const dist = s.key === "entrega_cliente" ? o.estado_entrega : null;
                    return (
                      <TableCell key={s.key} title={dist ? `${dist}: esperado ${o.entrega_esperada} min para ${o.distancia_km} km` : undefined} className={`text-right tabular-nums ${dist ? (colorEntrega[dist] ?? "") : max && v && v > Number(max) ? "font-bold text-state-error" : ""}`}>
                        {v ?? "—"}
                        {dist && <span className="block text-xs font-normal not-italic text-muted-foreground">esp. {o.entrega_esperada} · {o.distancia_km} km</span>}
                      </TableCell>
                    );
                  })}
                  <TableCell className="text-right font-semibold tabular-nums">{o.tiempo_total ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">Tiempos en minutos, calculados por la base de datos. Toca un pedido para editar sus tiempos.</p>
      <PedidoForm abierto={form.abierto} pedidoId={form.id} chopperId={chopperId} onCerrar={() => setForm({ abierto: false, id: null })} />
    </div>
  );
}
