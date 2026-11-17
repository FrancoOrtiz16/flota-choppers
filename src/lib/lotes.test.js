import { describe, expect, test } from "bun:test";
import { etiquetaLote, pedidosPorHora, resumenLote, salidaDelLote, seleccionAproximada, textoLote, trasladoAproximado, tramosPedido } from "./lotes";

const base = { id: "x", comercio: "A", lote_id: "P1", pedidos_en_lote: 3, entrega_evaluada: false, mismo_comercio: false, entrega_esperada_min: null, productos_seleccion: 3, checkout_at: null, fin_anterior_at: null };
const t = (hm) => `2026-11-16T${hm}:00-04:00`;
const p1 = { ...base, codigo_pedido: "P1", posicion_en_lote: 1, creado_at: t("10:00"), asignado_at: t("10:02"), llegada_comercio_at: t("10:10"), inicio_picking_at: t("10:11"), ultimo_producto_at: t("10:20"), en_camino_at: t("10:50"), entregado_at: t("11:05") };
const p2 = { ...base, codigo_pedido: "P2", posicion_en_lote: 2, creado_at: t("10:05"), asignado_at: t("10:06"), llegada_comercio_at: t("10:06"), inicio_picking_at: t("10:27"), ultimo_producto_at: t("10:35"), fin_anterior_at: t("10:25"), en_camino_at: t("10:50"), entregado_at: t("11:00") };
const p3 = { ...base, codigo_pedido: "P3", comercio: "B", posicion_en_lote: 3, creado_at: t("10:08"), asignado_at: t("10:09"), llegada_comercio_at: t("10:09"), inicio_picking_at: t("10:45"), ultimo_producto_at: t("10:48"), fin_anterior_at: t("10:38"), en_camino_at: t("10:50"), entregado_at: t("11:10"), entrega_evaluada: true, entrega_esperada_min: 12 };
const estandar = { meta_min_por_producto: 2, max_min_por_producto: 3, meta_caja_min: 10, max_caja_min: 15 };

describe("Pedidos en cola del mismo cliente", () => {
  test("etiqueta «Lote 2/3» y texto del feedback solo para pedidos en lote", () => {
    expect(etiquetaLote(p2)).toBe("Lote 2/3");
    expect(textoLote(p2)).toBe("pedido 2 de 3 en cola del mismo cliente");
    expect(etiquetaLote({ lote_id: null, pedidos_en_lote: 1, posicion_en_lote: null })).toBeNull();
  });
  test("desde el pedido 2, la espera por cola va de la asignación al fin del anterior y el traslado hasta el inicio real del picking", () => {
    const tramos = tramosPedido(p2);
    expect(tramos.find((x) => x.tipo === "cola")?.minutos).toBe(19);
    expect(tramos.find((x) => x.tipo === "traslado")?.minutos).toBe(2);
    expect(tramos.some((x) => x.tipo === "llegada")).toBe(false);
    expect(tramos.find((x) => x.tipo === "seleccion")?.minutos).toBe(8);
  });
  test("el pedido 1 sigue con llegada y espera como siempre", () => {
    const tramos = tramosPedido(p1);
    expect(tramos.find((x) => x.tipo === "llegada")?.minutos).toBe(8);
    expect(tramos.some((x) => x.tipo === "cola")).toBe(false);
  });
  test("tiempo esperado del lote: selección esperada de todos los productos + una caja por comercio + una entrega", () => {
    const r = resumenLote([p1, p2, p3], estandar, 18);
    // 9 productos × 2 + 2 comercios × 10 + 12 de entrega = 50; máximo 9 × 3 + 2 × 15 + 18 = 75.
    expect(r.esperadoMin).toBe(50);
    expect(r.maximoMin).toBe(75);
    expect(r.totalClienteMin).toBe(70);
    // Real: 10:11 → 11:10 = 59 min, entre lo esperado y el máximo.
    expect(r.realMin).toBe(59);
    expect(r.estado).toBe("ambar");
  });
  test("verde por debajo de lo esperado y rojo sobre el máximo", () => {
    expect(resumenLote([p1, p2, p3], { ...estandar, meta_min_por_producto: 3 }, 18).estado).toBe("verde");
    expect(resumenLote([p1, p2, p3], { meta_min_por_producto: 1, max_min_por_producto: 1, meta_caja_min: 5, max_caja_min: 5 }, 12).estado).toBe("rojo");
  });
  test("la entrega del lote se mide desde la salida de la última tienda hasta la última entrega", () => {
    const s = (hms) => `2026-11-16T${hms}-04:00`;
    const a = { ...base, codigo_pedido: "ME-347001-00653", posicion_en_lote: 1, en_camino_at: s("13:46:41"), entregado_at: s("15:50:00") };
    const b = { ...base, codigo_pedido: "ME-227001-00095", posicion_en_lote: 2, en_camino_at: s("15:29:27"), entregado_at: s("16:02:08"), entrega_evaluada: true };
    const salida = salidaDelLote([a, b]);
    expect(salida).toBe(s("15:29:27"));
    expect(tramosPedido(b, salida).find((x) => x.tipo === "entrega")?.minutos).toBe(32.7);
    // El pedido que no se evalúa no dibuja su propia entrega.
    expect(tramosPedido(a, salida).some((x) => x.tipo === "entrega")).toBe(false);
  });
  test("sin inicio del picking, el traslado y la selección usan la llegada al comercio (≈); sin último producto, hasta el checkout", () => {
    const s = (hms) => `2026-11-16T${hms}-04:00`;
    const p = { ...base, codigo_pedido: "ME-463001-00073", posicion_en_lote: 2, asignado_at: s("13:30:00"), fin_anterior_at: s("13:46:40"),
      llegada_comercio_at: s("13:51:38"), inicio_picking_at: null, ultimo_producto_at: null, checkout_at: s("14:55:03"), en_camino_at: s("15:00:00"), entregado_at: s("15:20:00") };
    const tramos = tramosPedido(p);
    expect(tramos.find((x) => x.tipo === "traslado")).toMatchObject({ desde: s("13:46:40"), hasta: s("13:51:38"), minutos: 5 });
    expect(tramos.find((x) => x.tipo === "seleccion")).toMatchObject({ desde: s("13:51:38"), hasta: s("14:55:03") });
    expect(trasladoAproximado(p)).toBe(true);
    expect(seleccionAproximada(p)).toBe(true);
    expect(trasladoAproximado(p2)).toBe(false);
    expect(seleccionAproximada(p2)).toBe(false);
  });
  test("pedidos por hora", () => {
    expect(pedidosPorHora(3, 1.5)).toBe(2);
    expect(pedidosPorHora(3, 0)).toBeNull();
  });
});
