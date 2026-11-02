// Enlace público de entrega de documentos (/entrega/<token>). Solo servidor: usa service_role, así que
// cada operación valida primero el token y que el candidato siga en la etapa «Aprobado».
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ARCHIVOS_MAX_POR_DOCUMENTO, DOCUMENTOS_ENTREGA, PDF_MAX_BYTES } from "@/lib/reclutamiento-campos";
import type { Documento } from "@/lib/reclutamiento-campos";

const ETAPA_APROBADO = "Aprobado";
export const BUCKET_DOCUMENTOS = "documentos-choppers";

export type ArchivoEntregado = { id: string; archivo: string; fecha: string };
export type EstadoDocumento = { tipo: string; nombre: string; requerido: boolean; enHoja: boolean; archivos: ArchivoEntregado[] };
export type DatosEntrega = { nombre: string; documentos: EstadoDocumento[] };

const NO_VALIDO = "Este enlace no es válido o fue reemplazado. Pide uno nuevo a Choppi.";

async function candidatoDelToken(token: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) throw new Error(NO_VALIDO);
  const { data, error } = await supabaseAdmin.from("candidatos").select("id, nombre, etapa, documentos").eq("token_entrega", token).maybeSingle();
  if (error) throw new Error("No se pudo abrir el enlace. Intenta de nuevo en unos minutos.");
  if (!data) throw new Error(NO_VALIDO);
  if (data.etapa !== ETAPA_APROBADO) throw new Error("Este enlace ya no está activo. Si crees que es un error, escríbele a Choppi.");
  return data;
}

export async function obtenerEntrega(token: string): Promise<DatosEntrega> {
  const c = await candidatoDelToken(token);
  const { data: web, error } = await supabaseAdmin.from("candidato_documentos").select("id, tipo, archivo, created_at")
    .eq("candidato_id", c.id).order("created_at");
  if (error) throw new Error("No se pudo leer tus documentos. Intenta de nuevo.");
  const deHoja = new Set(((c.documentos ?? []) as Documento[]).map((d) => d.tipo));
  return {
    // Solo el primer nombre: el enlace puede reenviarse y no hace falta exponer más.
    nombre: c.nombre.trim().split(/\s+/)[0] ?? "",
    documentos: DOCUMENTOS_ENTREGA.map((d) => ({
      ...d,
      enHoja: deHoja.has(d.tipo),
      archivos: web.filter((w) => w.tipo === d.tipo).map((w) => ({ id: w.id, archivo: w.archivo, fecha: w.created_at })),
    })),
  };
}

// Cada archivo (un PDF o una foto ya convertida) se guarda por separado.
export async function subirDocumento(token: string, tipo: string, base64: string, origen: "pdf" | "imagen", archivo: string) {
  const c = await candidatoDelToken(token);
  const def = DOCUMENTOS_ENTREGA.find((d) => d.tipo === tipo);
  if (!def) throw new Error("Ese documento no se pide en este enlace.");
  const { count } = await supabaseAdmin.from("candidato_documentos").select("id", { count: "exact", head: true }).eq("candidato_id", c.id).eq("tipo", tipo);
  if ((count ?? 0) >= ARCHIVOS_MAX_POR_DOCUMENTO) throw new Error(`${def.nombre}: ya tiene ${ARCHIVOS_MAX_POR_DOCUMENTO} archivos. Quita alguno para subir otro.`);

  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
  if (bytes.byteLength > PDF_MAX_BYTES) throw new Error("El archivo supera los 10 MB.");
  // Firma de un PDF: «%PDF-».
  if (bytes.byteLength < 5 || String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") throw new Error("El archivo no es un PDF válido.");

  const ruta = `${c.id}/${tipo}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.pdf`;
  const subida = await supabaseAdmin.storage.from(BUCKET_DOCUMENTOS).upload(ruta, bytes, { contentType: "application/pdf", upsert: false });
  if (subida.error) throw new Error("No se pudo guardar el archivo. Intenta de nuevo.");

  const { error } = await supabaseAdmin.from("candidato_documentos").insert(
    { candidato_id: c.id, tipo, nombre: def.nombre, archivo: archivo.slice(0, 200), ruta, bytes: bytes.byteLength, origen },
  );
  if (error) {
    await supabaseAdmin.storage.from(BUCKET_DOCUMENTOS).remove([ruta]);
    throw new Error("No se pudo registrar el documento. Intenta de nuevo.");
  }
  return { ok: true as const };
}

// El candidato puede quitar un archivo suyo (p. ej. una foto borrosa) mientras el enlace esté activo.
export async function quitarDocumento(token: string, id: string) {
  const c = await candidatoDelToken(token);
  const { data, error } = await supabaseAdmin.from("candidato_documentos").delete().eq("id", id).eq("candidato_id", c.id).select("ruta").maybeSingle();
  if (error) throw new Error("No se pudo quitar el archivo. Intenta de nuevo.");
  if (!data) throw new Error("Ese archivo ya no está.");
  await supabaseAdmin.storage.from(BUCKET_DOCUMENTOS).remove([data.ruta]);
  return { ok: true as const };
}
