import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  FILTROS, NO_APTO_AUTOMATICO, PREGUNTAS, PREGUNTAS_CRITICAS, PUNTUALIDAD, UMBRAL_APTO, UMBRAL_EN_DUDA, VERIFICACION,
} from "@/lib/entrevista-guion";

export type Decision = "apto" | "en_duda" | "no_apto";
export type Puntaje = 1 | 2 | 3;
export type Puntualidad = (typeof PUNTUALIDAD)[number]["valor"];
type FiltroId = (typeof FILTROS)[number]["id"];
type PreguntaId = (typeof PREGUNTAS)[number]["id"];
type NoAptoId = (typeof NO_APTO_AUTOMATICO)[number]["id"];

// Todo lo que se responde en la entrevista; se guarda tal cual en entrevistas.respuestas.
export type Respuestas = {
  bloque: number;
  // La verificación solo cuenta desde que se abre (si un filtro falla se salta directo al cierre).
  verificacion_vista: boolean;
  puntualidad: Puntualidad | null;
  nota_apertura: string;
  filtros: Partial<Record<FiltroId, boolean>>;
  preguntas: Partial<Record<PreguntaId, { puntaje?: Puntaje; nota?: string }>>;
  verificacion: Record<string, boolean>;
  dudas: string;
  comunicacion: Puntaje | null;
  no_apto: Partial<Record<NoAptoId, boolean>>;
  // null: se usa la decisión sugerida.
  decision_final: Decision | null;
  motivo: string;
};

export const respuestasVacias = (): Respuestas => ({
  bloque: 0, verificacion_vista: false, puntualidad: null, nota_apertura: "", filtros: {}, preguntas: {}, verificacion: {},
  dudas: "", comunicacion: null, no_apto: {}, decision_final: null, motivo: "",
});
const esObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function leerRespuestas(json: Json | null | undefined): Respuestas {
  const base = respuestasVacias();
  if (!esObjeto(json)) return base;
  return { ...base, ...(json as Partial<Respuestas>) };
}

// Ocho criterios de 1 a 3 (total sobre 24): puntualidad, las seis preguntas y comunicación.
export const CRITERIOS = [
  { id: "puntualidad", titulo: "Puntualidad" },
  ...PREGUNTAS.map((p) => ({ id: p.id, titulo: p.titulo })),
  { id: "comunicacion", titulo: "Comunicación" },
] as const;
export const TOTAL_MAXIMO = CRITERIOS.length * 3;

export type Evaluacion = {
  puntajes: Record<string, number | null>;
  total: number;
  // Criterios o filtros sin responder.
  faltan: string[];
  // Razones que llevan a No apto (filtros, verificación, preguntas críticas, casillas automáticas).
  noApto: string[];
  filtroFallido: boolean;
  // Documentos opcionales que no se mostraron: solo quedan pendientes.
  pendientes: string[];
  sugerida: Decision | null;
  alertas: string[];
};

export function evaluar(r: Respuestas): Evaluacion {
  const puntajes: Record<string, number | null> = {
    puntualidad: PUNTUALIDAD.find((p) => p.valor === r.puntualidad)?.puntaje ?? null,
    ...Object.fromEntries(PREGUNTAS.map((p) => [p.id, r.preguntas[p.id]?.puntaje ?? null])),
    comunicacion: r.comunicacion,
  };
  const faltan = [
    ...FILTROS.filter((f) => r.filtros[f.id] == null).map((f) => `Filtro ${f.titulo}`),
    ...CRITERIOS.filter((c) => puntajes[c.id] == null).map((c) => c.titulo),
  ];
  const total = Object.values(puntajes).reduce<number>((a, b) => a + (b ?? 0), 0);
  const filtrosNo = FILTROS.filter((f) => r.filtros[f.id] === false).map((f) => `No cumple el filtro ${f.titulo}`);
  const verificacionNo: string[] = [];
  const pendientes: string[] = [];
  if (r.verificacion_vista) {
    for (const grupo of VERIFICACION) for (const item of grupo.items) {
      if (r.verificacion[item.id]) continue;
      if (item.falla) verificacionNo.push(`Verificación: ${grupo.titulo} · ${item.texto}`);
      else pendientes.push(item.texto);
    }
  }
  const criticas = PREGUNTAS.filter((p) => (PREGUNTAS_CRITICAS as readonly string[]).includes(p.id) && puntajes[p.id] === 1).map((p) => `Un 1 en ${p.titulo}`);
  const automaticas = NO_APTO_AUTOMATICO.filter((n) => r.no_apto[n.id]).map((n) => n.texto);
  const noApto = [...filtrosNo, ...verificacionNo, ...criticas, ...automaticas];
  const completos = CRITERIOS.every((c) => puntajes[c.id] != null);
  const sugerida: Decision | null = noApto.length ? "no_apto"
    : !completos ? null
    : total >= UMBRAL_APTO ? "apto" : total >= UMBRAL_EN_DUDA ? "en_duda" : "no_apto";
  return {
    puntajes, total, faltan, noApto, filtroFallido: filtrosNo.length + verificacionNo.length > 0, pendientes, sugerida,
    alertas: [...noApto, ...pendientes.map((p) => `Pendiente de entregar: ${p}`)],
  };
}

// La etapa en la que se hace la entrevista («Convocado a entrevista») y a la que pasa al terminar («Entrevistado»).
const normalizar = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const esEtapaConvocadoEntrevista = (etapa: string) => {
  const e = normalizar(etapa);
  return e.includes("convocad") && e.includes("entrevista");
};
export const etapaEntrevistado = (etapas: string[]) => etapas.find((e) => normalizar(e).includes("entrevistado")) ?? null;

// Primer nombre con mayúscula inicial (la hoja a veces trae todo en mayúsculas).
export const primerNombre = (nombre: string) => {
  const n = nombre.trim().split(/\s+/)[0] ?? "";
  return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
};

export type Entrevista = Database["public"]["Tables"]["entrevistas"]["Row"];
export type EntrevistaDetalle = Database["public"]["Views"]["entrevistas_detalle"]["Row"];

// La entrevista de un candidato (hay una sola): borrador para continuar o finalizada para ver el resultado.
export function useEntrevista(candidatoId: string | null) {
  return useQuery({
    queryKey: ["reclutamiento", "entrevista", candidatoId],
    enabled: !!candidatoId,
    queryFn: async () => {
      const { data, error } = await supabase.from("entrevistas_detalle").select("*").eq("candidato_id", candidatoId!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

// Lo que se escribe en la base en cada guardado.
export function filaEntrevista(r: Respuestas) {
  const ev = evaluar(r);
  return {
    respuestas: r as unknown as NonNullable<Json>,
    puntajes: ev.puntajes as NonNullable<Json>,
    total: ev.total,
    decision_sugerida: ev.sugerida,
    decision_final: r.decision_final ?? ev.sugerida,
    motivo: r.motivo.trim().slice(0, 300),
    alertas: ev.alertas,
  };
}
