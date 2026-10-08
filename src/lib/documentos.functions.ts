import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Genera el PDF de un modelo para un chopper. Todo con la sesión del usuario, así RLS decide quién puede leer el modelo,
// subir el PDF y registrarlo en la ficha. El modelo original no se toca: se rellena una copia en memoria.
export const generarDocumento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        modeloId: z.string().uuid(),
        chopperId: z.string().uuid(),
        valores: z.record(z.string(), z.string().max(2000)),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { rellenarDocx, docxAPdf } = await import("@/lib/documentos.server");
    const sb = context.supabase;

    const { data: modelo, error: eM } = await sb
      .from("documento_modelos")
      .select("id, nombre, archivo_path, activo")
      .eq("id", data.modeloId)
      .maybeSingle();
    if (eM) throw new Error(eM.message);
    if (!modelo || !modelo.activo) throw new Error("El modelo no existe o está desactivado.");
    const { data: chopper, error: eC } = await sb
      .from("choppers")
      .select("id, nombre, codigo")
      .eq("id", data.chopperId)
      .maybeSingle();
    if (eC) throw new Error(eC.message);
    if (!chopper) throw new Error("No se encontró el chopper.");

    const { data: archivo, error: eA } = await sb.storage
      .from("documentos")
      .download(modelo.archivo_path);
    if (eA || !archivo) throw new Error("No se pudo leer el archivo del modelo.");
    const nombre = `${modelo.nombre} - ${chopper.nombre} (${chopper.codigo})`
      .replace(/[\\/:*?"<>|]+/g, " ")
      .trim();
    const pdf = await docxAPdf(rellenarDocx(await archivo.arrayBuffer(), data.valores), nombre);

    const pdfPath = `choppers/${chopper.id}/${crypto.randomUUID()}.pdf`;
    const { error: eS } = await sb.storage
      .from("documentos")
      .upload(pdfPath, pdf, { contentType: "application/pdf" });
    if (eS) throw new Error("No se pudo guardar el PDF.");
    const { data: doc, error: eD } = await sb
      .from("chopper_documentos")
      .insert({
        chopper_id: chopper.id,
        modelo_id: modelo.id,
        nombre,
        pdf_path: pdfPath,
        valores: data.valores,
        generado_por: context.userId,
      })
      .select("id")
      .single();
    if (eD) throw new Error(eD.message);
    return { id: doc.id, pdfPath, nombre: `${nombre}.pdf` };
  });

// Para avisar en pantalla si falta la clave de ConvertAPI antes de intentar generar.
export const estadoConversion = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { conversionConfigurada } = await import("@/lib/documentos.server");
    return { configurada: conversionConfigurada() };
  });
