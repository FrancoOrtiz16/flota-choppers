// Pedidos en cola del mismo cliente (lotes). La base decide el lote, la posición, la espera por cola, el traslado,
// «Mismo comercio» y qué entrega se evalúa (orders_tiempos); aquí solo se arma la línea de tiempo y el tiempo
// esperado del lote para mostrarlos.

export type PedidoLote = {
  id: string | null;
  codigo_pedido: string | null;
  comercio: string | null;
  lote_id: string | null;
  posicion_en_lote: number | null;
  pedidos_en_lote: number | null;
  creado_at: string | null;
  asignado_at: string | null;
  llegada_comercio_at: string | null;
  inicio_picking_at: string | null;
  ultimo_producto_at: string | null;
  checkout_at: string | null;
  en_camino_at: string | null;
  entregado_at: string | null;
  fin_anterior_at: string | null;
  productos_seleccion: number | null;
  entrega_esperada_min: number | null;
  entrega_evaluada: boolean | null;
  mismo_comercio: boolean | null;
};
export type EstandarLote = { meta_min_por_producto: number; max_min_por_producto: number; meta_caja_min: number; max_caja_min: number };
export type TipoTramo = "cola" | "traslado" | "llegada" | "espera" | "seleccion" | "caja" | "entrega";
export type Tramo = { tipo: TipoTramo; desde: string; hasta: string; minutos: number };

export const NOMBRE_TRAMO: Record<TipoTramo, string> = {
  cola: "Espera por cola", traslado: "Traslado y llegada", llegada: "Llegada al comercio", espera: "Espera para iniciar",
  seleccion: "Selección", caja: "Caja", entrega: "Entrega",
};

export const enLote = (p: Pick<PedidoLote, "pedidos_en_lote" | "lote_id">) => !!p.lote_id && (p.pedidos_en_lote ?? 1) > 1;
export const enCola = (p: Pick<PedidoLote, "pedidos_en_lote" | "lote_id" | "posicion_en_lote">) => enLote(p) && (p.posicion_en_lote ?? 1) >= 2;
export const etiquetaLote = (p: Pick<PedidoLote, "pedidos_en_lote" | "lote_id" | "posicion_en_lote">) =>
  enLote(p) ? `Lote ${p.posicion_en_lote ?? "?"}/${p.pedidos_en_lote}` : null;
// Para el feedback: «pedido 2 de 3 en cola del mismo cliente».
export const textoLote = (p: Pick<PedidoLote, "pedidos_en_lote" | "lote_id" | "posicion_en_lote">) =>
  enLote(p) ? `pedido ${p.posicion_en_lote ?? "?"} de ${p.pedidos_en_lote} en cola del mismo cliente` : null;

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);
const minutos = (a: string, b: string) => Math.round(((ms(b) - ms(a)) / 60_000) * 10) / 10;
function tramo(tipo: TipoTramo, desde: string | null, hasta: string | null): Tramo | null {
  if (!desde || !hasta) return null;
  const m = minutos(desde, hasta);
  return Number.isFinite(m) && m >= 0 ? { tipo, desde, hasta, minutos: m } : null;
}

// Tramos de un pedido con las mismas marcas que la base: en la posición 2 en adelante, la espera por cola va de la
// asignación al fin del pedido anterior y el traslado de ahí al inicio del picking. Sin inicio_picking_at, el inicio es
// la llegada al comercio (picking_at), aproximado; sin último producto, la selección termina en el checkout.
// El fin del anterior (fin_anterior_at) lo da la base: su en_camino_at, o si falta, último producto + caja.
// En un lote la entrega solo se dibuja en el pedido evaluado, desde la salida de la última tienda (salidaLote).
export function tramosPedido(p: PedidoLote, salidaLote?: string | null): Tramo[] {
  const finSel = p.ultimo_producto_at ?? p.checkout_at;
  const inicioSel = p.inicio_picking_at ?? p.llegada_comercio_at;
  const inicio = enCola(p) ? [tramo("cola", p.asignado_at, p.fin_anterior_at), tramo("traslado", p.fin_anterior_at, inicioSel)]
    : [tramo("llegada", p.asignado_at, p.llegada_comercio_at), tramo("espera", p.llegada_comercio_at, p.inicio_picking_at)];
  const entrega = !enLote(p) ? tramo("entrega", p.en_camino_at, p.entregado_at)
    : p.entrega_evaluada ? tramo("entrega", salidaLote ?? p.en_camino_at, p.entregado_at) : null;
  return [...inicio, tramo("seleccion", inicioSel, finSel), tramo("caja", finSel, p.en_camino_at), entrega]
    .filter((t): t is Tramo => !!t && t.minutos > 0);
}
// Salida de la última tienda del lote: el en_camino_at más tardío.
export const salidaDelLote = (pedidos: Pick<PedidoLote, "en_camino_at">[]) =>
  pedidos.map((p) => p.en_camino_at).filter((x): x is string => !!x).sort((a, b) => ms(a) - ms(b)).at(-1) ?? null;
// Marcas aproximadas (≈): traslado y selección sin inicio del picking, o selección sin último producto.
export const trasladoAproximado = (p: PedidoLote) => enCola(p) && !p.inicio_picking_at && !!p.llegada_comercio_at;
export const seleccionAproximada = (p: PedidoLote) => (!p.inicio_picking_at && !!p.llegada_comercio_at) || (enLote(p) && !p.ultimo_producto_at && !!p.checkout_at);

export const ordenarLote = <T extends PedidoLote>(pedidos: T[]) =>
  [...pedidos].sort((a, b) => (a.posicion_en_lote ?? 99) - (b.posicion_en_lote ?? 99) || (a.codigo_pedido ?? "").localeCompare(b.codigo_pedido ?? ""));

export type ResumenLote = {
  totalClienteMin: number | null; realMin: number | null; esperadoMin: number | null; maximoMin: number | null;
  estado: "verde" | "ambar" | "rojo" | null; comercios: number; productos: number;
};
// Tiempo total para el cliente: del creado del primer pedido al entregado del último.
// Tiempo esperado del lote: selección esperada de todos los productos + una caja por comercio distinto + una entrega
// según la distancia (la del pedido cuya entrega se evalúa). El máximo usa los máximos vigentes y la entrega máxima.
// Se compara con el tiempo real del lote, desde el inicio del picking del primer pedido hasta la última entrega:
// verde si queda por debajo de lo esperado, ámbar hasta el máximo y rojo si lo supera.
export function resumenLote(pedidos: PedidoLote[], estandar: EstandarLote | null, entregaMaxima: number | null): ResumenLote {
  const creados = pedidos.map((p) => ms(p.creado_at)).filter(Number.isFinite);
  const inicios = pedidos.map((p) => ms(p.inicio_picking_at ?? p.llegada_comercio_at)).filter(Number.isFinite);
  const entregas = pedidos.map((p) => ms(p.entregado_at)).filter(Number.isFinite);
  const ultima = entregas.length ? Math.max(...entregas) : NaN;
  const redondo = (v: number) => Math.round(v * 10) / 10;
  const totalClienteMin = creados.length && Number.isFinite(ultima) ? redondo((ultima - Math.min(...creados)) / 60_000) : null;
  const realMin = inicios.length && Number.isFinite(ultima) ? redondo((ultima - Math.min(...inicios)) / 60_000) : null;
  const comercios = new Set(pedidos.map((p) => (p.comercio ?? "").trim().toLowerCase()).filter(Boolean)).size;
  const productos = pedidos.reduce((s, p) => s + (p.productos_seleccion ?? 0), 0);
  const evaluada = pedidos.find((p) => p.entrega_evaluada && p.entrega_esperada_min != null);
  const entregaEsperada = evaluada?.entrega_esperada_min ?? null;
  if (!estandar || entregaEsperada == null) return { totalClienteMin, realMin, esperadoMin: null, maximoMin: null, estado: null, comercios, productos };
  const esperadoMin = redondo(productos * estandar.meta_min_por_producto + comercios * estandar.meta_caja_min + entregaEsperada);
  const maximoMin = redondo(productos * estandar.max_min_por_producto + comercios * estandar.max_caja_min + (entregaMaxima ?? entregaEsperada));
  const estado = realMin == null ? null : realMin <= esperadoMin ? "verde" : realMin <= maximoMin ? "ambar" : "rojo";
  return { totalClienteMin, realMin, esperadoMin, maximoMin, estado, comercios, productos };
}

// Pedidos por hora: un lote cuenta de su primera asignación a su última entrega (la base lo suma en lotes_chopper_*).
export function pedidosPorHora(pedidos: number, horas: number) {
  return horas > 0 ? Math.round((pedidos / horas) * 100) / 100 : null;
}
