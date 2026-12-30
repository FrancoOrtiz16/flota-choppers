import type { PedidoFeedback } from "@/lib/feedback";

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

export const tardanzasDe = (p: Pick<PedidoFeedback, "tardanzas">) => (Array.isArray(p.tardanzas) ? (p.tardanzas as unknown as Tardanza[]) : []);

export function textoTardanza(t: { etapa: string | null; minutos: number | null; estado: string | null; motivo: string | null; estimado?: boolean | null }) {
  const min = t.minutos == null ? "—" : Number(t.minutos).toLocaleString("es-VE", { maximumFractionDigits: 1 });
  return `${nombreEtapa(t.etapa)} ${min} min${t.estimado ? " (estimado)" : ""}`;
}

export const alertasDe = (revisar: string | null | undefined) => (revisar ? revisar.split(" | ").filter((x) => x && !x.endsWith("sobre el máximo")) : []);
export const avisosDe = (avisos: string | null | undefined) => (avisos ? avisos.split(" | ").filter(Boolean) : []);
