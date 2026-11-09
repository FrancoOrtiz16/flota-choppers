import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Link2, Plus, Share2, Slack, Timer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useEstandares } from "@/lib/feedback";
import { useModeloEntrega } from "@/lib/operaciones";
import { EstadoVacio } from "@/components/EstadoVacio";
import { PedidoForm } from "@/components/pedidos/PedidoForm";
import { EnviarSlack } from "@/components/pedidos/EnviarSlack";
import { TiemposChopperVista } from "@/components/flota/TiemposChopperVista";
import { COLUMNAS_TIEMPOS } from "@/lib/tiempos-chopper";
import { EnlaceTiemposChopper } from "@/components/flota/EnlaceTiemposChopper";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const fechaHora = (v: string | null | undefined) => v ? new Date(v).toLocaleString("es-VE", { timeZone: "America/Caracas", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "sin fecha";

export function PedidosChopper({ chopperId, vehiculo }: { chopperId: string; vehiculo: string | null }) {
  const [form, setForm] = useState<{ abierto: boolean; id: string | null }>({ abierto: false, id: null });
  // Lo que se abre desde el menú «Compartir».
  const [compartir, setCompartir] = useState<"enlace" | "slack" | null>(null);
  const { data: pedidos } = useQuery({
    queryKey: ["orders", "chopper", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders_tiempos").select(COLUMNAS_TIEMPOS).eq("chopper_id", chopperId).eq("es_prueba", false).order("creado_at", { ascending: false, nullsFirst: false }).limit(5000);
      if (error) throw error;
      return data;
    },
  });
  // Pedidos que este chopper tuvo y pasaron a otro (no cuentan en sus tiempos).
  const { data: soltados } = useQuery({
    queryKey: ["orders", "chopper", chopperId, "soltados"],
    queryFn: async () => {
      const { data, error } = await supabase.from("pedido_asignaciones").select("order_id, desde, hasta, orders(codigo_pedido, comercio, creado_at, created_at, chopper_id, choppers(codigo, nombre))").eq("chopper_id", chopperId).eq("actual", false).order("created_at", { ascending: false });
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
  // Etapas justificadas de sus pedidos (para «Sin justificadas»).
  const { data: justificadas } = useQuery({
    queryKey: ["tardanzas", "chopper", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase.from("justificaciones").select("pedido_id, etapa, orders!inner(chopper_id)").eq("estado", "justificado").eq("orders.chopper_id", chopperId);
      if (error) throw error;
      return data.reduce<Record<string, string[]>>((m, j) => ({ ...m, [j.pedido_id]: [...(m[j.pedido_id] ?? []), j.etapa] }), {});
    },
  });
  const { data: modelo } = useModeloEntrega();
  const { data: estandares } = useEstandares();

  return (
    <div className="space-y-4">
      <TiemposChopperVista
        vehiculo={vehiculo}
        datos={{
          pedidos: pedidos ?? [],
          soltados: (soltados ?? []).map((s) => s.orders?.creado_at ?? s.orders?.created_at ?? null),
          standards: standards ?? [],
          modelo: modelo ?? [],
          estandares: estandares ?? [],
        }}
        onAbrirPedido={(id) => setForm({ abierto: true, id })}
        justificadas={justificadas ?? {}}
        acciones={<>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline"><Share2 className="mr-1 h-4 w-4" />Compartir<ChevronDown className="ml-0.5 h-4 w-4 opacity-60" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem onSelect={() => setCompartir("enlace")}>
                <Link2 className="h-4 w-4" /><span><span className="block">Enlace para el chopper</span><span className="block text-xs text-muted-foreground">Que vea sus tiempos y pedidos</span></span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setCompartir("slack")}>
                <Slack className="h-4 w-4" /><span><span className="block">Enviar a Slack</span><span className="block text-xs text-muted-foreground">Sus tiempos, pedido por pedido</span></span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button onClick={() => setForm({ abierto: true, id: null })}><Plus className="mr-1 h-4 w-4" />Cargar pedido</Button>
        </>}
        vacio={<Card><EstadoVacio icono={Timer} titulo="Sin pedidos registrados" descripcion="Carga un pedido con sus tiempos o impórtalos desde Tiempos." accion="Cargar pedido" onAccion={() => setForm({ abierto: true, id: null })} /></Card>}
      />
      {!!soltados?.length && (
        <Card className="p-4">
          <h3 className="font-semibold">Historial de reasignaciones ({soltados.length})</h3>
          <p className="text-xs text-muted-foreground">Pedidos que eran de este chopper y pasaron a otro. Cuentan como reasignación suya.</p>
          <ul className="mt-3 divide-y text-sm">
            {soltados.map((s) => (
              <li key={s.order_id} className="flex flex-wrap justify-between gap-2 py-2">
                <span><span className="font-mono font-semibold">{s.orders?.codigo_pedido ?? "—"}</span> <span className="text-muted-foreground">· {s.orders?.comercio}</span></span>
                <span className="text-muted-foreground">{fechaHora(s.hasta ?? s.orders?.creado_at ?? s.orders?.created_at)} → {s.orders?.choppers ? `${s.orders.choppers.codigo} ${s.orders.choppers.nombre}` : "sin chopper"}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">Tiempos en minutos, calculados por la base de datos. En un pedido reasignado cada etapa cuenta solo para el chopper que la hizo. Colores según Configuración: verde hasta la meta, amarillo entre la meta y el máximo, rojo por encima del máximo. «Selección de productos» toma el color de «Min / producto», porque depende de cuántos productos tenga el pedido; «Selección» va del primer al último producto confirmado (sin último producto, hasta la caja; sin primer producto, desde la llegada y queda como estimada) y «Caja» del último producto hasta salir en camino; «Min / producto» divide la selección entre los productos surtidos. «Sin justificadas» deja fuera los pedidos con esa etapa justificada. «Entrega al cliente» se compara con lo esperado para los km de cada pedido (los minutos fijos solo se usan si el pedido no trae km). La calificación es la del cliente (1 a 5); pasa el mouse para leer el comentario completo. Toca un pedido para editar sus tiempos.</p>
      <EnlaceTiemposChopper chopperId={chopperId} abierto={compartir === "enlace"} onAbiertoChange={(a) => setCompartir(a ? "enlace" : null)} />
      <EnviarSlack chopperId={chopperId} abierto={compartir === "slack"} onAbiertoChange={(a) => setCompartir(a ? "slack" : null)} />
      <PedidoForm abierto={form.abierto} pedidoId={form.id} chopperId={chopperId} onCerrar={() => setForm({ abierto: false, id: null })} />
    </div>
  );
}
