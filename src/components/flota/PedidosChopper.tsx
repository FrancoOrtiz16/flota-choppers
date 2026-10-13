import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Timer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useEstandares, estandarVigente } from "@/lib/feedback";
import { ESTANDAR_POR_PRODUCTO, STAGES, average, colorEntrega, colorEntregaDistancia, colorSeleccion, colorTiempo, isoToday, useModeloEntrega } from "@/lib/operaciones";
import { diaCaracas, formatFechaHora, formatHoraExacta, mesCaracas, nombreMes } from "@/lib/format";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Calificacion, colorCalificacion } from "@/components/pedidos/Calificacion";
import { PedidoForm } from "@/components/pedidos/PedidoForm";
import { EnviarSlack } from "@/components/pedidos/EnviarSlack";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const TODOS = "todos";

export function PedidosChopper({ chopperId, vehiculo }: { chopperId: string; vehiculo: string | null }) {
  const [form, setForm] = useState<{ abierto: boolean; id: string | null }>({ abierto: false, id: null });
  const { data: pedidos } = useQuery({
    queryKey: ["orders", "chopper", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders_tiempos").select("*").eq("chopper_id", chopperId).order("creado_at", { ascending: false, nullsFirst: false }).limit(5000);
      if (error) throw error;
      return data;
    },
  });
  // Pedidos que este chopper tuvo y pasaron a otro (no cuentan en sus tiempos).
  const { data: soltados } = useQuery({
    queryKey: ["orders", "chopper", chopperId, "soltados"],
    queryFn: async () => {
      const { data, error } = await supabase.from("pedido_asignaciones").select("order_id, orders(creado_at, created_at)").eq("chopper_id", chopperId).eq("actual", false);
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
  const { data: modelo } = useModeloEntrega();
  const margen = modelo?.find((m) => m.vehiculo === (vehiculo === "Carro" ? "Carro" : "Moto"))?.margen;
  // Llegada, caja y minuto por producto salen de los estándares con vigencia (Configuración → Estándares de tiempo).
  const { data: estandares } = useEstandares();
  const vigente = estandarVigente(estandares, isoToday());
  const estandar = (etapa: string) => {
    if (vigente && etapa === "llegada_comercio") return { meta_min: vigente.meta_llegada_min, maximo_min: vigente.max_llegada_min };
    if (vigente && etapa === "caja_pago") return { meta_min: vigente.meta_caja_min, maximo_min: vigente.max_caja_min };
    if (vigente && etapa === ESTANDAR_POR_PRODUCTO.key) return { meta_min: vigente.meta_min_por_producto, maximo_min: vigente.max_min_por_producto };
    return standards?.find((s) => s.etapa === etapa && s.vehiculo === (vehiculo === "Carro" ? "Carro" : "Moto"));
  };

  // Pedidos agrupados por mes de creación (hora de Caracas), del más reciente al más antiguo.
  const actual = diaCaracas(new Date().toISOString()).slice(0, 7);
  const porMes = useMemo(() => {
    const grupos = new Map<string, NonNullable<typeof pedidos>>();
    for (const o of pedidos ?? []) {
      const fecha = o.creado_at ?? o.created_at;
      const mes = fecha ? mesCaracas(fecha) : "sin-fecha";
      grupos.set(mes, [...(grupos.get(mes) ?? []), o]);
    }
    return [...grupos].sort((a, b) => b[0].localeCompare(a[0]));
  }, [pedidos]);
  // Mes elegido: por defecto el actual (el 1.º de cada mes las tarjetas arrancan en 0); los anteriores se eligen en el selector.
  const [mes, setMes] = useState<string>(actual);
  const opcionesMes = [...new Set([actual, ...porMes.map(([m]) => m).filter((m) => m !== "sin-fecha")])].sort().reverse();
  const visibles = mes === TODOS ? porMes : porMes.filter(([m]) => m === mes);
  const [abiertos, setAbiertos] = useState<string[] | null>(null);
  const meses = abiertos ?? visibles.slice(0, 1).map(([m]) => m);
  const elegirMes = (m: string) => { setMes(m); setAbiertos(null); };

  const delMes = visibles.flatMap(([, lista]) => lista);
  const validos = delMes.filter((o) => !o.cancelado);
  const evaluadas = validos.filter((o) => o.estado_entrega && o.estado_entrega !== "Revisar datos");
  const conRetraso = evaluadas.filter((o) => o.estado_entrega === "Retraso").length;
  const porProducto = average(validos.map((o) => o.min_por_producto));
  const productosProm = average(validos.filter((o) => o.min_por_producto != null).map((o) => o.productos_recogidos));
  // Entrega del mes: solo los pedidos con km, comparados con lo esperado para su distancia.
  const entregaReal = average(evaluadas.map((o) => o.entrega_cliente));
  const entregaEsperada = average(evaluadas.map((o) => o.entrega_esperada));
  const kmProm = average(evaluadas.map((o) => o.distancia_km));
  const calificadas = validos.filter((o) => o.calificacion_cliente != null);
  const calificacionProm = average(calificadas.map((o) => o.calificacion_cliente));
  const soltadosMes = (soltados ?? []).filter((s) => { const fecha = s.orders?.creado_at ?? s.orders?.created_at; return mes === TODOS || (fecha ? mesCaracas(fecha) : "sin-fecha") === mes; }).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={mes} onValueChange={elegirMes}>
          <SelectTrigger className="w-56" aria-label="Mes"><SelectValue /></SelectTrigger>
          <SelectContent>
            {opcionesMes.map((m) => <SelectItem key={m} value={m}>{nombreMes(m)}{m === actual ? " (mes actual)" : ""}</SelectItem>)}
            <SelectItem value={TODOS}>Todos los meses</SelectItem>
          </SelectContent>
        </Select>
        {mes !== actual && <button type="button" className="text-sm text-primary hover:underline" onClick={() => elegirMes(actual)}>Volver al mes actual</button>}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-9">
          <Card className="p-3"><p className="text-xs text-muted-foreground">Entregados · {mes === TODOS ? "todos los meses" : nombreMes(mes).toLowerCase()}</p><p className="metric-value text-xl">{validos.filter((o) => o.entregado_at).length}</p></Card>
          {STAGES.map((s) => {
            const porDistancia = s.key === "entrega_cliente" && entregaReal != null && entregaEsperada != null;
            const v = porDistancia ? entregaReal : average(validos.map((o) => o[s.key]));
            const color = porDistancia ? colorEntregaDistancia(entregaReal, entregaEsperada, margen)
              : s.key === "seleccion_productos" ? colorSeleccion(porProducto, v, estandar(ESTANDAR_POR_PRODUCTO.key), estandar(s.key))
              : colorTiempo(v, estandar(s.key));
            return (
              <Card key={s.key} className="p-3">
                <p className="text-xs text-muted-foreground">{s.name}</p>
                <p className={`metric-value text-xl ${color}`}>{v == null ? "—" : `${v.toFixed(1)} min`}</p>
                {s.key === "seleccion_productos" && porProducto != null && <p className="text-xs text-muted-foreground">{productosProm?.toFixed(0)} prod. prom. · {porProducto.toFixed(2)} min/prod.</p>}
                {porDistancia && <p className="text-xs text-muted-foreground">esp. {entregaEsperada.toFixed(1)} · {kmProm?.toFixed(1)} km prom.</p>}
                {porDistancia && <p className={`text-xs ${conRetraso ? "text-state-error" : "text-muted-foreground"}`}>{conRetraso} de {evaluadas.length} con retraso</p>}
              </Card>
            );
          })}
          <Card className="p-3" title="Pedidos que tuvo este chopper y se reasignaron a otro. No entran en sus tiempos."><p className="text-xs text-muted-foreground">Reasignados a otro</p><p className="metric-value text-xl">{soltadosMes}</p></Card>
          <Card className="p-3"><p className="text-xs text-muted-foreground">Tiempo por producto</p><p className={`metric-value text-xl ${colorTiempo(porProducto, estandar(ESTANDAR_POR_PRODUCTO.key))}`}>{porProducto == null ? "—" : `${porProducto.toFixed(2)} min`}</p></Card>
          <Card className="p-3"><p className="text-xs text-muted-foreground">Calificación de clientes</p><p className={`metric-value text-xl ${colorCalificacion(calificacionProm)}`}>{calificacionProm == null ? "—" : `${calificacionProm.toFixed(1)} / 5`}</p><p className="text-xs text-muted-foreground">{calificadas.length} de {validos.filter((o) => o.entregado_at).length} calificados</p></Card>
        </div>
        <div className="flex flex-wrap gap-2">
          <EnviarSlack chopperId={chopperId} />
          <Button onClick={() => setForm({ abierto: true, id: null })}><Plus className="mr-1 h-4 w-4" />Cargar pedido</Button>
        </div>
      </div>

      {!pedidos?.length ? (
        <Card><EstadoVacio icono={Timer} titulo="Sin pedidos registrados" descripcion="Carga un pedido con sus tiempos o impórtalos desde Tiempos." accion="Cargar pedido" onAccion={() => setForm({ abierto: true, id: null })} /></Card>
      ) : !visibles.length ? (
        <Card><EstadoVacio icono={Timer} titulo={`Sin pedidos en ${nombreMes(mes).toLowerCase()}`} descripcion="Elige otro mes en el selector para ver los pedidos anteriores." /></Card>
      ) : (
        <Card className="overflow-hidden">
          <Accordion type="multiple" value={meses} onValueChange={setAbiertos}>
            {visibles.map(([mes, lista]) => {
              const ok = lista.filter((o) => !o.cancelado);
              const entregados = ok.filter((o) => o.entregado_at).length;
              const cancelados = lista.length - ok.length;
              const total = average(ok.map((o) => o.tiempo_total));
              const entrega = average(ok.map((o) => o.entrega_cliente));
              const minProducto = average(ok.map((o) => o.min_por_producto));
              const calificacion = average(ok.map((o) => o.calificacion_cliente));
              return (
                <AccordionItem key={mes} value={mes} className="last:border-b-0">
                  <AccordionTrigger className="px-4 hover:no-underline">
                    <span className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 pr-3 text-sm">
                      <span className="font-semibold">{mes === "sin-fecha" ? "Sin fecha" : nombreMes(mes)}{mes === actual && <span className="font-normal text-muted-foreground"> · mes actual</span>}</span>
                      <span className="text-muted-foreground">{entregados} entregados{cancelados ? ` · ${cancelados} cancelados` : ""}</span>
                      <span className="text-muted-foreground">Total prom. {total == null ? "—" : `${total.toFixed(1)} min`} · Entrega prom. {entrega == null ? "—" : `${entrega.toFixed(1)} min`} · Por producto {minProducto == null ? "—" : `${minProducto.toFixed(2)} min`} · Calificación {calificacion == null ? "—" : `${calificacion.toFixed(1)} / 5`}</span>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="overflow-x-auto pb-0">
                    <Table>
            <TableHeader><TableRow>
              <TableHead>Pedido</TableHead><TableHead>Creado</TableHead>
              {STAGES.map((s) => (
                <Fragment key={s.key}>
                  {s.key === "seleccion_productos" && <TableHead className="text-right">Inició el picking</TableHead>}
                  <TableHead className="text-right">{s.name}</TableHead>
                  {s.key === "seleccion_productos" && <><TableHead className="text-right">Productos</TableHead><TableHead className="text-right">Min / producto</TableHead></>}
                </Fragment>
              ))}
              <TableHead className="text-right">Total</TableHead><TableHead>Calificación</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {lista.map((o) => (
                <TableRow key={o.id} className="cursor-pointer" onClick={() => setForm({ abierto: true, id: o.id })}>
                  <TableCell className="font-mono font-semibold">{o.codigo_pedido}<p className="font-sans text-xs font-normal text-muted-foreground">{o.comercio}{o.tipo_programacion === "programmed" && " · Programado"}{o.reasignado && <span title="Recibido por reasignación: sus etapas se miden desde que lo recibió"> · Reasignado</span>}{o.cancelado && <span className="text-destructive"> · Cancelado</span>}</p></TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(o.creado_at)}</TableCell>
                  {STAGES.map((s) => {
                    const v = o[s.key];
                    const dist = s.key === "entrega_cliente" ? o.estado_entrega : null;
                    return (
                      <Fragment key={s.key}>
                      {s.key === "seleccion_productos" && (
                        <TableCell className="whitespace-nowrap text-right tabular-nums text-sm" title="Hora en que se confirmó el primer producto">
                          {formatHoraExacta(o.inicio_picking_at)}
                          {o.espera_inicio_picking != null && <span className="block text-xs text-muted-foreground">+{o.espera_inicio_picking} min tras llegar</span>}
                        </TableCell>
                      )}
                      <TableCell title={dist ? `${dist}: esperado ${o.entrega_esperada} min para ${o.distancia_km} km` : s.key === "seleccion_productos" && o.min_por_producto != null ? `${o.productos_recogidos} productos · ${o.min_por_producto} min por producto` : undefined} className={`text-right tabular-nums ${dist ? (colorEntrega[dist] ?? "") : s.key === "seleccion_productos" ? colorSeleccion(o.min_por_producto, v, estandar(ESTANDAR_POR_PRODUCTO.key), estandar(s.key)) : colorTiempo(v, estandar(s.key))}`}>
                        {v ?? "—"}
                        {dist && <span className="block text-xs font-normal not-italic text-muted-foreground">esp. {o.entrega_esperada} · {o.distancia_km} km</span>}
                      </TableCell>
                      {s.key === "seleccion_productos" && (
                        <>
                          <TableCell className="text-right tabular-nums">
                            {o.productos_recogidos ?? "—"}
                            {o.cantidad_productos_pedidos != null && o.cantidad_productos_surtidos != null && o.cantidad_productos_surtidos !== o.cantidad_productos_pedidos && <span className="block text-xs text-muted-foreground">de {o.cantidad_productos_pedidos} pedidos</span>}
                          </TableCell>
                          <TableCell className={`text-right tabular-nums ${colorTiempo(o.min_por_producto, estandar(ESTANDAR_POR_PRODUCTO.key))}`} title={o.tiempo_picking != null ? `${o.tiempo_picking} min de picking${o.inicio_picking_at ? " desde el primer producto" : " desde la llegada (sin hora de inicio del picking)"}` : undefined}>
                            {o.min_por_producto ?? "—"}
                          </TableCell>
                        </>
                      )}
                      </Fragment>
                    );
                  })}
                  <TableCell className="text-right font-semibold tabular-nums">{o.tiempo_total ?? "—"}</TableCell>
                  <TableCell className="text-sm">{!o.cancelado && <Calificacion valor={o.calificacion_cliente} comentario={o.comentario_cliente} />}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">Tiempos en minutos, calculados por la base de datos. En un pedido reasignado cada etapa cuenta solo para el chopper que la hizo. Colores según Configuración: verde hasta la meta, amarillo entre la meta y el máximo, rojo por encima del máximo. «Selección de productos» toma el color de «Min / producto», porque depende de cuántos productos tenga el pedido; «Min / producto» mide desde el primer producto confirmado hasta la caja, entre los productos surtidos. «Entrega al cliente» se compara con lo esperado para los km de cada pedido (los minutos fijos solo se usan si el pedido no trae km). La calificación es la del cliente (1 a 5); pasa el mouse para leer el comentario completo. Toca un pedido para editar sus tiempos.</p>
      <PedidoForm abierto={form.abierto} pedidoId={form.id} chopperId={chopperId} onCerrar={() => setForm({ abierto: false, id: null })} />
    </div>
  );
}
