import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import InspectModule from "docxtemplater/js/inspect-module.js";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { flotaInfo, type Chopper } from "@/lib/flota";
import { explicarErrorPlantilla } from "@/lib/documentos-plantilla";

export type DocumentoModelo = Database["public"]["Tables"]["documento_modelos"]["Row"];
export type ChopperDocumento = Database["public"]["Tables"]["chopper_documentos"]["Row"];

// Datos que se rellenan solos desde la ficha del chopper. En el Word se escriben entre llaves: {nombre}, {cedula}…
// Cualquier otra llave del modelo se pide al generar el documento.
export const CAMPOS_AUTOMATICOS = [
  { campo: "nombre", ayuda: "Nombre completo", ejemplo: "María Pérez" },
  { campo: "cedula", ayuda: "Cédula con formato", ejemplo: "V-12.345.678" },
  { campo: "cedula_numero", ayuda: "Cédula solo números", ejemplo: "12345678" },
  { campo: "whatsapp", ayuda: "Teléfono / WhatsApp", ejemplo: "0414-1234567" },
  { campo: "correo", ayuda: "Correo", ejemplo: "maria@correo.com" },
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
export const esAutomatico = (campo: string) => AUTOMATICOS.has(campo);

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

// Valores automáticos para un chopper (se pueden corregir en el formulario antes de generar).
export function valoresChopper(c: Chopper): Record<string, string> {
  const { dia, mes, anio } = hoyCaracas();
  const cedula = (c.cedula ?? "").replace(/\D/g, "");
  const flota = flotaInfo(c.flota);
  return {
    nombre: c.nombre ?? "",
    cedula: cedula ? `V-${Number(cedula).toLocaleString("es-VE")}` : "",
    cedula_numero: cedula,
    whatsapp: c.whatsapp ?? "",
    correo: c.correo ?? "",
    codigo: c.codigo ?? "",
    flota: flota.nombre,
    ciudad: flota.codigo.endsWith("G") ? "Guarenas-Guatire" : "Caracas",
    vehiculo: c.vehiculo ?? "",
    tipo: c.tipo ?? "",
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

// Lee un .docx y devuelve las llaves que contiene. Lanza un error explicado si el archivo o las llaves están mal.
export function detectarCampos(archivo: ArrayBuffer): string[] {
  try {
    const inspector = new InspectModule();
    new Docxtemplater(new PizZip(archivo), {
      paragraphLoop: true,
      linebreaks: true,
      modules: [inspector],
    });
    return Object.keys(inspector.getAllTags());
  } catch (e) {
    throw new Error(explicarErrorPlantilla(e));
  }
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

export function useDocumentosChopper(chopperId: string) {
  return useQuery({
    queryKey: ["chopper_documentos", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chopper_documentos")
        .select("*")
        .eq("chopper_id", chopperId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

// Descarga un archivo privado del bucket «documentos» con un enlace temporal.
export async function descargarDocumento(path: string, nombre: string) {
  const { data, error } = await supabase.storage
    .from("documentos")
    .createSignedUrl(path, 60, { download: nombre });
  if (error || !data) throw new Error("No se pudo descargar el archivo.");
  const a = document.createElement("a");
  a.href = data.signedUrl;
  a.download = nombre;
  a.click();
}
