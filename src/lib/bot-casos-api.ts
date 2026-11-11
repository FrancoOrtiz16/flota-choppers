// Reglas de la API del bot de Slack de Soporte (/api/public/bot-casos). Sin dependencias del servidor para poder probarlas.

export const TIPOS_CONSULTA = ["consulta", "ver_caso", "feedback_ok", "feedback_no", "incidencia"] as const;
export type TipoConsulta = (typeof TIPOS_CONSULTA)[number];

export const COLUMNAS_CASO =
  "id, orden, titulo, seccion, aplica_a, ejemplos, pedido, registro, porque, guion, alerta, nivel, escalera_fijo, escalera_regular, si_reporto, anexo_b, tipo_flota, updated_at";

export class ErrorBot extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

// Comparación en tiempo constante (igual que mismoSecreto() de bot-incidencias).
export function mismoSecreto(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return dif === 0;
}

const texto = (v: unknown, max: number, campo: string) => {
  if (v == null || v === "") return null;
  if (typeof v !== "string") throw new ErrorBot(`${campo} debe ser texto.`);
  const t = v.trim();
  if (t.length > max) throw new ErrorBot(`${campo} admite como máximo ${max} caracteres.`);
  return t || null;
};

export type FilaConsulta = {
  tipo: TipoConsulta; consulta_id: string | null; usuario: string | null; canal: string | null;
  mensaje: string | null; caso_id: string | null; score: number | null; confianza: string | null;
};

// Solo toma las claves conocidas; id y created_at los pone la base.
export function validarConsulta(c: unknown): FilaConsulta {
  if (!c || typeof c !== "object" || Array.isArray(c)) throw new ErrorBot("Falta el objeto consulta.");
  const o = c as { [K in "tipo" | "consulta_id" | "usuario" | "canal" | "mensaje" | "caso_id" | "score" | "confianza"]?: unknown };
  const tipo = typeof o.tipo === "string" ? o.tipo.trim() : "";
  if (!tipo) throw new ErrorBot(`tipo es obligatorio: ${TIPOS_CONSULTA.join(", ")}.`);
  if (!(TIPOS_CONSULTA as readonly string[]).includes(tipo)) throw new ErrorBot(`tipo debe ser uno de: ${TIPOS_CONSULTA.join(", ")}.`);
  let score: number | null = null;
  if (o.score != null) {
    if (typeof o.score !== "number" || !Number.isFinite(o.score)) throw new ErrorBot("score debe ser un número finito o null.");
    score = o.score;
  }
  return {
    tipo: tipo as TipoConsulta,
    consulta_id: texto(o.consulta_id, 120, "consulta_id"),
    usuario: texto(o.usuario, 120, "usuario"),
    canal: texto(o.canal, 120, "canal"),
    mensaje: texto(o.mensaje, 4000, "mensaje"),
    caso_id: texto(o.caso_id, 40, "caso_id"),
    score,
    confianza: texto(o.confianza, 20, "confianza"),
  };
}
