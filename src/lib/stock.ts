import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Producto = Database["public"]["Tables"]["productos"]["Row"];
export type StockChopper = Database["public"]["Views"]["stock_choppers"]["Row"];
export type StockHistorial = Database["public"]["Views"]["stock_historial"]["Row"];

export const TIPOS_MOVIMIENTO = [
  { valor: "Carga", ayuda: "Productos que se le entregan al chopper." },
  { valor: "Devolución", ayuda: "Productos que el chopper devuelve." },
  { valor: "Ajuste", ayuda: "Corrección tras un conteo. Usa negativo para restar." },
] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number]["valor"];

export const estadoStockClase: Record<string, string> = {
  OK: "bg-state-activo/15 text-state-activo border-state-activo/30",
  Bajo: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Negativo: "bg-state-error/15 text-state-error border-state-error/30",
};

export function useProductos() {
  return useQuery({
    queryKey: ["productos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("productos").select("*").order("nombre");
      if (error) throw error;
      return data;
    },
  });
}

export function useStock(chopperId?: string) {
  return useQuery({
    queryKey: ["stock", chopperId ?? "todos"],
    queryFn: async () => {
      let q = supabase.from("stock_choppers").select("*").order("chopper_nombre").order("producto_nombre");
      if (chopperId) q = q.eq("chopper_id", chopperId);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useStockHistorial(chopperId: string) {
  return useQuery({
    queryKey: ["stock", chopperId, "historial"],
    queryFn: async () => {
      const { data, error } = await supabase.from("stock_historial").select("*").eq("chopper_id", chopperId).order("fecha", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
}

export function traducirErrorStock(msg: string): string {
  if (msg.includes("productos_codigo_key")) return "Ya existe un producto con ese código.";
  if (msg.includes("productos_bolsas_json_unico")) return "Ya hay otro producto marcado como la bolsa del JSON de Tiempos.";
  if (msg.includes("productos_codigo_check")) return "El código solo admite mayúsculas, números y guiones.";
  if (msg.includes("stock_mov_ajuste_nota")) return "Explica el motivo del ajuste en la nota.";
  if (msg.includes("stock_mov_anulacion")) return "Indica el motivo de la anulación.";
  if (msg.includes("no está activo")) return "El producto está inactivo.";
  if (msg.includes("Solo se puede anular")) return "Este movimiento ya fue anulado o no se puede modificar.";
  if (msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  return "No se pudo guardar. Revisa los datos e intenta de nuevo.";
}
