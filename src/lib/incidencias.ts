import type { Database } from "@/integrations/supabase/types";

export type Incidencia = Database["public"]["Tables"]["incidencias"]["Row"];

export const TIPOS_INCIDENCIA = [
  "Accidente", "Falla del vehículo", "Robo o pérdida", "Problema con cliente",
  "Problema en comercio", "Salud", "Ausencia o retraso", "Otro",
] as const;
export const GRAVEDADES = ["Baja", "Media", "Alta"] as const;
export const ESTADOS_INCIDENCIA = ["Abierta", "En seguimiento", "Resuelta"] as const;

export const gravedadClase: Record<string, string> = {
  Baja: "bg-state-activo/15 text-state-activo border-state-activo/30",
  Media: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Alta: "bg-state-error/15 text-state-error border-state-error/30",
};

export const estadoIncidenciaClase: Record<string, string> = {
  Abierta: "bg-state-error/15 text-state-error border-state-error/30",
  "En seguimiento": "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Resuelta: "bg-state-activo/15 text-state-activo border-state-activo/30",
};
