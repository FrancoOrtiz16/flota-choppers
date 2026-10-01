// Lectura de la hoja de reclutamiento (Excel, Google Sheets o CSV).
// Se usa igual en el servidor (sincronización automática) y en el navegador (carga manual de un archivo).
// No depende de nombres de columna exactos: reconoce los encabezados más comunes de Google Forms / Microsoft Forms.
import * as XLSX from "xlsx";
import { ETAPAS, tipoDocumento, type Documento, type Etapa } from "@/lib/reclutamiento-campos";

export * from "@/lib/reclutamiento-campos";

export type FilaCandidato = {
  clave: string;
  fila_excel: number;
  nombre: string;
  cedula: string;
  telefono: string;
  correo: string;
  zona: string;
  direccion: string;
  vehiculo: string;
  // «¿Has trabajado con entregas antes?»: true / false; null si no respondió o no se entiende.
  experiencia: boolean | null;
  // Empresas y tiempo trabajado en ellas, si lo indicó.
  experiencia_detalle: string;
  documentos: Documento[];
  datos_extra: Record<string, string>;
  fecha_registro: string | null;
  etapa_excel: Etapa | null;
};
export type LecturaHoja = { filas: FilaCandidato[]; columnas: Record<string, string>; sinNombre: number };

// Topes de seguridad muy por encima de una hoja real: antes eran 5000 filas y se perdían las más recientes (van al final).
export const MAX_FILAS = 50_000;
export const MAX_BYTES = 40 * 1024 * 1024;
export const TEXTO_MAX_BYTES = "40 MB";

const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Campo → palabras que lo identifican en el encabezado (ya normalizado). El orden define la prioridad.
// Si varias columnas encajan en un campo (p. ej. dos «Nombres y apellidos»), se usa la primera que tenga valor.
const CAMPOS: { campo: keyof FilaCandidato | "apellido" | "tipo_cedula"; exactos?: string[]; contiene: string[]; excluye?: string[] }[] = [
  { campo: "fecha_registro", exactos: ["fecha", "timestamp"], contiene: ["marca temporal", "fecha de registro", "fecha registro", "hora de finalizacion", "hora de inicio"] },
  { campo: "tipo_cedula", contiene: ["tipo de cedula"] },
  { campo: "cedula", exactos: ["ci", "c i", "dni"], contiene: ["cedula", "documento de identidad", "identificacion"], excluye: ["tipo"] },
  { campo: "correo", contiene: ["correo", "email", "e mail"] },
  { campo: "telefono", contiene: ["telefon", "whatsapp", "celular", "movil", "numero de contacto"] },
  { campo: "apellido", contiene: ["apellido"], excluye: ["nombre"] },
  { campo: "nombre", exactos: ["candidato", "chopper", "postulante"], contiene: ["nombre"], excluye: ["empresa", "usuario"] },
  { campo: "zona", contiene: ["zona", "sector", "ciudad", "municipio", "parroquia", "ubicacion", "sede"] },
  { campo: "direccion", contiene: ["direccion", "reside", "residencia", "domicilio"] },
  { campo: "etapa_excel", exactos: ["tipo", "estado", "estatus", "status"], contiene: ["etapa", "proceso", "estatus", "tipo de registro", "tipo de solicitud"] },
  { campo: "vehiculo", contiene: ["tipo de vehiculo", "vehiculo", "transporte"], excluye: ["placa", "segundo", "ano"] },
  // «De ser afirmativa su respuesta anterior, indique nombre de la(s) empresa(s) y duración…» va antes que la pregunta sí/no.
  { campo: "experiencia_detalle", contiene: ["afirmativa", "empresa", "donde has trabajado", "donde trabajaste", "en que tienes experiencia", "experiencia previa en"] },
  { campo: "experiencia", contiene: ["trabajado con entregas", "has trabajado", "trabajado antes", "experiencia", "has sido repartidor", "has sido delivery"] },
];

const LUGARES_GUARENAS_GUATIRE = ["guarenas", "guatire", "araira", "trapichito", "menca de leoni", "oropeza castillo", "castillejo", "valle arriba guatire"];
const LUGARES_CARACAS = [
  "caracas", "distrito capital", "libertador", "chacao", "baruta", "el hatillo", "sucre", "petare", "catia", "el valle", "caricuao", "antimano",
  "la vega", "coche", "montalban", "el paraiso", "la candelaria", "san bernardino", "sabana grande", "chacaito", "altamira", "los palos grandes",
  "la castellana", "las mercedes", "chuao", "el cafetal", "santa fe", "prados del este", "la trinidad", "el recreo", "bello monte", "los chaguaramos",
  "santa monica", "la california", "los ruices", "la urbina", "boleita", "palo verde", "macaracuay", "terrazas del avila", "los dos caminos",
  "23 de enero", "san martin", "propatria", "la pastora", "san agustin", "el junquito", "la yaguara", "santa rosalia", "el cementerio",
  "los rosales", "valle abajo", "el llanito", "mariches", "filas de mariches", "caurimare", "colinas de bello monte",
  "el marques", "los cortijos", "la carlota", "campo claro", "los naranjos", "la boyera",
];

export function inferirZona(direccion: string): string {
  const n = ` ${normalizar(direccion)} `;
  if (!n.trim()) return "";
  const hay = (lugares: string[]) => lugares.some((l) => n.includes(` ${l} `));
  // Guarenas-Guatire primero: una dirección puede decir «vía Caracas» sin ser de Caracas.
  if (hay(LUGARES_GUARENAS_GUATIRE)) return "Guarenas-Guatire";
  if (hay(LUGARES_CARACAS)) return "Caracas";
  return "";
}

const URL_RE = /https?:\/\/[^\s,;"'<>]+/gi;

export function normalizarEtapa(v: string): Etapa | null {
  const n = normalizar(v);
  if (!n) return null;
  if (n.includes("capacit") || n.includes("induccion") || n.includes("formacion")) return "Capacitación";
  if (n.includes("entrevist")) return "Entrevista";
  if (n.includes("aprob") || n.includes("contratad") || n.includes("ingres")) return "Aprobado";
  if (n.includes("descart") || n.includes("rechaz") || n.includes("no apto")) return "Descartado";
  if (n.includes("propuest") || n.includes("postul") || n.includes("solicitud") || n.includes("nuevo") || n.includes("registro")) return "Propuesta";
  return null;
}

// Sí / No de la pregunta de experiencia. Si escribió dónde trabajó, cuenta como experiencia aunque no marcara «Sí».
function experienciaDe(respuesta: string, detalle: string): { experiencia: boolean | null; experiencia_detalle: string } {
  const r = normalizar(respuesta);
  const d = detalle.replace(/\s+/g, " ").trim();
  const sinDetalle = !d || /^(no|ninguna?|n a|na|-+|\.+)$/.test(normalizar(d));
  let experiencia: boolean | null = null;
  if (/^(si|yes|s)\b/.test(r) || r.includes("si he") || r.includes("si tengo")) experiencia = true;
  else if (/^(no|nunca|ninguna?)\b/.test(r)) experiencia = false;
  else if (r) experiencia = true; // respondió con texto libre («2 años en Yummy»)
  if (experiencia === null && !sinDetalle) experiencia = true;
  // «Sí, 2 años en Yummy» en la misma pregunta: el texto después del «sí» también es el detalle.
  const textoLibre = respuesta.trim().replace(/^(s[ií]|yes)(?=$|[\s,.:;-])[\s,.:;-]*/i, "").trim();
  return { experiencia, experiencia_detalle: !sinDetalle ? d : experiencia && textoLibre ? textoLibre : "" };
}

function normalizarTelefono(v: string): string {
  const d = v.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("58")) return "0" + d.slice(2);
  if (d.length === 10 && d.startsWith("4")) return "0" + d;
  return d.length >= 7 ? d : v.trim();
}

// Fechas escritas como texto: 30/09/2026 14:05[:10] (día primero, como en Venezuela) o ISO. Hora de Caracas.
const FECHA_TEXTO_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s*m\.?)?)?$/i;
type OrdenFecha = "dia-mes" | "mes-dia";

// Una hoja de Google en formato de EE. UU. exporta 9/30/2026 (mes primero). Se decide mirando toda la columna:
// si algún valor tiene el segundo número mayor que 12, la columna es mes/día; si no, día/mes (Venezuela).
function ordenFechas(textos: string[]): OrdenFecha {
  let mesDia = false;
  for (const t of textos) {
    const m = FECHA_TEXTO_RE.exec(t.trim());
    if (!m) continue;
    if (Number(m[1]) > 12) return "dia-mes";
    if (Number(m[2]) > 12) mesDia = true;
  }
  return mesDia ? "mes-dia" : "dia-mes";
}

function fechaDeTexto(v: string, orden: OrdenFecha = "dia-mes"): string | null {
  const t = v.trim();
  if (!t) return null;
  const m = FECHA_TEXTO_RE.exec(t);
  if (m) {
    const [, p1 = "", p2 = "", anio = "", h = "0", mi = "0", s = "0"] = m;
    const [d, mes] = orden === "mes-dia" ? [p2, p1] : [p1, p2];
    const a = anio.length === 2 ? "20" + anio : anio;
    const ampm = m[7]?.toLowerCase().replace(/[^ap]/g, "");
    let hora = Number(h);
    if (ampm === "p" && hora < 12) hora += 12;
    if (ampm === "a" && hora === 12) hora = 0;
    const iso = `${a}-${mes.padStart(2, "0")}-${d.padStart(2, "0")}T${String(hora).padStart(2, "0")}:${mi}:${s.padStart(2, "0")}-04:00`;
    return Number.isNaN(new Date(iso).getTime()) ? null : new Date(iso).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) {
    const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(t) || t.length === 10 ? t : `${t}-04:00`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

// Excel guarda fechas como número de días desde 1899-12-30, sin zona horaria; se interpretan en hora de Caracas (UTC−4).
function fechaDeSerial(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(Math.round((n - 25569) * 86_400_000) + 4 * 3_600_000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Un formato de número es de fecha si usa d, m o y fuera de textos literales y colores ([Red], "texto").
const esFormatoFecha = (z: string) => z !== "General" && /[dmy]/i.test(z.replace(/\[[^\]]*\]|"[^"]*"|\\./g, ""));

function esBinario(bytes: Uint8Array) {
  return (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf);
}

function libroDesdeBytes(bytes: Uint8Array): XLSX.WorkBook {
  // cellNF conserva el formato de la celda para reconocer fechas guardadas como número de serie.
  if (esBinario(bytes)) return XLSX.read(bytes, { type: "array", cellNF: true });
  const texto = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
  if (/^\s*<(!doctype|html)/i.test(texto)) {
    throw new Error("El enlace devolvió una página web en lugar de la hoja. Verifica que esté compartida como «Cualquier persona con el enlace».");
  }
  // raw: los CSV se leen como texto para no confundir 05/09 (día/mes) con formato de EE. UU.
  return XLSX.read(texto, { type: "string", raw: true });
}

type Celda = { texto: string; fecha: string | null };

function leerCeldas(hoja: XLSX.WorkSheet): Celda[][] {
  if (!hoja["!ref"]) return [];
  const rango = XLSX.utils.decode_range(hoja["!ref"]);
  const filas: Celda[][] = [];
  if (rango.e.r - rango.s.r > MAX_FILAS) throw new Error(`La hoja tiene más de ${MAX_FILAS} filas; divídela o archiva las antiguas.`);
  for (let r = rango.s.r; r <= rango.e.r; r++) {
    const fila: Celda[] = [];
    for (let c = rango.s.c; c <= rango.e.c; c++) {
      const cel = hoja[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      if (!cel || cel.v == null) { fila.push({ texto: "", fecha: null }); continue; }
      // Un hipervínculo en la celda cuenta como documento aunque el texto visible sea otro.
      const enlace = cel.l?.Target && /^https?:/i.test(cel.l.Target) ? cel.l.Target : "";
      if (cel.t === "n" && typeof cel.z === "string" && esFormatoFecha(cel.z)) {
        const f = fechaDeSerial(Number(cel.v));
        fila.push({ texto: cel.w ?? String(cel.v), fecha: f });
      } else if (cel.t === "d" && cel.v instanceof Date) {
        fila.push({ texto: cel.v.toISOString(), fecha: cel.v.toISOString() });
      } else {
        const texto = String(cel.w ?? cel.v).trim();
        fila.push({ texto: enlace && !texto.includes(enlace) ? `${texto} ${enlace}`.trim() : texto, fecha: null });
      }
    }
    filas.push(fila);
  }
  return filas;
}

export function interpretarHoja(bytes: Uint8Array): LecturaHoja {
  if (bytes.byteLength > MAX_BYTES) throw new Error(`La hoja supera los ${TEXTO_MAX_BYTES}.`);
  const libro = libroDesdeBytes(bytes);
  const hoja = libro.Sheets[libro.SheetNames[0] ?? ""];
  if (!hoja) throw new Error("La hoja está vacía.");
  const celdas = leerCeldas(hoja);
  const inicio = celdas.findIndex((f) => f.filter((c) => c.texto).length >= 2);
  if (inicio < 0) throw new Error("No se encontró la fila de encabezados.");

  const encabezados = (celdas[inicio] ?? []).map((c, i) => c.texto || `Columna ${i + 1}`);
  const cuerpo = celdas.slice(inicio + 1).map((f, i) => ({ fila: inicio + i + 2, celdas: f })).filter((f) => f.celdas.some((c) => c.texto));

  // Columnas con enlaces = documentos (así llegan los archivos subidos en Google Forms / Microsoft Forms).
  const esDocumento = encabezados.map((_, c) => cuerpo.some((f) => /https?:\/\//i.test(f.celdas[c]?.texto ?? "")));

  const asignadas = new Map<string, number[]>();
  const usadas = new Set<number>();
  for (const def of CAMPOS) {
    const cols = encabezados.flatMap((h, c) => {
      if (usadas.has(c) || esDocumento[c]) return [];
      const n = normalizar(h);
      if (def.excluye?.some((k) => n.includes(k))) return [];
      return (def.exactos ?? []).includes(n) || def.contiene.some((k) => n.includes(k)) ? [c] : [];
    });
    if (cols.length) { asignadas.set(def.campo, cols); cols.forEach((c) => usadas.add(c)); }
  }
  const columnas: Record<string, string> = Object.fromEntries([...asignadas].map(([campo, cols]) => [campo, cols.map((c) => encabezados[c] ?? "").join(" / ")]));

  const celdaDe = (celdas: Celda[], campo: string) => (asignadas.get(campo) ?? []).map((c) => celdas[c]).find((x) => x?.texto.trim());
  const valor = (celdas: Celda[], campo: string) => celdaDe(celdas, campo)?.texto.trim() ?? "";

  const orden = ordenFechas(cuerpo.flatMap(({ celdas: cs }) => (asignadas.get("fecha_registro") ?? []).map((c) => cs[c]?.texto ?? "")));

  let sinNombre = 0;
  const filas: FilaCandidato[] = [];
  for (const { fila, celdas: cs } of cuerpo) {
    const apellido = valor(cs, "apellido");
    const nombreBase = valor(cs, "nombre");
    const nombre = [nombreBase, apellido && !normalizar(nombreBase).includes(normalizar(apellido)) ? apellido : ""].filter(Boolean).join(" ").replace(/\s+/g, " ");
    if (nombre.length < 2) { sinNombre++; continue; }

    const numeroCedula = valor(cs, "cedula").replace(/[^0-9]/g, "");
    const tipoCedula = /^[VEJPG]/i.exec(valor(cs, "tipo_cedula") || valor(cs, "cedula"))?.[0].toUpperCase() ?? "";
    const cedula = numeroCedula && tipoCedula ? `${tipoCedula}-${numeroCedula}` : numeroCedula;
    const correo = valor(cs, "correo").toLowerCase();
    const telefono = normalizarTelefono(valor(cs, "telefono"));
    const celFecha = celdaDe(cs, "fecha_registro");
    const fecha = celFecha ? (celFecha.fecha ?? fechaDeTexto(celFecha.texto, orden)) : null;
    const direccion = valor(cs, "direccion").replace(/\s+/g, " ");

    const documentos: Documento[] = [];
    const datos_extra: Record<string, string> = {};
    encabezados.forEach((h, c) => {
      const texto = cs[c]?.texto ?? "";
      if (!texto) return;
      if (esDocumento[c]) {
        const urls = [...new Set(texto.match(URL_RE) ?? [])];
        const { tipo, nombre: nombreDoc } = tipoDocumento(h);
        urls.forEach((url, i) => documentos.push({ nombre: urls.length > 1 ? `${nombreDoc} (${i + 1})` : nombreDoc, url, ...(tipo ? { tipo } : {}) }));
        const resto = texto.replace(URL_RE, "").replace(/[\s,;]+/g, " ").trim();
        if (resto) datos_extra[h] = resto;
      } else {
        datos_extra[h] = texto;
      }
    });

    const clave = numeroCedula.length >= 5 ? `ci:${numeroCedula}`
      : correo.includes("@") ? `mail:${correo}`
      : telefono.replace(/\D/g, "").length >= 7 ? `tel:${telefono.replace(/\D/g, "")}`
      : `nom:${normalizar(nombre)}`;

    filas.push({
      clave, fila_excel: fila, nombre, cedula, telefono, correo,
      zona: valor(cs, "zona").replace(/\s+/g, " ") || inferirZona(direccion),
      direccion,
      vehiculo: valor(cs, "vehiculo"),
      ...experienciaDe(valor(cs, "experiencia"), valor(cs, "experiencia_detalle")),
      documentos, datos_extra, fecha_registro: fecha,
      etapa_excel: normalizarEtapa(valor(cs, "etapa_excel")),
    });
  }
  return { filas, columnas, sinNombre };
}

