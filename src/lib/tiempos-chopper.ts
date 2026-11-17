import type { Database } from "@/integrations/supabase/types";
import type { Estandar } from "@/lib/feedback";

// Columnas de orders_tiempos que muestra la vista: el perfil del chopper y su enlace público piden las mismas (sin pedidos de prueba).
export const COLUMNAS_TIEMPOS = "id, codigo_pedido, comercio, tipo_programacion, reasignado, cancelado, creado_at, created_at, entregado_at, espera_asignacion, llegada_comercio, seleccion_productos, caja_pago, entrega_cliente, inicio_picking_at, espera_inicio_picking, productos_recogidos, cantidad_productos_pedidos, cantidad_productos_surtidos, min_por_producto, tiempo_picking, tiempo_total, calificacion_cliente, comentario_cliente, estado_entrega, entrega_esperada, distancia_km, programado_para, puntualidad_min, estado_puntualidad, picking_at, lote_id, posicion_en_lote, pedidos_en_lote, espera_cola_min, mismo_comercio, entrega_evaluada, seleccion_estimada, traslado_estimado, fin_seleccion_estimado";
type FilaTiempos = Database["public"]["Views"]["orders_tiempos"]["Row"];
export type PedidoTiempos = Pick<FilaTiempos, "id" | "codigo_pedido" | "comercio" | "tipo_programacion" | "reasignado" | "cancelado" | "creado_at" | "created_at" | "entregado_at"
  | "espera_asignacion" | "llegada_comercio" | "seleccion_productos" | "caja_pago" | "entrega_cliente" | "inicio_picking_at" | "espera_inicio_picking" | "productos_recogidos"
  | "cantidad_productos_pedidos" | "cantidad_productos_surtidos" | "min_por_producto" | "tiempo_picking" | "tiempo_total" | "calificacion_cliente" | "comentario_cliente"
  | "estado_entrega" | "entrega_esperada" | "distancia_km" | "programado_para" | "puntualidad_min" | "estado_puntualidad"
  | "picking_at" | "lote_id" | "posicion_en_lote" | "pedidos_en_lote" | "espera_cola_min" | "mismo_comercio" | "entrega_evaluada" | "seleccion_estimada" | "traslado_estimado" | "fin_seleccion_estimado">;
export type EstandarEtapa = Pick<Database["public"]["Tables"]["time_standards"]["Row"], "etapa" | "vehiculo" | "meta_min" | "maximo_min">;
export type ModeloEntrega = Pick<Database["public"]["Views"]["modelo_entrega"]["Row"], "vehiculo" | "margen">;

export type DatosTiempos = {
  pedidos: PedidoTiempos[];
  // Fecha de creación de los pedidos que tuvo y pasaron a otro chopper (no cuentan en sus tiempos).
  soltados: (string | null)[];
  standards: EstandarEtapa[];
  modelo: ModeloEntrega[];
  estandares: Estandar[];
};
