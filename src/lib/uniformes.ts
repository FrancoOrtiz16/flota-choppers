import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Proveedor = Database["public"]["Tables"]["proveedores_uniformes"]["Row"];
export type ContactoProveedor = Database["public"]["Tables"]["proveedor_contactos"]["Row"];
export type UniformeStock = Database["public"]["Views"]["uniformes_stock"]["Row"];

export const PRENDAS = ["Camisa", "Chaqueta", "Bolso"] as const;
export type Prenda = (typeof PRENDAS)[number];
export const TALLAS = ["XS", "S", "M", "L", "XL", "XXL", "Única"] as const;
export type Talla = (typeof TALLAS)[number];
// El bolso es de talla única.
export const tallasDe = (prenda: Prenda): readonly Talla[] => (prenda === "Bolso" ? ["Única"] : TALLAS);
export const pluralPrenda: Record<Prenda, string> = { Camisa: "Camisas", Chaqueta: "Chaquetas", Bolso: "Bolsos" };
export const tallaTexto = (t: string | null) => (t === "Única" ? "Talla única" : (t ?? "—"));

export const TIPOS_MOVIMIENTO_UNIFORME = [
  { valor: "Ingreso", ayuda: "Prendas que llegan a la sede (compra al proveedor)." },
  { valor: "Entrega", ayuda: "Prendas que salen de la sede hacia un chopper o una persona del personal administrativo." },
  { valor: "Ajuste", ayuda: "Corrección tras un conteo. Usa negativo para restar." },
] as const;
export type TipoMovimientoUniforme = (typeof TIPOS_MOVIMIENTO_UNIFORME)[number]["valor"];

// Lo que puede fabricar un proveedor. Los bolsos tienen stock en la sede (talla única); su deuda vive en Cobranza.
export const PRODUCTOS_PROVEEDOR = [
  { valor: "Camisa", plural: "Camisas", campo: "precio_camisa" },
  { valor: "Chaqueta", plural: "Chaquetas", campo: "precio_chaqueta" },
  { valor: "Bolso", plural: "Bolsos", campo: "precio_bolso" },
] as const;
export type ProductoProveedor = (typeof PRODUCTOS_PROVEEDOR)[number]["valor"];

export const MEDIOS_CONTACTO = ["WhatsApp", "Llamada", "Correo", "Visita", "Otro"] as const;

export const estadoUniformeClase: Record<string, string> = {
  OK: "bg-state-activo/15 text-state-activo border-state-activo/30",
  Bajo: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Agotado: "bg-state-error/15 text-state-error border-state-error/30",
};

export function useUniformesStock() {
  return useQuery({
    queryKey: ["uniformes", "stock"],
    queryFn: async () => {
      const { data, error } = await supabase.from("uniformes_stock").select("*").order("prenda").order("orden");
      if (error) throw error;
      return data;
    },
  });
}

export function useUniformesMovimientos() {
  return useQuery({
    queryKey: ["uniformes", "movimientos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("uniforme_movimientos")
        .select("*, proveedor:proveedores_uniformes(nombre), chopper:choppers(nombre, codigo)")
        .order("fecha", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data;
    },
  });
}
export type MovimientoUniforme = NonNullable<ReturnType<typeof useUniformesMovimientos>["data"]>[number];

export function useProveedores() {
  return useQuery({
    queryKey: ["uniformes", "proveedores"],
    queryFn: async () => {
      const { data, error } = await supabase.from("proveedores_uniformes").select("*").order("activo", { ascending: false }).order("nombre");
      if (error) throw error;
      return data;
    },
  });
}

export function useContactosProveedor(proveedorId: string | null) {
  return useQuery({
    queryKey: ["uniformes", "contactos", proveedorId],
    enabled: !!proveedorId,
    queryFn: async () => {
      const { data, error } = await supabase.from("proveedor_contactos").select("*").eq("proveedor_id", proveedorId!).order("fecha", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useChoppersActivos() {
  return useQuery({
    queryKey: ["choppers", "activos-lista"],
    queryFn: async () => {
      const { data, error } = await supabase.from("choppers").select("id, nombre, codigo").neq("estado", "Retirado").order("nombre");
      if (error) throw error;
      return data;
    },
  });
}

export function traducirErrorUniformes(msg: string): string {
  if (msg.includes("Stock insuficiente")) return msg.replace(/^.*Stock insuficiente/, "Stock insuficiente") + ".";
  if (msg.includes("unif_mov_ajuste_nota")) return "Explica el motivo del ajuste en la nota.";
  if (msg.includes("unif_mov_anulacion")) return "Indica el motivo de la anulación.";
  if (msg.includes("Solo se puede anular")) return "Este movimiento ya fue anulado o no se puede modificar.";
  if (msg.includes("Indica a quién se entrega")) return "Indica a quién se entrega: un chopper o una persona del personal.";
  if (msg.includes("uniforme_movimientos_personal_check")) return "Escribe el nombre de quien recibe la entrega (máximo 120 caracteres).";
  if (msg.includes("proveedores_unif_productos")) return "Marca al menos un producto que fabrique.";
  if (msg.includes("proveedores_uniformes_nombre_check")) return "Escribe el nombre del proveedor.";
  if (msg.includes("proveedor_contactos_resumen_check")) return "Describe brevemente el contacto.";
  if (msg.includes("uniforme_minimos_minimo_check")) return "El mínimo no puede ser negativo.";
  if (msg.includes("pedido_minimo")) return "El pedido mínimo debe ser mayor que cero.";
  if (msg.includes("precio") || msg.includes("costo")) return "Los precios no pueden ser negativos.";
  if (msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  return "No se pudo guardar. Revisa los datos e intenta de nuevo.";
}
