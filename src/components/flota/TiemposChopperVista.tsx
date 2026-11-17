import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Timer } from "lucide-react";
import { estandarVigente } from "@/lib/feedback";
import type { DatosTiempos, PedidoTiempos } from "@/lib/tiempos-chopper";
import { COLOR_PUNTUALIDAD, ESTANDAR_POR_PRODUCTO, STAGES, average, colorEntrega, colorEntregaDistancia, colorSeleccion, colorTiempo, isoToday } from "@/lib/operaciones";
import { diaCaracas, formatFechaHora, formatHoraExacta, mesCaracas, nombreMes } from "@/lib/format";
import { EstadoVacio } from "@/components/EstadoVacio";
import { etapaDeColumna } from "@/lib/tardanzas";
import { enLote, etiquetaLote } from "@/lib/lotes";
import { Calificacion, colorCalificacion } from "@/components/pedidos/Calificacion";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const TODOS = "todos";

// Tarjetas del mes, resumen por mes y detalle por pedido. Sin onAbrirPedido (enlace del chopper) es solo lectura.
// justificadas (solo en el perfil): etapas justificadas por pedido, para la cifra «Sin justificadas» de cada etapa.
export function TiemposChopperVista({ datos, vehiculo, acciones, onAbrirPedido, vacio, justificadas }: {
  datos: DatosTiempos;
  vehiculo: string | null;
  acciones?: ReactNode;
  onAbrirPedido?: (id: string) => void;
  vacio?: ReactNode;
  justificadas?: Record<string, string[]> | undefined;
}) {
  const { pedidos, soltados, standards, modelo, estandares } = datos;
  const tipoVehiculo = vehiculo === "Carro" ? "Carro" : "Moto";
  const margen = modelo.find((m) => m.vehiculo === tipoVehiculo)?.margen;
  // Llegada, caja y minuto por producto salen de los estándares con vigencia (Configuración → Estándares de tiempo).
  const vigente = estandarVigente(estandares, isoToday());
  const estandar = (etapa: string) => {
    if (vigente && etapa === "llegada_comercio") return { meta_min: vigente.meta_llegada_min, maximo_min: vigente.max_llegada_min };
    if (vigente && etapa === "caja_pago") return { meta_min: vigente.meta_caja_min, maximo_min: vigente.max_caja_min };
    if (vigente && etapa === ESTANDAR_POR_PRODUCTO.key) return { meta_min: vigente.meta_min_por_producto, maximo_min: vigente.max_min_por_producto };
    return standards.find((s) => s.etapa === etapa && s.vehiculo === tipoVehiculo);
  };

  // Pedidos agrupados por mes de creación (hora de Caracas), del más reciente al más antiguo.
  const actual = diaCaracas(new Date().toISOString()).slice(0, 7);
  const porMes = useMemo(() => {
    const grupos = new Map<string, PedidoTiempos[]>();
    for (const o of pedidos) {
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
  // Programados con hora pedida: cuántos llegaron a tiempo (límites en Configuración).
  const conHora = validos.filter((o) => o.estado_puntualidad);
  const puntuales = conHora.filter((o) => o.estado_puntualidad === "A tiempo").length;
  const soltadosMes = soltados.filter((fecha) => mes === TODOS || (fecha ? mesCaracas(fecha) : "sin-fecha") === mes).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={mes} onValueChange={elegirMes}>
          <SelectTrigger className="w-auto min-w-56 gap-2" aria-label="Mes"><SelectValue /></SelectTrigger>
          <SelectContent>
            {opcionesMes.map((m) => <SelectItem key={m} value={m}>{nombreMes(m)}{m === actual ? " (mes actual)" : ""}</SelectItem>)}
            <SelectItem value={TODOS}>Todos los meses</SelectItem>
          </SelectContent>
        </Select>
        {mes !== actual && <button type="button" className="text-sm text-primary hover:underline" onClick={() => elegirMes(actual)}>Volver al mes actual</button>}
        {/* Las acciones van en la fila del mes: junto a las tarjetas las apretaban y partían los valores. */}
        {acciones && <div className="flex flex-wrap gap-2 sm:ml-auto">{acciones}</div>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-9">
        <Card className="p-3"><p className="text-xs text-muted-foreground">Entregados · {mes === TODOS ? "todos los meses" : nombreMes(mes).toLowerCase()}</p><p className="metric-value text-xl">{validos.filter((o) => o.entregado_at).length}</p></Card>
        {STAGES.map((s) => {
          const porDistancia = s.key === "entrega_cliente" && entregaReal != null && entregaEsperada != null;
          const v = porDistancia ? entregaReal : average(validos.map((o) => o[s.key]));
          const etapa = etapaDeColumna(s.key);
          const sinJust = justificadas && etapa ? average((porDistancia ? evaluadas : validos).filter((o) => !justificadas[o.id ?? ""]?.includes(etapa)).map((o) => o[s.key])) : undefined;
          const color = porDistancia ? colorEntregaDistancia(entregaReal, entregaEsperada, margen)
            : s.key === "seleccion_productos" ? colorSeleccion(porProducto, v, estandar(ESTANDAR_POR_PRODUCTO.key), estandar(s.key))
            : colorTiempo(v, estandar(s.key));
          return (
            <Card key={s.key} className="p-3">
              <p className="text-xs text-muted-foreground">{s.name}</p>
              <p className={`metric-value text-xl ${color}`}>{v == null ? "—" : `${v.toFixed(1)} min`}</p>
              {sinJust !== undefined && <p className="text-xs text-muted-foreground" title="Sin los pedidos con esta etapa justificada">Sin justificadas: {sinJust == null ? "—" : `${sinJust.toFixed(1)} min`}</p>}
              {s.key === "seleccion_productos" && porProducto != null && <p className="text-xs text-muted-foreground">{productosProm?.toFixed(0)} prod. prom. · {porProducto.toFixed(2)} min/prod.</p>}
              {porDistancia && <p className="text-xs text-muted-foreground">esp. {entregaEsperada.toFixed(1)} · {kmProm?.toFixed(1)} km prom.</p>}
              {porDistancia && <p className={`text-xs ${conRetraso ? "text-state-error" : "text-muted-foreground"}`}>{conRetraso} de {evaluadas.length} con retraso</p>}
            </Card>
          );
        })}
        <Card className="p-3" title="Pedidos que se reasignaron a otro chopper. No entran en los tiempos."><p className="text-xs text-muted-foreground">Reasignados a otro</p><p className="metric-value text-xl">{soltadosMes}</p></Card>
        <Card className="p-3"><p className="text-xs text-muted-foreground">Tiempo por producto</p><p className={`metric-value text-xl ${colorTiempo(porProducto, estandar(ESTANDAR_POR_PRODUCTO.key))}`}>{porProducto == null ? "—" : `${porProducto.toFixed(2)} min`}</p></Card>
        {conHora.length > 0 && <Card className="p-3" title="Programados entregados hasta el límite «a tiempo» de Configuración"><p className="text-xs text-muted-foreground">Programados a tiempo</p><p className={`metric-value text-xl ${puntuales === conHora.length ? "text-state-activo" : ""}`}>{Math.round((puntuales / conHora.length) * 100)} %</p><p className="text-xs text-muted-foreground">{puntuales} de {conHora.length} con hora pedida</p></Card>}
        <Card className="p-3"><p className="text-xs text-muted-foreground">Calificación de clientes</p><p className={`metric-value text-xl ${colorCalificacion(calificacionProm)}`}>{calificacionProm == null ? "—" : `${calificacionProm.toFixed(1)} / 5`}</p><p className="text-xs text-muted-foreground">{calificadas.length} de {validos.filter((o) => o.entregado_at).length} calificados</p></Card>
      </div>

      {!pedidos.length ? (
        vacio ?? <Card><EstadoVacio icono={Timer} titulo="Sin pedidos registrados" descripcion="Todavía no hay pedidos con tiempos." /></Card>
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
                <TableRow key={o.id} className={onAbrirPedido ? "cursor-pointer" : undefined} onClick={onAbrirPedido && o.id ? () => onAbrirPedido(o.id!) : undefined}>
                  <TableCell className="font-mono font-semibold">{o.codigo_pedido}{etiquetaLote(o) && <span className="ml-2 whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 font-sans text-xs font-semibold" title="Pedidos en cola del mismo cliente">{etiquetaLote(o)}</span>}<p className="font-sans text-xs font-normal text-muted-foreground">{o.comercio}{o.tipo_programacion === "programmed" && " · Programado"}{o.estado_puntualidad && <span className={COLOR_PUNTUALIDAD[o.estado_puntualidad]} title={`Pedido para ${formatFechaHora(o.programado_para)}`}> · {o.estado_puntualidad} ({(o.puntualidad_min ?? 0) > 0 ? "+" : ""}{o.puntualidad_min} min)</span>}{o.reasignado && <span title="Lo recibió de otro chopper: no le cuenta como reasignación; sus etapas se miden desde que lo recibió"> · Pedido reasignado</span>}{o.cancelado && <span className="text-destructive"> · Cancelado</span>}</p></TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(o.creado_at)}</TableCell>
                  {STAGES.map((s) => {
                    const v = o[s.key];
                    const dist = s.key === "entrega_cliente" ? o.estado_entrega : null;
                    // Lotes: la entrega solo se evalúa en el último pedido entregado; en el mismo comercio no hay traslado.
                    const nota = s.key === "entrega_cliente" && enLote(o) && o.entrega_evaluada === false ? ["Entrega en lote", "La entrega del lote se evalúa una sola vez, en el último pedido entregado, desde la salida de la última tienda"]
                      : s.key === "llegada_comercio" && o.mismo_comercio && v == null ? ["Mismo comercio", "El pedido anterior del lote fue en el mismo comercio: el traslado no se evalúa"] : null;
                    const aprox = v != null && ((s.key === "llegada_comercio" && !!o.traslado_estimado) || (s.key === "seleccion_productos" && (!!o.seleccion_estimada || !!o.fin_seleccion_estimado)));
                    return (
                      <Fragment key={s.key}>
                      {s.key === "seleccion_productos" && (
                        <TableCell className="whitespace-nowrap text-right tabular-nums text-sm" title="Hora en que se confirmó el primer producto">
                          {o.inicio_picking_at || !o.picking_at ? formatHoraExacta(o.inicio_picking_at)
                            : <span title="Sin hora del primer producto: se usa la llegada al comercio (aproximado)">≈ {formatHoraExacta(o.picking_at)}</span>}
                          {o.espera_inicio_picking != null && <span className="block text-xs text-muted-foreground">+{o.espera_inicio_picking} min tras llegar</span>}
                        </TableCell>
                      )}
                      <TableCell title={dist ? `${dist}: esperado ${o.entrega_esperada} min para ${o.distancia_km} km` : s.key === "seleccion_productos" && o.min_por_producto != null ? `${o.productos_recogidos} productos · ${o.min_por_producto} min por producto` : undefined} className={`text-right tabular-nums ${dist ? (colorEntrega[dist] ?? "") : s.key === "seleccion_productos" ? colorSeleccion(o.min_por_producto, v, estandar(ESTANDAR_POR_PRODUCTO.key), estandar(s.key)) : colorTiempo(v, estandar(s.key))}`}>
                        {nota ? <span className="text-xs font-normal text-muted-foreground" title={nota[1]}>{nota[0]}</span>
                          : aprox ? <span title={s.key === "llegada_comercio" ? "Traslado aproximado: sin hora del primer producto, llega hasta la llegada al comercio" : "Selección aproximada: sin hora del primer producto se mide desde la llegada al comercio, y sin último producto hasta el checkout"}>≈ {v}</span>
                          : v ?? "—"}
                        {s.key === "espera_asignacion" && o.espera_cola_min != null && <span className="block text-xs font-normal text-muted-foreground" title="Espera mientras surtía el pedido anterior del mismo cliente: no es tardanza">cola {o.espera_cola_min} min</span>}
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
    </div>
  );
}
