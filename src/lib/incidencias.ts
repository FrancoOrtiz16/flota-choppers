// Incidencias (Anexo G): tipos y escalera de consecuencias en Configuración; la consecuencia sugerida la calcula
// la base (sugerir_consecuencia) con las faltas del chopper de la misma gravedad en los últimos 90 días.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Incidencia = Database["public"]["Views"]["incidencias_detalle"]["Row"];
export type TipoIncidencia = Database["public"]["Tables"]["tipos_incidencia"]["Row"];

export const GRAVEDADES = ["Leve", "Grave", "Muy grave"] as const;
export const ESTADOS_INCIDENCIA = ["Abierta", "Cerrada"] as const;

export const gravedadClase: Record<string, string> = {
  Leve: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Grave: "bg-state-error/15 text-state-error border-state-error/30",
  "Muy grave": "bg-state-error text-white border-state-error",
};
export const estadoIncidenciaClase: Record<string, string> = {
  Abierta: "bg-state-error/15 text-state-error border-state-error/30",
  Cerrada: "bg-state-activo/15 text-state-activo border-state-activo/30",
};

export const useTiposIncidencia = () => useQuery({
  queryKey: ["tipos_incidencia"],
  queryFn: async () => {
    const { data, error } = await supabase.from("tipos_incidencia").select("*").order("orden").order("nombre");
    if (error) throw error;
    return data;
  },
});

// Personas que pueden ser responsables (usuarios activos del panel).
export const useResponsables = () => useQuery({
  queryKey: ["profiles", "activos"],
  queryFn: async () => {
    const { data, error } = await supabase.from("profiles").select("id, nombre, email").eq("activo", true).order("nombre");
    if (error) throw error;
    return data;
  },
});

export async function sugerirConsecuencia(chopperId: string, gravedad: string, fecha?: string, excluir?: string) {
  const { data, error } = await supabase.rpc("sugerir_consecuencia", {
    _chopper: chopperId, _gravedad: gravedad, ...(fecha ? { _fecha: fecha } : {}), ...(excluir ? { _excluir: excluir } : {}),
  });
  if (error) throw error;
  return data as { previas: number; ocurrencia: number; consecuencia: string | null };
}

export function traducirErrorIncidencia(msg: string) {
  if (msg.includes("incidencia_resolucion")) return "Para cerrar la incidencia escribe la nota de cierre.";
  if (msg.includes("incidencias_descripcion_check")) return "Describe qué ocurrió (mínimo 5 caracteres).";
  if (msg.includes("incidencias_justificacion_id_key")) return "Esa tardanza ya tiene una incidencia.";
  if (msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  return "No se pudo guardar la incidencia.";
}
