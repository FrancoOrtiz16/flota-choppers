// Tardanzas por etapa: la base decide qué etapa pasa el máximo vigente (vista tardanzas_pedido y columna
// pedidos_feedback.tardanzas) y guarda la justificación; aquí solo se leen, se nombran y se promedian.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { PedidoFeedback } from "@/lib/feedback";

export type FilaTardanza = Database["public"]["Views"]["tardanzas_pedido"]["Row"];
export type Motivo = Database["public"]["Tables"]["motivos_demora"]["Row"];
export type EstadoJustificacion = "pendiente" | "justificado" | "no_justificado";
export type EtapaTardanza = "llegada" | "seleccion" | "caja" | "entrega";
// Lo que trae cada pedido en pedidos_feedback.tardanzas.
export type Tardanza = { etapa: EtapaTardanza; minutos: number; maximo: number; exceso: number; estado: EstadoJustificacion; motivo: string | null; estimado: boolean };

// Cada etapa con su columna en pedidos_feedback y en orders_tiempos / resúmenes.
export const ETAPAS_TARDANZA: { key: EtapaTardanza; nombre: string; feedback: keyof PedidoFeedback; tiempos: "llegada_comercio" | "seleccion_productos" | "caja_pago" | "entrega_cliente" }[] = [
  { key: "llegada", nombre: "Llegada", feedback: "llegada_comercio", tiempos: "llegada_comercio" },
  { key: "seleccion", nombre: "Selección", feedback: "seleccion", tiempos: "seleccion_productos" },
  { key: "caja", nombre: "Caja", feedback: "caja", tiempos: "caja_pago" },
  { key: "entrega", nombre: "Entrega", feedback: "entrega", tiempos: "entrega_cliente" },
];
export const nombreEtapa = (e: string | null | undefined) => ETAPAS_TARDANZA.find((x) => x.key === e)?.nombre ?? e ?? "";
export const etapaDeColumna = (columna: string) => ETAPAS_TARDANZA.find((e) => e.feedback === columna || e.tiempos === columna)?.key ?? null;

export const ESTADOS_JUSTIFICACION: Record<EstadoJustificacion, string> = { pendiente: "Pendiente", justificado: "Justificado", no_justificado: "No justificado" };
export const nombreEstado = (e: string | null | undefined) => ESTADOS_JUSTIFICACION[(e ?? "pendiente") as EstadoJustificacion] ?? e ?? "";

export const tardanzasDe = (p: Pick<PedidoFeedback, "tardanzas">) => (Array.isArray(p.tardanzas) ? (p.tardanzas as unknown as Tardanza[]) : []);

// «Caja 35 min — justificado: Cola en caja del comercio» (generador de feedback, Reunión semanal).
export function textoTardanza(t: { etapa: string | null; minutos: number | null; estado: string | null; motivo: string | null; estimado?: boolean | null }) {
  const min = t.minutos == null ? "—" : Number(t.minutos).toLocaleString("es-VE", { maximumFractionDigits: 1 });
  const estado = nombreEstado(t.estado).toLowerCase();
  return `${nombreEtapa(t.etapa)} ${min} min${t.estimado ? " (estimado)" : ""} — ${estado}${t.estado === "justificado" && t.motivo ? `: ${t.motivo}` : ""}`;
}

// Promedio «Sin justificadas»: el de la etapa sin los pedidos que la tienen justificada (mismo criterio que promedio()).
export function promedioSinJustificadas(filas: PedidoFeedback[], etapa: EtapaTardanza) {
  const columna = ETAPAS_TARDANZA.find((e) => e.key === etapa)!.feedback;
  const v = filas
    .filter((f) => !f.cancelado && !f.es_prueba && !tardanzasDe(f).some((t) => t.etapa === etapa && t.estado === "justificado"))
    .map((f) => f[columna]).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// Alertas (revisar) sin las etapas pendientes, que ya se muestran como chips.
export const alertasDe = (revisar: string | null | undefined) => (revisar ? revisar.split(" | ").filter((x) => x && !x.endsWith("sobre el máximo")) : []);
export const avisosDe = (avisos: string | null | undefined) => (avisos ? avisos.split(" | ").filter(Boolean) : []);

export const useMotivos = () => useQuery({
  queryKey: ["motivos_demora"],
  queryFn: async () => {
    const { data, error } = await supabase.from("motivos_demora").select("*").order("orden").order("nombre");
    if (error) throw error;
    return data;
  },
});

// Etapas sobre el máximo de los pedidos entregados en el rango (mismo día de Caracas que Feedback).
export const useTardanzasRango = (desde: string, hasta: string, soloPendientes = false) => useQuery({
  queryKey: ["tardanzas", "rango", desde, hasta, soloPendientes],
  enabled: !!desde && !!hasta && desde <= hasta,
  queryFn: async () => {
    let q = supabase.from("tardanzas_pedido").select("*").gte("dia", desde).lte("dia", hasta).order("exceso", { ascending: false }).limit(5000);
    if (soloPendientes) q = q.eq("estado", "pendiente");
    const { data, error } = await q;
    if (error) throw error;
    return data;
  },
});

export const useTardanzasPedido = (pedidoId: string | null | undefined) => useQuery({
  queryKey: ["tardanzas", "pedido", pedidoId],
  enabled: !!pedidoId,
  queryFn: async () => {
    const { data, error } = await supabase.from("tardanzas_pedido").select("*").eq("pedido_id", pedidoId!).order("orden");
    if (error) throw error;
    return data;
  },
});

// Contador del menú: justificaciones pendientes de la semana pasada (la que se revisa en la reunión).
export const useConteoPendientes = (desde: string, hasta: string, activo: boolean) => useQuery({
  queryKey: ["tardanzas", "conteo", desde, hasta],
  enabled: activo,
  staleTime: 60_000,
  queryFn: async () => {
    const { count, error } = await supabase.from("tardanzas_pedido").select("pedido_id", { count: "exact", head: true })
      .eq("estado", "pendiente").gte("dia", desde).lte("dia", hasta);
    if (error) throw error;
    return count ?? 0;
  },
});
