import { useQuery } from "@tanstack/react-query";
import { Layers } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { estandarVigente, fmt, horaCaracas, useEstandares, type PedidoFeedback } from "@/lib/feedback";
import { NOMBRE_TRAMO, etiquetaLote, ordenarLote, resumenLote, salidaDelLote, seleccionAproximada, trasladoAproximado, tramosPedido, type TipoTramo } from "@/lib/lotes";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

// Colores de cada tramo con los tokens del panel: la espera por cola va en gris (no es tardanza).
const COLOR_TRAMO: Record<TipoTramo, string> = {
  cola: "bg-muted-foreground/25",
  traslado: "bg-primary/45",
  llegada: "bg-primary/45",
  espera: "bg-muted-foreground/40",
  seleccion: "bg-primary",
  caja: "bg-state-inactivo",
  entrega: "bg-state-activo",
};
const COLOR_ESTADO = { verde: "text-state-activo", ambar: "text-state-inactivo", rojo: "text-state-error" } as const;

// Etiqueta «Lote 2/3» de la tabla de pedidos: abre el panel del lote.
export function ChipLote({ pedido, onClick }: { pedido: Pick<PedidoFeedback, "lote_id" | "pedidos_en_lote" | "posicion_en_lote">; onClick: () => void }) {
  const etiqueta = etiquetaLote(pedido);
  if (!etiqueta) return <span className="text-muted-foreground">—</span>;
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} title="Pedidos en cola del mismo cliente. Toca para ver el lote."
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-semibold">
      <Layers className="size-3.5 shrink-0" />{etiqueta}
    </button>
  );
}

export function LotePanel({ loteId, onClose }: { loteId: string | null; onClose: () => void }) {
  const { data: estandares } = useEstandares();
  const { data, isLoading, error } = useQuery({
    queryKey: ["lote", loteId],
    enabled: !!loteId,
    queryFn: async () => {
      const [pedidos, maximos] = await Promise.all([
        supabase.from("pedidos_feedback").select("*").eq("lote_id", loteId!).gt("pedidos_en_lote", 1),
        supabase.from("orders_tiempos").select("id, entrega_maxima").eq("lote_id", loteId!).eq("entrega_evaluada", true).gt("pedidos_en_lote", 1),
      ]);
      if (pedidos.error) throw pedidos.error;
      if (maximos.error) throw maximos.error;
      return { pedidos: ordenarLote(pedidos.data), entregaMaxima: maximos.data.find((m) => m.entrega_maxima != null)?.entrega_maxima ?? null };
    },
  });
  const pedidos = data?.pedidos ?? [];
  const dia = pedidos.map((p) => p.dia).filter((d): d is string => !!d).sort().at(-1) ?? null;
  const estandar = dia ? estandarVigente(estandares, dia) : null;
  const salida = salidaDelLote(pedidos);
  const resumen = pedidos.length ? resumenLote(pedidos, estandar, data?.entregaMaxima ?? null) : null;
  const marcas = pedidos.flatMap((p) => [p.creado_at, p.asignado_at, p.entregado_at]).map((m) => (m ? Date.parse(m) : NaN)).filter(Number.isFinite);
  const inicio = marcas.length ? Math.min(...marcas) : 0;
  const fin = marcas.length ? Math.max(...marcas) : 1;
  const pos = (iso: string) => ((Date.parse(iso) - inicio) / Math.max(1, fin - inicio)) * 100;

  return (
    <Sheet open={!!loteId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2"><Layers className="size-5 text-primary" />Lote {loteId}</SheetTitle>
          <SheetDescription>Pedidos del mismo cliente que el chopper llevó en cola. La espera por cola (gris) no es tardanza y no entra al Chopper Score; la entrega se evalúa una sola vez, en el último pedido entregado.</SheetDescription>
        </SheetHeader>
        {isLoading && <p className="py-6 text-sm text-muted-foreground">Cargando…</p>}
        {error && <p role="alert" className="py-6 text-sm text-destructive">No se pudo cargar el lote.</p>}
        {resumen && (
          <div className="mt-4 space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Tiempo total para el cliente</p>
                <p className="metric-value text-2xl">{fmt(resumen.totalClienteMin)} min</p>
                <p className="text-xs text-muted-foreground">Del creado del primer pedido al entregado del último.</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Tiempo esperado del lote</p>
                <p className="metric-value text-2xl">{fmt(resumen.esperadoMin)} min{resumen.maximoMin != null && <span className="ml-2 text-sm font-normal text-muted-foreground">máx. {fmt(resumen.maximoMin)}</span>}</p>
                <p className="text-xs text-muted-foreground">
                  {resumen.productos} productos, {resumen.comercios} {resumen.comercios === 1 ? "comercio" : "comercios"} y una entrega por distancia.{" "}
                  {resumen.realMin != null && <>Real desde el inicio del picking: <span className={cn("font-semibold", resumen.estado ? COLOR_ESTADO[resumen.estado] : "")}>{fmt(resumen.realMin)} min</span>.</>}
                  {resumen.esperadoMin == null && " Falta la distancia del último pedido o el estándar vigente."}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-semibold">Línea de tiempo</h3>
              {pedidos.map((p) => (
                <div key={p.id} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span><span className="font-mono">{p.codigo_pedido}</span> · {p.comercio} <span className="text-xs text-muted-foreground">{etiquetaLote(p)}</span></span>
                    <span className="text-xs text-muted-foreground">{horaCaracas(p.asignado_at).slice(11, 16)} → {horaCaracas(p.entregado_at).slice(11, 16) || "—"}</span>
                  </div>
                  <div className="relative h-5 overflow-hidden rounded-full bg-muted">
                    {tramosPedido(p, salida).map((t) => (
                      <div key={t.tipo} title={`${NOMBRE_TRAMO[t.tipo]}: ${fmt(t.minutos)} min`} className={cn("absolute inset-y-0", COLOR_TRAMO[t.tipo])}
                        style={{ left: `${pos(t.desde)}%`, width: `${Math.max(0.5, pos(t.hasta) - pos(t.desde))}%` }} />
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[
                      p.espera_cola_min != null && `Espera por cola ${fmt(p.espera_cola_min)} min`,
                      p.posicion_en_lote != null && p.posicion_en_lote >= 2 && (p.mismo_comercio ? "Traslado: mismo comercio" : `Traslado ${trasladoAproximado(p) ? "≈ " : ""}${fmt(p.traslado_min)} min`),
                      p.seleccion != null && `Selección ${seleccionAproximada(p) ? "≈ " : ""}${fmt(p.seleccion)} min`,
                      p.caja != null && `Caja ${fmt(p.caja)} min`,
                      p.entrega_evaluada ? (p.entrega != null ? `Entrega ${fmt(p.entrega)} min (evaluada, desde la salida de la última tienda)` : null) : "Entrega en lote",
                    ].filter(Boolean).join(" · ")}
                  </p>
                </div>
              ))}
              <div className="flex flex-wrap gap-3 pt-1 text-xs text-muted-foreground">
                {(["cola", "traslado", "seleccion", "caja", "entrega"] as const).map((t) => (
                  <span key={t} className="inline-flex items-center gap-1"><span className={cn("size-3 rounded-sm", COLOR_TRAMO[t])} />{NOMBRE_TRAMO[t]}</span>
                ))}
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
