// Incidencias: tipos y escaleras de consecuencias en Configuración, separadas por régimen (Fijos — Anexo G,
// Regulares — Anexo B). La consecuencia sugerida, la vez y las alertas las calcula la base (sugerir_consecuencia).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Incidencia = Database["public"]["Views"]["incidencias_detalle"]["Row"];
export type TipoIncidencia = Database["public"]["Tables"]["tipos_incidencia"]["Row"];

export type Escalon = Database["public"]["Tables"]["consecuencias_incidencia"]["Row"];

export const GRAVEDADES = ["Leve", "Grave", "Muy grave"] as const;
export const REGIMENES = ["Fijo", "Regular"] as const;
// Iguales a los CHECK de tipos_incidencia.
export const NIVELES_FIJO = [
  { valor: "Disponibilidad", etiqueta: "Nivel 2 · Disponibilidad" },
  { valor: "Calidad", etiqueta: "Nivel 1 · Calidad" },
  { valor: "Grave", etiqueta: "Nivel 3 · Graves" },
] as const;
export const CLASES_REGULAR = ["Crítica", "Operativa", "Terminación", "Manual", "Evento"] as const;
export const VENTANAS = ["30 días", "90 días", "Mes"] as const;

// Un tipo se ofrece a un chopper si es de su régimen; los que no tienen régimen (sucesos, tipos sin clasificar) a todos.
export function aplicaA(t: Pick<TipoIncidencia, "nivel_fijo" | "clase_regular">, regimen: string | null | undefined) {
  if (regimen === "Fijo") return !!t.nivel_fijo || !t.clase_regular;
  if (regimen === "Regular") return !!t.clase_regular || !t.nivel_fijo;
  return true;
}

export type Sugerencia = {
  regimen: string; clase: string | null; contador: "Tipo" | "Crítica" | "Operativa" | null; ventana: string | null;
  previas: number | null; vez: number | null; consecuencia: string | null; cargo_usd: number; descuento_pct: number;
  debito_mercancia: boolean; suspension: boolean; escudo: boolean; alertas: string[];
};

// «2.ª vez de este tipo en 30 días» / «3.ª falta crítica del mes».
export function textoVez(s: Sugerencia) {
  if (!s.vez) return null;
  if (s.contador === "Crítica" || s.contador === "Operativa") return `${s.vez}.ª falta ${s.contador.toLowerCase()} del mes`;
  return `${s.vez}.ª vez de este tipo ${s.ventana === "Mes" ? "en el mes" : `en ${s.ventana}`}`;
}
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

export const useEscalones = () => useQuery({
  queryKey: ["consecuencias_incidencia"],
  queryFn: async () => {
    const { data, error } = await supabase.from("consecuencias_incidencia").select("*").order("ocurrencia");
    if (error) throw error;
    return data;
  },
});

export async function sugerirConsecuencia(chopperId: string, tipo: string, fecha?: string, reporto = false) {
  const { data, error } = await supabase.rpc("sugerir_consecuencia", {
    _chopper: chopperId, _tipo: tipo, _reporto: reporto, ...(fecha ? { _fecha: fecha } : {}),
  });
  if (error) throw error;
  return data as unknown as Sugerencia;
}

export function traducirErrorIncidencia(msg: string) {
  if (msg.includes("incidencia_resolucion")) return "Para cerrar la incidencia escribe la nota de cierre.";
  if (msg.includes("incidencias_descripcion_check")) return "Describe qué ocurrió (mínimo 5 caracteres).";
  if (msg.includes("incidencias_justificacion_id_key")) return "Esa tardanza ya tiene una incidencia.";
  if (msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  return "No se pudo guardar la incidencia.";
}
