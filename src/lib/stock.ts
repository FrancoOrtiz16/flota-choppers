import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Producto = Database["public"]["Tables"]["productos"]["Row"];
export type Ubicacion = Database["public"]["Tables"]["stock_ubicaciones"]["Row"];
export type StockChopper = Database["public"]["Views"]["stock_choppers"]["Row"];
export type StockHistorial = Database["public"]["Views"]["stock_historial"]["Row"];
export type StockSede = Database["public"]["Views"]["stock_sede"]["Row"];
export type StockBuffer = Database["public"]["Views"]["stock_buffers"]["Row"];
export type StockConteo = Database["public"]["Tables"]["stock_conteos"]["Row"];

// Tipos de movimiento que se registran a mano. Cada uno dice de qué ubicación sale y a cuál llega
// (mismas reglas que registrar_movimiento_stock en la base). «Saldo inicial», «Ajuste por conteo» y el consumo por pedido
// los genera el sistema.
type Lado = "Sede" | "Punto" | "Buffer" | "Chopper";
export const TIPOS_MOVIMIENTO = [
  {
    valor: "Ingreso de proveedor",
    origen: [],
    destino: ["Sede", "Punto"],
    ayuda: "Llega mercancía del proveedor.",
  },
  {
    valor: "Entrega a chopper",
    origen: ["Sede"],
    destino: ["Chopper"],
    ayuda: "La sede le entrega productos al chopper.",
  },
  {
    valor: "Entrega desde punto",
    origen: ["Punto"],
    destino: ["Chopper"],
    ayuda: "El punto de reposición le entrega productos al chopper.",
  },
  {
    valor: "Devolución",
    origen: ["Chopper"],
    destino: ["Sede", "Punto", "Buffer"],
    ayuda: "El chopper devuelve productos.",
  },
  {
    valor: "Merma",
    origen: ["Sede", "Punto", "Buffer", "Chopper"],
    destino: [],
    ayuda: "Productos perdidos o dañados que salen del inventario.",
  },
  {
    valor: "Traslado",
    origen: ["Sede", "Punto"],
    destino: ["Sede", "Punto"],
    ayuda: "Paso de productos entre la sede y el punto.",
  },
  {
    valor: "Salida de buffer",
    origen: ["Sede"],
    destino: ["Buffer"],
    ayuda: "Soporte sale de la sede con una reserva para repartir en la calle.",
  },
  {
    valor: "Entrega desde buffer",
    origen: ["Buffer"],
    destino: ["Chopper"],
    ayuda: "Soporte le entrega productos de su reserva a un chopper.",
  },
  {
    valor: "Retorno de buffer",
    origen: ["Buffer"],
    destino: ["Sede"],
    ayuda: "Soporte devuelve a la sede lo que le quedó de la reserva.",
  },
  {
    valor: "Ajuste",
    origen: [],
    destino: [],
    ayuda:
      "Corrige un error de registro: suma o resta en una sola ubicación. El motivo es obligatorio.",
  },
] as const satisfies readonly {
  valor: string;
  origen: readonly Lado[];
  destino: readonly Lado[];
  ayuda: string;
}[];
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number]["valor"];

// Umbrales de alerta: buffer de Soporte con saldo sin arqueo y chopper activo sin conteo.
export const HORAS_ARQUEO = 72;
export const DIAS_CONTEO = 15;

export const MOTIVOS_MERMA = [
  "Pérdida",
  "Regalada",
  "Daño accidental",
  "Mal uso",
  "Diferencia de conteo",
] as const;
// Cómo se explica cada motivo al contar (las bolsas que faltan).
export const MOTIVO_MERMA_TEXTO: Record<string, string> = {
  Pérdida: "Las perdió",
  Regalada: "Las regaló",
  "Daño accidental": "Se dañaron (accidente)",
  "Mal uso": "Se dañaron por mal uso",
  "Diferencia de conteo": "No se sabe / error de conteo",
};

export const estadoStockClase: Record<string, string> = {
  OK: "bg-state-activo/15 text-state-activo border-state-activo/30",
  Bajo: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Agotado: "bg-state-error/15 text-state-error border-state-error/30",
  Negativo: "bg-state-error/15 text-state-error border-state-error/30",
  Congelado: "bg-state-retirado/15 text-state-retirado border-state-retirado/30",
};
export const estadoSedeClase: Record<string, string> = {
  OK: "bg-state-activo/15 text-state-activo border-state-activo/30",
  "Bajo mínimo": "bg-state-error/15 text-state-error border-state-error/30",
  "Sobre máximo": "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
};
export const ESTADOS_STOCK = ["OK", "Bajo", "Agotado", "Negativo", "Congelado"] as const;
export const CIUDADES_STOCK = ["Caracas", "Guarenas-Guatire"] as const;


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

export function useUbicaciones() {
  return useQuery({
    queryKey: ["stock", "ubicaciones"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_ubicaciones")
        .select("*")
        .neq("tipo", "Chopper")
        .order("tipo")
        .order("nombre");
      if (error) throw error;
      return data;
    },
  });
}

export function useStock(chopperId?: string) {
  return useQuery({
    queryKey: ["stock", chopperId ?? "todos"],
    queryFn: async () => {
      let q = supabase
        .from("stock_choppers")
        .select("*")
        .order("chopper_nombre")
        .order("producto_nombre");
      if (chopperId) q = q.eq("chopper_id", chopperId);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useBuffers() {
  return useQuery({
    queryKey: ["stock", "buffers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_buffers")
        .select("*")
        .order("nombre")
        .order("producto_nombre");
      if (error) throw error;
      return data;
    },
  });
}

export function useConciliacion() {
  return useQuery({
    queryKey: ["stock", "conciliacion"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_conciliacion")
        .select("*")
        .order("producto_nombre");
      if (error) throw error;
      return data;
    },
  });
}

// Conteos y arqueos, con el nombre de la ubicación. Filtra por ubicación o solo las diferencias en revisión.
export function useConteos(filtro: { ubicacionId?: string; enRevision?: boolean } = {}) {
  return useQuery({
    queryKey: ["stock", "conteos", filtro.ubicacionId ?? "todas", !!filtro.enRevision],
    queryFn: async () => {
      let q = supabase
        .from("stock_conteos")
        .select("*, productos(nombre, unidad), stock_ubicaciones(nombre)")
        .order("fecha", { ascending: false })
        .limit(200);
      if (filtro.ubicacionId) q = q.eq("ubicacion_id", filtro.ubicacionId);
      if (filtro.enRevision) q = q.eq("estado", "Diferencia en revisión");
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useStockSede() {
  return useQuery({
    queryKey: ["stock", "sede"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_sede")
        .select("*")
        .order("producto_nombre");
      if (error) throw error;
      return data;
    },
  });
}

// Ubicación de stock del chopper (se crea sola al darlo de alta).
export function useUbicacionChopper(chopperId: string) {
  return useQuery({
    queryKey: ["stock", "ubicacion", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_ubicaciones")
        .select("*")
        .eq("chopper_id", chopperId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

// sinConsumo deja fuera las líneas virtuales de consumo por pedido (son muchas y taparían el resto).
export function useStockHistorial(
  filtro: { chopperId?: string; limite?: number; sinConsumo?: boolean } = {},
) {
  return useQuery({
    queryKey: [
      "stock",
      "historial",
      filtro.chopperId ?? "todos",
      filtro.limite ?? 500,
      !!filtro.sinConsumo,
    ],
    queryFn: async () => {
      let q = supabase
        .from("stock_historial")
        .select("*")
        .order("fecha", { ascending: false })
        .limit(filtro.limite ?? 500);
      if (filtro.chopperId) q = q.eq("chopper_id", filtro.chopperId);
      if (filtro.sinConsumo) q = q.neq("tipo", "Consumo por pedido");
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function traducirErrorStock(msg: string): string {
  if (msg.includes("productos_codigo_key")) return "Ya existe un producto con ese código.";
  if (msg.includes("productos_bolsas_json_unico"))
    return "Ya hay otro producto marcado como la bolsa del JSON de Tiempos.";
  if (msg.includes("productos_codigo_check"))
    return "El código solo admite mayúsculas, números y guiones.";
  if (msg.includes("productos_sede_rango"))
    return "El máximo de la sede no puede ser menor que el mínimo.";
  if (msg.includes("row-level security") || msg.includes("permission denied"))
    return "No tienes permiso para esta acción.";
  // Mensajes escritos para el usuario en registrar_movimiento_stock y confirmar_deuda_merma.
  if (
    /No hay suficiente|está desactivada|no corresponden|Indica el motivo|Explica el motivo|no está activo|mayor que cero|Define el precio|por qué faltan|no puede ser negativa|Motivo no válido|revisa las diferencias|qué se concluyó|diferencia pendiente|ya tiene deuda|Solo administración|Solo se cobra|No tienes permiso|lo genera el sistema/.test(
      msg,
    )
  )
    return msg.endsWith(".") ? msg : `${msg}.`;
  return "No se pudo guardar. Revisa los datos e intenta de nuevo.";
}

// Alertas de inventario para el Resumen (todas llevan a /stock). Los choppers Congelados no alertan.
export function useAlertasStock() {
  const { data: sede } = useStockSede();
  const { data: stock } = useStock();
  const { data: buffers } = useBuffers();
  const { data: revision } = useConteos({ enRevision: true });
  const { data: conciliacion } = useConciliacion();
  const choppers = (f: (s: StockChopper) => boolean) =>
    new Set((stock ?? []).filter(f).map((s) => s.chopper_id)).size;
  const descuadres = (conciliacion ?? []).filter((c) => Number(c.diferencia) !== 0).length;
  return [
    {
      label: "Productos de la sede bajo mínimo",
      value: (sede ?? []).filter((s) => s.producto_activo && s.estado_sede === "Bajo mínimo")
        .length,
    },
    {
      label: "Choppers con stock bajo o agotado",
      value: choppers((s) => s.estado_stock === "Bajo" || s.estado_stock === "Agotado"),
    },
    { label: "Choppers con stock negativo", value: choppers((s) => s.estado_stock === "Negativo") },
    {
      label: `Choppers sin conteo hace más de ${DIAS_CONTEO} días`,
      value: choppers(
        (s) => s.estado_stock !== "Congelado" && Number(s.dias_sin_conteo) > DIAS_CONTEO,
      ),
    },
    {
      label: `Buffers de Soporte sin arqueo (más de ${HORAS_ARQUEO} h)`,
      value: new Set(
        (buffers ?? [])
          .filter(
            (b) => b.activo && Number(b.saldo) > 0 && Number(b.horas_sin_arqueo) > HORAS_ARQUEO,
          )
          .map((b) => b.ubicacion_id),
      ).size,
    },
    { label: "Diferencias de arqueo en revisión", value: revision?.length ?? 0 },
    ...(descuadres ? [{ label: "Conciliación de stock con diferencias", value: descuadres }] : []),
  ].map((a) => ({ ...a, to: "/stock" as const }));
}
