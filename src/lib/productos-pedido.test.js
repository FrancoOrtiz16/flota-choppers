import { describe, expect, test } from "bun:test";
import { estadoProducto, extraerProductos, noEncontrados } from "./productos-pedido";

describe("Productos del pedido en el JSON de Tiempos", () => {
  test("lee el formato propuesto «productos_detalle»", () => {
    const l = extraerProductos({
      codigo_pedido: "P-1",
      productos_detalle: [
        { sku: "7591", nombre: "Harina PAN 1 kg", cantidad_pedida: 2, cantidad_surtida: 0, estado: "No encontrado" },
        { sku: "7592", nombre: "Leche", cantidad_pedida: 1, cantidad_surtida: 1, estado: "Encontrado" },
      ],
    });
    expect(l).toEqual([
      { sku: "7591", nombre: "Harina PAN 1 kg", cantidad_pedida: 2, cantidad_surtida: 0, estado: "No encontrado", reemplazo: "" },
      { sku: "7592", nombre: "Leche", cantidad_pedida: 1, cantidad_surtida: 1, estado: "Encontrado", reemplazo: "" },
    ]);
    expect(noEncontrados(l)).toBe(1);
  });
  test("acepta nombres en inglés y la lista dentro de otro objeto", () => {
    const l = extraerProductos({ order: { items: [{ name: "Queso", qty: "1", picked: 1, status: "SUBSTITUTED", replacement: { name: "Queso blanco" } }] } });
    expect(l).toEqual([{ sku: "", nombre: "Queso", cantidad_pedida: 1, cantidad_surtida: 1, estado: "Reemplazado", reemplazo: "Queso blanco" }]);
  });
  test("el objeto de totales «productos» no es una lista: el pedido no trae detalle", () => {
    expect(extraerProductos({ productos: { pedidos: 3, surtidos: 3, eliminados: 0 } })).toBeNull();
  });
  test("estado desde el texto o, si no hay, desde las cantidades", () => {
    expect(estadoProducto("not_found", 1, 1)).toBe("No encontrado");
    expect(estadoProducto("faltante", 1, 0)).toBe("No encontrado");
    expect(estadoProducto("Pendiente", 1, null)).toBe("Pendiente");
    expect(estadoProducto("No surtido", null, null)).toBe("No encontrado");
    expect(estadoProducto("Encontrado", 2, 2)).toBe("Encontrado");
    expect(estadoProducto(undefined, 2, 0)).toBe("No encontrado");
    expect(estadoProducto(undefined, 3, 1)).toBe("Parcial");
    expect(estadoProducto("", 1, null)).toBe("Encontrado");
  });
});
