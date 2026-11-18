// Productos de cada pedido en el JSON de Tiempos. Formato propuesto (por pedido):
//   "productos_detalle": [{ "sku": "7591…", "nombre": "Harina PAN 1 kg", "cantidad_pedida": 2, "cantidad_surtida": 0,
//                           "estado": "No encontrado", "reemplazo": "" }]
// También se aceptan otras claves para la lista (productos, items, line_items, products, lineas, articulos) y nombres
// de campo parecidos en inglés (name, qty, quantity, picked, status: not_found…). La base vuelve a normalizar el estado
// con la misma regla (estado_producto) y guarda las líneas en pedido_articulos.

export const ESTADOS_PRODUCTO = ["Encontrado", "No encontrado", "Reemplazado", "Parcial", "Pendiente"] as const;
export type EstadoProducto = (typeof ESTADOS_PRODUCTO)[number];
export type LineaProducto = {
  sku: string; nombre: string; cantidad_pedida: number | null; cantidad_surtida: number | null; estado: EstadoProducto; reemplazo: string;
};

const n = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const CLAVES_LISTA = ["productosdetalle", "detalleproductos", "productos", "items", "lineitems", "products", "lineas", "articulos", "orderitems", "detalle"];
const CAMPOS: Record<keyof Omit<LineaProducto, "estado"> | "estado", string[]> = {
  sku: ["sku", "codigo", "codigoproducto", "code", "productid", "idproducto", "productoid", "barcode", "ean", "upc"],
  nombre: ["nombre", "name", "producto", "productname", "nombreproducto", "descripcion", "description", "title", "titulo"],
  cantidad_pedida: ["cantidadpedida", "cantidad", "qty", "quantity", "qtyordered", "ordered", "pedida", "pedidos", "requested"],
  cantidad_surtida: ["cantidadsurtida", "surtida", "surtidos", "picked", "qtypicked", "pickedqty", "found", "foundqty", "delivered", "cantidadencontrada"],
  estado: ["estado", "status", "state", "resultado", "pickingstatus", "itemstatus"],
  reemplazo: ["reemplazo", "replacement", "substitute", "substitution", "sustituto", "reemplazadopor", "replacedby"],
};

const numero = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v === "string" && v.trim()) { const x = Number(v.replace(",", ".")); return Number.isFinite(x) && x >= 0 ? x : null; }
  return null;
};
const texto = (v: unknown, max: number): string => {
  if (v == null) return "";
  if (typeof v === "object") { const o = v as Record<string, unknown>; return texto(o["nombre"] ?? o["name"] ?? o["sku"] ?? "", max); }
  return String(v).trim().slice(0, max);
};

// Misma regla que estado_producto en la base.
export function estadoProducto(estado: unknown, pedida: number | null, surtida: number | null): EstadoProducto {
  const e = typeof estado === "string" ? estado.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim() : "";
  if (/(pendient|pending|por surtir|en proceso|sin revisar)/.test(e)) return "Pendiente";
  if (/(faltant|no ?encontrad|no surtid|not ?found|notfound|missing|unavailable|no disponible|sin stock|agotad|out ?of ?stock)/.test(e)) return "No encontrado";
  if (/(reemplaz|sustitu|replac|substitut)/.test(e)) return "Reemplazado";
  if (/(parcial|partial|incomplet)/.test(e)) return "Parcial";
  if (/(encontrad|found|picked|surtid|ok|complet)/.test(e)) return "Encontrado";
  if (pedida != null && pedida > 0 && surtida === 0) return "No encontrado";
  if (pedida != null && pedida > 0 && surtida != null && surtida < pedida) return "Parcial";
  return "Encontrado";
}

export function normalizarLinea(o: Record<string, unknown>): LineaProducto | null {
  const porClave = new Map(Object.entries(o).map(([k, v]) => [n(k), v]));
  const campo = (c: keyof typeof CAMPOS) => { for (const k of CAMPOS[c]) if (porClave.has(k)) return porClave.get(k); return undefined; };
  const sku = texto(campo("sku"), 100);
  const nombre = texto(campo("nombre"), 300);
  if (!sku && !nombre) return null;
  const pedida = numero(campo("cantidad_pedida"));
  const surtida = numero(campo("cantidad_surtida"));
  return { sku, nombre, cantidad_pedida: pedida, cantidad_surtida: surtida, estado: estadoProducto(campo("estado"), pedida, surtida), reemplazo: texto(campo("reemplazo"), 300) };
}

const esLista = (v: unknown): v is Record<string, unknown>[] =>
  Array.isArray(v) && v.length > 0 && v.every((x) => x && typeof x === "object" && !Array.isArray(x));

// Lista de productos del pedido (en el primer nivel o dentro de un objeto del primer nivel). null si no trae ninguna:
// así la importación no toca los productos ya guardados de ese pedido.
export function extraerProductos(pedido: Record<string, unknown>): LineaProducto[] | null {
  const buscar = (o: Record<string, unknown>) => {
    for (const clave of CLAVES_LISTA) {
      const k = Object.keys(o).find((x) => n(x) === clave);
      if (k && esLista(o[k])) return o[k] as Record<string, unknown>[];
    }
    return null;
  };
  let lista = buscar(pedido);
  if (!lista) {
    for (const v of Object.values(pedido)) {
      if (v && typeof v === "object" && !Array.isArray(v)) { lista = buscar(v as Record<string, unknown>); if (lista) break; }
    }
  }
  if (!lista) return null;
  const lineas = lista.map(normalizarLinea).filter((l): l is LineaProducto => !!l);
  return lineas.length ? lineas.slice(0, 500) : null;
}

export const noEncontrados = (lineas: LineaProducto[] | null | undefined) => (lineas ?? []).filter((l) => l.estado === "No encontrado").length;
