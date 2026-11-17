import { z } from "zod";
import { diaCaracas } from "@/lib/format";

const numero = z.number().nullable().optional();
export const filaReunionSchema = z.object({
  codigo: z.string(), nombre: z.string(), flota: z.string().nullable(), vehiculo: z.string().nullable(),
  pedidos: z.number(), entregados: z.number(), cancelados: z.number(), otros: z.number(),
  asap: z.number(), programados: z.number(), reasignados: z.number(), participacion: numero,
  asap_min: numero, programados_min: numero, llegada_comercio: numero,
  seleccion_productos: numero, caja_pago: numero, entrega_cliente: numero,
  fill_rate: numero, calificacion: numero,
  programados_con_hora: numero, programados_a_tiempo: numero, puntualidad_pct: numero,
});
// Chopper Score: lo calcula la base (servicio 35 + tiempos 25 + efectividad 20 + compromiso 20); aquí solo se muestra.
export const scoreReunionSchema = z.object({
  codigo: z.string(), nombre: z.string(), flota: z.string().nullable(),
  asignados: z.number(), entregados: z.number(), sin_confirmar: z.number(),
  servicio: z.number(), tiempos: z.number(), efectividad: z.number(), compromiso: z.number(),
  score: z.number(), nivel: z.string(),
});
export type ScoreReunion = z.infer<typeof scoreReunionSchema>;
export const tardanzaReunionSchema = z.object({
  codigo_pedido: z.string(), nombre: z.string(), codigo: z.string(), etapa: z.enum(["llegada", "seleccion", "caja", "entrega"]),
  minutos: z.number(), maximo: z.number(), exceso: z.number(), estimado: z.boolean(),
  estado: z.enum(["pendiente", "justificado", "no_justificado"]), motivo: z.string().nullable(),
});
export type TardanzaReunion = z.infer<typeof tardanzaReunionSchema>;
export const informeReunionSchema = z.object({
  semana: z.string(), fin: z.string(),
  general: z.object({ pedidos: numero, cancelados: numero, porcentaje_cancelados: numero, sin_fondos: numero }),
  entregas: z.array(z.object({ tipo_programacion: z.string(), entregados: numero, promedio_min: numero, sin_tiempo_valido: numero })),
  etapas: z.object({
    espera_asignacion: numero, llegada_comercio: numero, seleccion_productos: numero, caja_pago: numero, entrega_cliente: numero, reasignados: numero,
    llegada_comercio_sin_justificadas: numero, seleccion_productos_sin_justificadas: numero, caja_pago_sin_justificadas: numero, entrega_cliente_sin_justificadas: numero, pedidos_justificados: numero,
  }),
  choppers: z.array(filaReunionSchema),
  dias: z.array(z.object({ dia: z.string(), pedidos: z.number(), entregados: z.number(), cancelados: z.number() })),
  comentarios: z.array(z.object({ fecha: z.string(), codigo_pedido: z.string(), nombre: z.string(), codigo: z.string(), calificacion: numero, comentario: z.string().nullable().optional(), predefinidos: z.string().nullable().optional() })).default([]),
  score: z.array(scoreReunionSchema).default([]),
  // Etapas sobre el máximo con su justificación; sin el detalle escrito ni el adjunto.
  tardanzas: z.array(tardanzaReunionSchema).default([]),
  // Programados con hora pedida: a tiempo / tarde leve / tarde según los límites de Configuración.
  puntualidad: z.object({ con_hora: numero, a_tiempo: numero, tarde_leve: numero, tarde: numero, porcentaje_a_tiempo: numero }).nullable().optional(),
  // Tasa de calificación y casos de calificación baja; temas de los comentarios (sin el texto de los comentarios).
  calidad: z.object({ entregados: numero, calificados: numero, tasa_calificacion: numero, casos: numero, casos_abiertos: numero }).nullable().optional(),
  temas: z.array(z.object({ tema: z.string(), pedidos: z.number(), malas: z.number() })).default([]),
  // Pedidos en cola del mismo cliente: % en lote y pedidos por hora con y sin lote (lotes_chopper_semanal), por chopper.
  lotes: z.object({
    entregados: numero, en_lote: numero, lotes: numero, pct_lote: numero, pph_lote: numero, pph_sin_lote: numero,
    choppers: z.array(z.object({ codigo: z.string(), nombre: z.string(), entregados: numero, en_lote: numero, lotes: numero, pct_lote: numero, pph_lote: numero, pph_sin_lote: numero })).default([]),
  }).nullable().optional(),
  compartido_at: z.string().optional(), vence_at: z.string().optional(),
});
export type InformeReunion = z.infer<typeof informeReunionSchema>;
export type FilaReunion = z.infer<typeof filaReunionSchema>;
export function sumarDiasReunion(iso: string, dias: number) {
  const fecha = new Date(`${iso}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}
export function lunesReunion(dia: string) {
  const fecha = new Date(`${dia}T12:00:00Z`);
  return sumarDiasReunion(dia, -((fecha.getUTCDay() + 6) % 7));
}
export const semanaReunionActual = () => lunesReunion(diaCaracas(new Date().toISOString()));
export const semanaSchema = z.object({ semana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => Number.isFinite(new Date(`${v}T12:00:00Z`).getTime()) && lunesReunion(v) === v, "Selecciona un lunes válido") });