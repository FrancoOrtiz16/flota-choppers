// Catálogos de calidad editables en Configuración → Calidad.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatDia } from "@/lib/feedback";

export const useMotivosPedido = () => useQuery({
  queryKey: ["motivos_pedido"],
  queryFn: async () => {
    const { data, error } = await supabase.from("motivos_pedido").select("*").order("orden").order("nombre");
    if (error) throw error;
    return data;
  },
});

export const useTemasComentario = () => useQuery({
  queryKey: ["temas_comentario"],
  queryFn: async () => {
    const { data, error } = await supabase.from("temas_comentario").select("*").order("orden").order("tema");
    if (error) throw error;
    return data;
  },
});

// Temas automáticos de un comentario (mismas palabras clave que la Reunión semanal).
export const useTemasAutomaticos = (texto: string) => useQuery({
  queryKey: ["temas_comentario", "auto", texto],
  enabled: texto.trim().length > 0,
  staleTime: 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("clasificar_comentario", { _texto: texto });
    if (error) throw error;
    return data ?? [];
  },
});

// Casos de calificación baja abiertos (pestaña y alerta del Resumen).
export const useCasosAbiertos = () => useQuery({
  queryKey: ["casos_calificacion", "abiertos"],
  staleTime: 60_000,
  queryFn: async () => {
    const { count, error } = await supabase.from("casos_calificacion").select("id", { count: "exact", head: true }).eq("estado", "Abierto");
    if (error) throw error;
    return count ?? 0;
  },
});

// Reconocimiento G10 sugerido por puesto; «En observación» no recibe.
export function reconocimientoSugerido(puesto: number, nivel: string | null) {
  if (nivel === "En observación" || puesto > 10) return null;
  if (puesto === 1) return "Chopper del mes: certificado y bono";
  if (puesto <= 3) return "Mención especial: certificado";
  return "G10: reconocimiento en la reunión";
}

export type PlanMejoraFila = { id: string; objetivo: string; accion: string; fecha_revision: string; resultado: string };
export const usePlanesMejora = (chopperId: string | null | undefined) => useQuery({
  queryKey: ["planes_mejora", chopperId],
  enabled: !!chopperId,
  queryFn: async () => {
    const { data, error } = await supabase.from("planes_mejora").select("*").eq("chopper_id", chopperId!).order("fecha_revision", { ascending: false });
    if (error) throw error;
    return data;
  },
});
// Texto para el generador de feedback: los planes sin resultado o con revisión desde el inicio del período.
export function lineasPlanMejora(planes: PlanMejoraFila[] | undefined, desde: string) {
  const vigentes = (planes ?? []).filter((p) => !p.resultado.trim() || p.fecha_revision >= desde);
  return vigentes.length ? ["Plan de mejora:", ...vigentes.map((p) => `• ${p.objetivo}. Acción acordada: ${p.accion}. Revisión: ${formatDia(p.fecha_revision)}.${p.resultado.trim() ? ` Resultado: ${p.resultado.trim()}` : ""}`)] : [];
}
