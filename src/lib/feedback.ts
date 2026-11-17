// Feedback semanal: un solo origen de datos (vista pedidos_feedback, que toma las etapas de orders_tiempos, el estándar
// del servicio que también usa el perfil del chopper) y un solo cálculo de promedios para el resumen por chopper,
// el generador de feedback y el CSV del reporte, así todos dan los mismos números.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { isoToday } from "@/lib/operaciones";
import { tardanzasDe } from "@/lib/tardanzas";

export type PedidoFeedback = Database["public"]["Views"]["pedidos_feedback"]["Row"];
export type Estandar = Database["public"]["Tables"]["estandares_tiempo"]["Row"];
export type Meta = Database["public"]["Tables"]["metas_chopper"]["Row"];

// ---------- Fechas (días de Caracas, AAAA-MM-DD) ----------
const DIA_MS = 86_400_000;
const aDia = (t: number) => new Date(t).toISOString().slice(0, 10);
const deDia = (dia: string) => Date.parse(`${dia}T00:00:00Z`);
export const sumarDias = (dia: string, n: number) => aDia(deDia(dia) + n * DIA_MS);
export const diasEntre = (desde: string, hasta: string) => Math.round((deDia(hasta) - deDia(desde)) / DIA_MS) + 1;
// Lunes de la semana (lunes a domingo) que contiene el día.
export const lunesDe = (dia: string) => sumarDias(dia, -((new Date(deDia(dia)).getUTCDay() + 6) % 7));
// Semana completa anterior a hoy (lunes a domingo, hora de Caracas).
export function semanaPasada() {
  const desde = sumarDias(lunesDe(isoToday()), -7);
  return { desde, hasta: sumarDias(desde, 6) };
}
// Período inmediatamente anterior, de la misma duración.
export function periodoAnterior(desde: string, hasta: string) {
  const n = diasEntre(desde, hasta);
  return { desde: sumarDias(desde, -n), hasta: sumarDias(desde, -1) };
}
// «2026-10-05» → «05/10/2026», sin pasar por Date (evita el corrimiento de zona horaria).
export const formatDia = (dia: string) => { const [a, m, d] = dia.split("-"); return `${d}/${m}/${a}`; };
// ISO → «AAAA-MM-DD HH:MM:SS» en hora de Caracas (UTC−4 fijo, sin horario de verano).
export function horaCaracas(iso: string | null | undefined) {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t - 4 * 3_600_000).toISOString().slice(0, 19).replace("T", " ");
}

// ---------- Datos ----------
// Pedidos cuyo día de Caracas (entrega; creación si está cancelado) cae en el rango. Se pagina de 1000 en 1000.
export async function cargarPedidosFeedback(desde: string, hasta: string) {
  const filas: PedidoFeedback[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabase.from("pedidos_feedback").select("*").gte("dia", desde).lte("dia", hasta)
      .order("dia").order("codigo_pedido").range(i, i + 999);
    if (error) throw error;
    filas.push(...data);
    if (data.length < 1000) return filas;
  }
}
export const usePedidosFeedback = (desde: string, hasta: string) => useQuery({
  queryKey: ["pedidos_feedback", desde, hasta],
  enabled: !!desde && !!hasta && desde <= hasta,
  queryFn: () => cargarPedidosFeedback(desde, hasta),
});
export const useEstandares = () => useQuery({ queryKey: ["estandares_tiempo"], queryFn: async () => {
  const { data, error } = await supabase.from("estandares_tiempo").select("*").order("vigente_desde", { ascending: false });
  if (error) throw error;
  return data;
} });
// Vale la vigencia más reciente que no sea posterior al día (el último día del período evaluado).
export const estandarVigente = (lista: Estandar[] | undefined, dia: string) =>
  lista?.filter((e) => e.vigente_desde <= dia).sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0] ?? null;

export async function cargarMetas(desdeSemana: string, hastaSemana: string) {
  const { data, error } = await supabase.from("metas_chopper").select("*").gte("semana", desdeSemana).lte("semana", hastaSemana).order("orden");
  if (error) throw error;
  return data;
}

// ---------- Etapas y promedios ----------
export const ETAPAS = [
  { key: "espera_asignacion", name: "Espera de asignación" },
  { key: "llegada_comercio", name: "Llegada al comercio" },
  { key: "espera_inicio", name: "Espera para iniciar" },
  { key: "seleccion", name: "Selección" },
  { key: "caja", name: "Caja" },
  { key: "entrega", name: "Entrega" },
  { key: "total", name: "Total" },
] as const;
export type ClaveEtapa = (typeof ETAPAS)[number]["key"];
// Métricas que una meta puede medir (mismas columnas del CSV).
export const METRICAS: { key: string; name: string }[] = [
  ...ETAPAS,
  { key: "min_por_producto", name: "Min por producto" },
  { key: "entrega_desvio_min", name: "Desvío de entrega" },
  { key: "fill_rate", name: "Fill rate (%)" },
  { key: "calificacion_cliente", name: "Calificación" },
];
export const OPERADORES = ["<=", "<", ">=", ">", "="] as const;

// Promedio simple de los pedidos no cancelados ni de prueba que tienen el dato.
export function promedio(filas: PedidoFeedback[], clave: keyof PedidoFeedback) {
  const v = filas.filter((f) => !f.cancelado && !f.es_prueba).map((f) => f[clave]).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
export const fmt = (v: number | null | undefined, dec = 1) => (v == null ? "—" : v.toFixed(dec));
export const entregados = (filas: PedidoFeedback[]) => filas.filter((f) => !f.cancelado && !f.es_prueba && f.entregado_at).length;
// Pedidos que cuentan: los de prueba se ven en la tabla, pero no entran en ningún cálculo.
export const reales = (filas: PedidoFeedback[]) => filas.filter((f) => !f.es_prueba);

// Semáforo frente a meta y máximo (mismos colores que el resto del panel).
export function colorMeta(valor: number | null | undefined, meta: number | null | undefined, max: number | null | undefined) {
  if (valor == null || meta == null || max == null) return "";
  if (valor > max) return "font-bold text-state-error";
  return valor <= meta ? "text-state-activo" : "text-state-inactivo";
}

export function cumpleMeta(meta: Pick<Meta, "metrica" | "operador" | "valor">, valor: number | null) {
  if (!meta.metrica || !meta.operador || meta.valor == null || valor == null) return null;
  const v = Number(meta.valor);
  switch (meta.operador) {
    case "<=": return valor <= v;
    case "<": return valor < v;
    case ">=": return valor >= v;
    case ">": return valor > v;
    default: return Math.abs(valor - v) < 1e-9;
  }
}
export const textoMeta = (m: Pick<Meta, "texto" | "metrica" | "operador" | "valor">) =>
  m.metrica && m.operador && m.valor != null ? `${m.texto} (${m.metrica} ${m.operador} ${m.valor})` : m.texto;

// ---------- CSV del reporte ----------
export const COLUMNAS_EXPORT = [
  "periodo", "codigo_pedido", "comercio", "tipo_programacion", "cancelado", "motivo_cancelacion",
  "chopper_nombre", "chopper_codigo", "flota", "vehiculo_pedido", "tipo_chopper", "reasignado", "reasignaciones",
  "creado_at", "asignado_at", "llegada_comercio_at", "inicio_picking_at", "ultimo_producto_at", "checkout_at", "en_camino_at", "entregado_at",
  "espera_asignacion", "llegada_comercio", "espera_inicio", "seleccion", "caja", "entrega", "total", "fin_seleccion_origen",
  "productos_pedidos", "productos_surtidos", "productos_eliminados", "reemplazos_ofrecidos", "reemplazos_aceptados", "reemplazos_rechazados",
  "fill_rate", "productos_seleccion", "min_por_producto",
  "distancia_km", "entrega_esperada_min", "entrega_desvio_min", "programado_para", "puntualidad_min", "estado_puntualidad",
  "calificacion_cliente", "comentario_cliente", "comentarios_predefinidos",
  "meta_llegada_min", "max_llegada_min", "meta_caja_min", "max_caja_min", "meta_min_por_producto", "max_min_por_producto",
  "metas_semana_anterior", "revisar", "avisos", "es_prueba",
  "llegada_estado_justificacion", "llegada_motivo", "seleccion_estado_justificacion", "seleccion_motivo",
  "caja_estado_justificacion", "caja_motivo", "entrega_estado_justificacion", "entrega_motivo",
  "cliente_id", "lote_id", "posicion_en_lote", "pedidos_en_lote", "espera_cola_min", "traslado_min", "mismo_comercio", "entrega_evaluada",
] as const;
const MARCAS = ["creado_at", "asignado_at", "llegada_comercio_at", "inicio_picking_at", "ultimo_producto_at", "checkout_at", "en_camino_at", "entregado_at", "programado_para"] as const;
const DOS_DECIMALES = ["espera_asignacion", "llegada_comercio", "espera_inicio", "seleccion", "caja", "entrega", "total", "fill_rate", "min_por_producto", "entrega_esperada_min", "entrega_desvio_min"] as const;

export type FilaExport = Record<(typeof COLUMNAS_EXPORT)[number], string | number | boolean | null>;
export function filaExport(p: PedidoFeedback, periodo: "actual" | "anterior", estandar: Estandar | null, metas: string): FilaExport {
  const fila = {} as FilaExport;
  for (const c of COLUMNAS_EXPORT) fila[c] = c in p ? (p[c as keyof PedidoFeedback] as string | number | boolean | null) : null;
  for (const c of MARCAS) fila[c] = horaCaracas(p[c]);
  for (const c of DOS_DECIMALES) fila[c] = p[c] == null ? null : Number(Number(p[c]).toFixed(2));
  fila.periodo = periodo;
  fila.cancelado = !!p.cancelado;
  fila.reasignado = !!p.reasignado;
  fila.es_prueba = !!p.es_prueba;
  fila.meta_llegada_min = estandar?.meta_llegada_min ?? null;
  fila.max_llegada_min = estandar?.max_llegada_min ?? null;
  fila.meta_caja_min = estandar?.meta_caja_min ?? null;
  fila.max_caja_min = estandar?.max_caja_min ?? null;
  fila.meta_min_por_producto = estandar?.meta_min_por_producto ?? null;
  fila.max_min_por_producto = estandar?.max_min_por_producto ?? null;
  fila.metas_semana_anterior = metas;
  fila.revisar = p.revisar ?? "";
  fila.avisos = p.avisos ?? "";
  // Etapas sobre el máximo: estado de su justificación y motivo (vacío si la etapa no pasó el máximo).
  for (const t of tardanzasDe(p)) {
    fila[`${t.etapa}_estado_justificacion`] = t.estado;
    fila[`${t.etapa}_motivo`] = t.motivo ?? "";
  }
  return fila;
}

// UTF-8 con BOM, coma como separador y punto decimal. Los números van tal cual (un negativo no es una fórmula);
// los textos que empiezan como fórmula de Excel se protegen con un apóstrofo.
export function descargarCsv(nombre: string, columnas: readonly string[], filas: Record<string, unknown>[]) {
  const celda = (v: unknown) => {
    if (v == null) return "";
    if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
    if (typeof v === "boolean") return v ? "true" : "false";
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const texto = "\uFEFF" + [columnas.join(","), ...filas.map((f) => columnas.map((c) => celda(f[c])).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Metas guardadas en el período anterior al de cada fila, por chopper («texto | texto»).
export function metasPorChopper(metas: Meta[], desde: string, hasta: string) {
  const mapa = new Map<string, string[]>();
  for (const m of metas) {
    if (m.semana < desde || m.semana > hasta) continue;
    mapa.set(m.chopper_id, [...(mapa.get(m.chopper_id) ?? []), textoMeta(m)]);
  }
  return (chopperId: string | null) => (chopperId ? (mapa.get(chopperId) ?? []).join(" | ") : "");
}
