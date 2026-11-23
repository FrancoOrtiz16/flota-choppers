// Enlace público de tiempos del chopper (/mis-tiempos/<token>). Solo servidor: usa service_role, así que
// valida el token y devuelve únicamente los pedidos de ese chopper, con las columnas que muestra la vista.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { COLUMNAS_TIEMPOS, type DatosTiempos } from "@/lib/tiempos-chopper";

const NO_VALIDO = "Este enlace no es válido o fue reemplazado. Pide uno nuevo a Soporte Choppi.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TiemposPublicos = DatosTiempos & { nombre: string; codigo: string; vehiculo: string | null };

export async function obtenerTiempos(token: string): Promise<TiemposPublicos> {
  if (!UUID.test(token)) throw new Error(NO_VALIDO);
  const { data: c, error } = await supabaseAdmin.from("choppers").select("id, nombre, codigo, vehiculo, estado").eq("token_tiempos", token).maybeSingle();
  if (error) throw new Error("No se pudo abrir el enlace. Intenta de nuevo en unos minutos.");
  if (!c) throw new Error(NO_VALIDO);
  if (c.estado === "Retirado") throw new Error("Este enlace ya no está activo.");

  const [pedidos, soltados, standards, modelo, estandares] = await Promise.all([
    supabaseAdmin.from("orders_tiempos").select(COLUMNAS_TIEMPOS).eq("chopper_id", c.id).eq("es_prueba", false).order("creado_at", { ascending: false, nullsFirst: false }).limit(5000),
    supabaseAdmin.from("pedido_asignaciones").select("orders(creado_at, created_at)").eq("chopper_id", c.id).eq("actual", false),
    supabaseAdmin.from("time_standards").select("etapa, vehiculo, meta_min, maximo_min"),
    supabaseAdmin.from("modelo_entrega").select("vehiculo, margen"),
    supabaseAdmin.from("estandares_tiempo").select("*").order("vigente_desde", { ascending: false }),
  ]);
  const fallo = [pedidos, soltados, standards, modelo, estandares].find((r) => r.error);
  if (fallo) throw new Error("No se pudieron cargar tus tiempos. Intenta de nuevo en unos minutos.");

  return {
    // Solo el primer nombre: el enlace puede reenviarse y no hace falta exponer más.
    nombre: c.nombre.trim().split(/\s+/)[0] ?? "",
    codigo: c.codigo,
    vehiculo: c.vehiculo,
    // El chopper ve su calificación, nunca el comentario del cliente: se quita aquí para que no salga del servidor.
    pedidos: (pedidos.data ?? []).map((p) => ({ ...p, comentario_cliente: null })),
    soltados: (soltados.data ?? []).map((s) => s.orders?.creado_at ?? s.orders?.created_at ?? null),
    standards: standards.data ?? [],
    modelo: modelo.data ?? [],
    estandares: estandares.data ?? [],
  };
}
