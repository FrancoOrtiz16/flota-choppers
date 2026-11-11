// Base de conocimiento del bot de Slack de Soporte: casos (bot_casos), lo que pregunta el equipo (bot_consultas, lo
// escribe el bot) y el set de prueba (bot_pruebas). El panel edita casos y pruebas; los casos no se borran, se desactivan.
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type BotCaso = Database["public"]["Tables"]["bot_casos"]["Row"];
export type BotCasoInsert = Database["public"]["Tables"]["bot_casos"]["Insert"];
export type BotConsulta = Database["public"]["Tables"]["bot_consultas"]["Row"];

export const TIPOS_CONSULTA = ["consulta", "ver_caso", "feedback_ok", "feedback_no", "incidencia"] as const;
export const NIVELES: Record<number, string> = { 1: "1 · Calidad", 2: "2 · Disponibilidad", 3: "3 · Grave" };

// Campos de texto mrkdwn del caso, en el orden del formulario.
export const TEXTOS_CASO = [
  { campo: "pedido", etiqueta: "Pedido" },
  { campo: "registro", etiqueta: "Registro" },
  { campo: "porque", etiqueta: "Por qué" },
  { campo: "guion", etiqueta: "Guion" },
  { campo: "alerta", etiqueta: "Alerta" },
  { campo: "si_reporto", etiqueta: "Si reportó" },
  { campo: "anexo_b", etiqueta: "Anexo B" },
] as const;

const texto = z.string().nullable();
const lista = z.array(z.string()).transform((l) => l.map((s) => s.trim()).filter(Boolean));

// Un caso del JSON de importación: exactamente los campos de la tabla (otra clave = error). Solo id es obligatorio;
// updated_at se acepta (viene en la exportación) pero lo pone la base.
export const casoImportSchema = z.object({
  id: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1, "id vacío").max(40)),
  orden: z.number().int().nullable(),
  titulo: texto, seccion: texto, aplica_a: texto,
  ejemplos: lista,
  pedido: texto, registro: texto, porque: texto, guion: texto, alerta: texto,
  nivel: z.number().int().min(1).max(3).nullable(),
  escalera_fijo: lista, escalera_regular: lista,
  si_reporto: texto, anexo_b: texto, tipo_flota: texto,
  activo: z.boolean(),
  updated_at: z.string().nullable(),
}).partial().required({ id: true }).strict();

export const pruebaImportSchema = z.object({
  frase: z.string().trim().min(1, "frase vacía"),
  caso_esperado: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).nullable(),
}).strict();

const errores = (e: z.ZodError, max = 5) =>
  e.issues.slice(0, max).map((i) => `${i.path.length ? `[${i.path.join(".")}] ` : ""}${i.message}`).join("; ");

// Revisa el JSON de casos frente a los guardados. Las claves ausentes conservan el valor guardado (o el valor por
// defecto si el caso es nuevo): importar un JSON parcial no borra, p. ej., los ejemplos agregados desde Consultas.
export function prepararImportCasos(json: unknown, guardados: BotCaso[]) {
  const r = z.array(casoImportSchema).min(1, "El archivo no tiene casos.").safeParse(json);
  if (!r.success) return { error: errores(r.error) };
  const ids = r.data.map((c) => c.id);
  const repetido = ids.find((id, i) => ids.indexOf(id) !== i);
  if (repetido) return { error: `El id «${repetido}» está repetido en el archivo.` };
  const porId = new Map(guardados.map((c) => [c.id, c]));
  const filas: BotCasoInsert[] = r.data.map(({ updated_at: _u, ...c }) => {
    const previo = porId.get(c.id);
    const { updated_at: _p, ...base } = previo ?? casoVacio(c.id);
    const presentes = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) as Partial<BotCasoInsert>;
    return { ...base, ...presentes, id: c.id };
  });
  return { filas, nuevos: filas.filter((f) => !porId.has(f.id)).length, actualizados: filas.filter((f) => porId.has(f.id)).length };
}

export function prepararImportPruebas(json: unknown) {
  const r = z.array(pruebaImportSchema).min(1, "El archivo no tiene pruebas.").safeParse(json);
  if (!r.success) return { error: errores(r.error) };
  // Una frase repetida en el archivo: queda la última (la base tiene una fila por frase).
  const filas = [...new Map(r.data.map((p) => [p.frase, p])).values()];
  return { filas };
}

export const casoVacio = (id = ""): BotCaso => ({
  id, orden: null, titulo: "", seccion: "", aplica_a: "", ejemplos: [], pedido: "", registro: "", porque: "", guion: "",
  alerta: "", nivel: null, escalera_fijo: [], escalera_regular: [], si_reporto: "", anexo_b: "", tipo_flota: null, activo: true,
  updated_at: "",
});

// Agrega una frase a una lista si no está ya (ignora mayúsculas y espacios repetidos).
const normal = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
export function agregarFrase(lista: string[], frase: string) {
  const f = frase.replace(/\s+/g, " ").trim();
  if (!f || lista.some((e) => normal(e) === normal(f))) return null;
  return [...lista, f];
}

export function descargarJson(nombre: string, datos: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const useBotCasos = () => useQuery({
  queryKey: ["bot_casos"],
  queryFn: async () => {
    const { data, error } = await supabase.from("bot_casos").select("*").order("orden", { nullsFirst: false }).order("id");
    if (error) throw error;
    return data;
  },
});

export const useBotConsultas = (tipo: string | null, confianza: string | null) => useQuery({
  queryKey: ["bot_consultas", tipo, confianza],
  queryFn: async () => {
    let q = supabase.from("bot_consultas").select("*").order("created_at", { ascending: false }).limit(500);
    if (tipo) q = q.eq("tipo", tipo);
    if (confianza) q = q.eq("confianza", confianza);
    const { data, error } = await q;
    if (error) throw error;
    return data;
  },
});

export const useConfianzasBot = () => useQuery({
  queryKey: ["bot_consultas", "confianzas"],
  queryFn: async () => {
    const { data, error } = await supabase.from("bot_consultas").select("confianza").not("confianza", "is", null).limit(1000);
    if (error) throw error;
    return [...new Set(data.map((d) => d.confianza as string))].sort();
  },
});

export const useBotPruebasTotal = () => useQuery({
  queryKey: ["bot_pruebas", "total"],
  queryFn: async () => {
    const { count, error } = await supabase.from("bot_pruebas").select("id", { count: "exact", head: true });
    if (error) throw error;
    return count ?? 0;
  },
});

// Las que hay que revisar: el equipo dijo que la respuesta no sirvió o el bot no estaba seguro.
export const porRevisar = (c: Pick<BotConsulta, "tipo" | "confianza">) => c.tipo === "feedback_no" || c.confianza === "baja";
