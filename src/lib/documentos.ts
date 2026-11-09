import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { flotaInfo, type Chopper } from "@/lib/flota";
import { useChoppers } from "@/lib/operaciones";
import { claveCampo, nombreDocumento } from "@/lib/documentos-plantilla";
import { leerCamposPdf, rellenarPdf } from "@/lib/documentos-pdf";

export { claveCampo, leerCamposPdf };

export type DocumentoModelo = Database["public"]["Tables"]["documento_modelos"]["Row"];
export type ChopperDocumento = Database["public"]["Tables"]["chopper_documentos"]["Row"];

// Datos que se rellenan solos al elegir un chopper o un candidato de Reclutamiento. En el PDF rellenable son los
// nombres de los campos del formulario: nombre, cedula… Cualquier otro campo (y los que la persona no tenga) se pide al generar.
export const CAMPOS_AUTOMATICOS = [
  { campo: "nombre", ayuda: "Nombre completo", ejemplo: "María Pérez" },
  { campo: "cedula", ayuda: "Cédula con formato", ejemplo: "V-12.345.678" },
  { campo: "cedula_numero", ayuda: "Cédula solo números", ejemplo: "12345678" },
  { campo: "whatsapp", ayuda: "Teléfono / WhatsApp", ejemplo: "0414-1234567" },
  { campo: "correo", ayuda: "Correo", ejemplo: "maria@correo.com" },
  { campo: "direccion", ayuda: "Dirección (del candidato)", ejemplo: "Av. Principal, Caracas" },
  { campo: "codigo", ayuda: "Código del chopper", ejemplo: "MC-012" },
  { campo: "flota", ayuda: "Flota", ejemplo: "Motos Caracas" },
  { campo: "ciudad", ayuda: "Ciudad de la flota", ejemplo: "Caracas" },
  { campo: "vehiculo", ayuda: "Vehículo", ejemplo: "Moto" },
  { campo: "tipo", ayuda: "Fijo o Regular", ejemplo: "Fijo" },
  { campo: "fecha", ayuda: "Fecha de hoy en letras", ejemplo: "8 de octubre de 2026" },
  { campo: "fecha_corta", ayuda: "Fecha de hoy", ejemplo: "08/10/2026" },
  { campo: "dia", ayuda: "Día de hoy", ejemplo: "8" },
  { campo: "mes", ayuda: "Mes de hoy en letras", ejemplo: "octubre" },
  { campo: "anio", ayuda: "Año", ejemplo: "2026" },
] as const;
const AUTOMATICOS = new Set<string>(CAMPOS_AUTOMATICOS.map((c) => c.campo));
export const esAutomatico = (campo: string) => AUTOMATICOS.has(claveCampo(campo));

const hoyCaracas = () => {
  const partes = new Intl.DateTimeFormat("es-VE", {
    timeZone: "America/Caracas",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(new Date());
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  return { dia: v("day"), mes: v("month"), anio: v("year") };
};

const cedulas = (valor: string | null | undefined) => {
  const n = (valor ?? "").replace(/\D/g, "");
  return { cedula: n ? `V-${Number(n).toLocaleString("es-VE")}` : "", cedula_numero: n };
};

// Fecha de hoy en los formatos que admiten los modelos.
export function valoresFecha(): Record<string, string> {
  const { dia, mes, anio } = hoyCaracas();
  return {
    fecha: `${dia} de ${mes} de ${anio}`,
    fecha_corta: new Intl.DateTimeFormat("es-VE", {
      timeZone: "America/Caracas",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date()),
    dia,
    mes,
    anio,
  };
}

// Candidato de Reclutamiento que todavía no es chopper.
export function valoresCandidato(c: {
  nombre: string;
  cedula: string;
  telefono: string;
  correo: string;
  direccion: string;
  vehiculo: string;
  zona: string;
  zona_asignada: string;
  vehiculo_marca?: string | null;
  vehiculo_modelo?: string | null;
}): Record<string, string> {
  const marcaModelo = [c.vehiculo_marca, c.vehiculo_modelo].map((s) => (s ?? "").trim()).filter(Boolean).join(" ");
  return {
    nombre: c.nombre,
    ...cedulas(c.cedula),
    whatsapp: c.telefono,
    correo: c.correo,
    direccion: c.direccion,
    vehiculo: marcaModelo || c.vehiculo,
    ciudad: c.zona_asignada.trim() || c.zona,
    ...valoresFecha(),
  };
}

// Valores automáticos para un chopper (se pueden corregir en el formulario antes de generar).
export function valoresChopper(c: Chopper): Record<string, string> {
  const flota = flotaInfo(c.flota);
  return {
    nombre: c.nombre ?? "",
    ...cedulas(c.cedula),
    whatsapp: c.whatsapp ?? "",
    correo: c.correo ?? "",
    codigo: c.codigo ?? "",
    flota: flota.nombre,
    ciudad: flota.codigo.endsWith("G") ? "Guarenas-Guatire" : "Caracas",
    vehiculo: c.vehiculo ?? "",
    tipo: c.tipo ?? "",
    ...valoresFecha(),
  };
}

// Tipo de modelo (columna documento_modelos.tipo).
export const esSoloDescarga = (m: Pick<DocumentoModelo, "tipo">) => m.tipo === "solo_descarga";
export const esPdfRellenable = (m: Pick<DocumentoModelo, "tipo">) => m.tipo === "pdf_rellenable";
// Modelos .docx con llaves: el PDF lo convierte ConvertAPI en el servidor; «Descargar Word lleno» es el respaldo.
export const esWord = (m: Pick<DocumentoModelo, "tipo">) => m.tipo === "word";

// Respaldo cuando ConvertAPI falla: el Word del modelo con las llaves llenas, en el navegador (no queda en el historial).
export async function descargarWordLleno(modelo: Pick<DocumentoModelo, "nombre" | "archivo_path">, destinatario: string, valores: Record<string, string>) {
  const { data: archivo, error } = await supabase.storage.from("documentos").download(modelo.archivo_path);
  if (error || !archivo) throw new Error("No se pudo leer el archivo del modelo.");
  const { rellenarDocx, MIME_DOCX } = await import("@/lib/documentos-word");
  const docx = rellenarDocx(await archivo.arrayBuffer(), valores);
  const url = URL.createObjectURL(new Blob([docx as BlobPart], { type: MIME_DOCX }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nombreDocumento(modelo.nombre, destinatario)}.docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Genera el PDF de un modelo rellenable para una persona, todo en el navegador, y lo deja en «PDF generados».
// RLS decide quién puede leer el modelo, subir el PDF y registrarlo; el modelo original no se toca.
export async function generarPdfRellenable(p: {
  modelo: Pick<DocumentoModelo, "id" | "nombre" | "archivo_path" | "tipo" | "activo">;
  destinatario: string;
  chopperId?: string | undefined;
  candidatoId?: string | undefined;
  valores: Record<string, string>;
}) {
  if (!p.modelo.activo) throw new Error("El modelo está desactivado.");
  if (!esPdfRellenable(p.modelo)) throw new Error("Este modelo no es un PDF rellenable.");
  const { data: archivo, error: eA } = await supabase.storage.from("documentos").download(p.modelo.archivo_path);
  if (eA || !archivo) throw new Error("No se pudo leer el archivo del modelo.");
  const pdf = await rellenarPdf(await archivo.arrayBuffer(), p.valores);
  const nombre = nombreDocumento(p.modelo.nombre, p.destinatario);
  const pdfPath = `generados/${crypto.randomUUID()}.pdf`;
  const { error: eS } = await supabase.storage
    .from("documentos")
    .upload(pdfPath, new Blob([pdf as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf" });
  if (eS) throw new Error("No se pudo guardar el PDF.");
  // En el historial los datos quedan con su nombre de dato (nombre, correo…), como los usa el correo.
  const guardados = Object.fromEntries(Object.entries(p.valores).map(([k, v]) => [claveCampo(k), v]));
  const { error: eD } = await supabase.from("chopper_documentos").insert({
    modelo_id: p.modelo.id,
    chopper_id: p.chopperId ?? null,
    candidato_id: p.candidatoId ?? null,
    destinatario: p.destinatario,
    nombre,
    pdf_path: pdfPath,
    valores: guardados,
  });
  if (eD) throw new Error(eD.message.includes("row-level security") ? "No tienes permiso para generar documentos." : "No se pudo registrar el PDF.");
  return { pdfPath, nombre: `${nombre}.pdf` };
}

// Personas para las que se genera un documento o se envía un correo: candidatos de Reclutamiento o choppers.
export type OrigenPersona = "candidato" | "chopper";
export type Persona = {
  id: string;
  origen: OrigenPersona;
  nombre: string;
  detalle: string;
  valores: Record<string, string>;
};
export function usePersonas(origen: OrigenPersona | "manual", enabled: boolean): Persona[] {
  const { data: choppers } = useChoppers();
  const { data: candidatos } = useQuery({
    queryKey: ["candidatos", "para-documentos"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("candidatos")
        .select(
          "id, nombre, cedula, telefono, correo, direccion, vehiculo, vehiculo_marca, vehiculo_modelo, zona, zona_asignada, etapa",
        )
        .neq("etapa", "Descartado")
        .order("fecha_registro", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data;
    },
  });
  if (origen === "candidato")
    return (candidatos ?? []).map((c) => ({
      id: c.id,
      origen,
      nombre: c.nombre,
      detalle: [c.cedula && `V-${c.cedula}`, c.zona_asignada || c.zona, c.etapa]
        .filter(Boolean)
        .join(" · "),
      valores: valoresCandidato(c),
    }));
  if (origen === "chopper")
    return (choppers ?? [])
      .filter((c) => c.estado !== "Retirado")
      .map((c) => ({
        id: c.id!,
        origen,
        nombre: c.nombre ?? "",
        detalle: [c.codigo, c.cedula && `V-${c.cedula}`, c.estado].filter(Boolean).join(" · "),
        valores: valoresChopper(c as Chopper),
      }));
  return [];
}

// Nombre con el que se descarga o adjunta un PDF generado. Los viejos se guardaron como «Contrato Chopper Regular - …»:
// se usa el nombre actual.
export function nombrePdfGenerado(
  d: Pick<ChopperDocumento, "modelo_id" | "destinatario" | "nombre">,
  modelos: Pick<DocumentoModelo, "id" | "nombre">[] | undefined,
) {
  const modelo = modelos?.find((m) => m.id === d.modelo_id)?.nombre;
  return `${modelo && d.destinatario ? nombreDocumento(modelo, d.destinatario) : d.nombre}.pdf`;
}

export function useModelos() {
  return useQuery({
    queryKey: ["documento_modelos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("documento_modelos").select("*").order("nombre");
      if (error) throw error;
      return data;
    },
  });
}

// Historial de PDFs generados (los más recientes primero).
export function useDocumentosGenerados() {
  return useQuery({
    queryKey: ["chopper_documentos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chopper_documentos")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data;
    },
  });
}

// Descarga un archivo privado del bucket «documentos». Se baja como blob y el nombre lo pone el navegador:
// con el enlace «download» de Supabase los acentos llegaban codificados («Jes%C3%BAs»).
export async function descargarDocumento(path: string, nombre: string) {
  const { data, error } = await supabase.storage.from("documentos").download(path);
  if (error || !data) throw new Error("No se pudo descargar el archivo.");
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
