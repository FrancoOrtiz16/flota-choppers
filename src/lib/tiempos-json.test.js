import { describe, expect, test } from "bun:test";
import { clavesDisponibles, convertir, proponerMapeo } from "./tiempos-json";

const leer = (pedidos) => {
  const registros = pedidos.map((plano, indice) => ({ plano, indice }));
  return convertir(registros, proponerMapeo(clavesDisponibles(registros)));
};

describe("Importación de pedidos", () => {
  test("guarda la hora programada y reconoce estado_origen", () => {
    const [f] = leer([{ codigo_pedido: "P-1", estado_origen: "completed", programado_para: "2026-11-04T12:00:00-04:00", entregado_at: "2026-11-04T12:10:00-04:00" }]);
    expect(f.pedido.programado_para).toBe("2026-11-04T16:00:00.000Z");
    expect(f.pedido.tipo_programacion).toBe("programmed");
    expect(f.pedido.estado).toBe("completed");
  });
  test("advierte surtidos > pedidos y selección sin inicio del picking", () => {
    const [f] = leer([{ codigo_pedido: "P-2", comercio: "C", picking_at: "2026-11-04T10:00:00-04:00", checkout_at: "2026-11-04T10:20:00-04:00", cantidad_productos_pedidos: 3, cantidad_productos_surtidos: 5 }]);
    expect(f.avisos.some((a) => a.startsWith("Surtidos (5) > pedidos (3)"))).toBe(true);
    expect(f.avisos.some((a) => a.includes("Inició el picking"))).toBe(true);
  });
  test("un campo que no viene queda vacío (la base conserva lo que había)", () => {
    const [f] = leer([{ codigo_pedido: "P-3", comercio: "C" }]);
    expect(f.pedido.programado_para).toBeNull();
    expect(f.pedido.ultimo_producto_at).toBeNull();
  });
});
