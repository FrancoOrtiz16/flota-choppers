import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { nombreDocumento } from "@/lib/documentos-plantilla";

// Genera el PDF de un modelo para una persona: un chopper, un candidato de Reclutamiento o datos escritos a mano.
// Todo con la sesión del usuario, así RLS decide quién puede leer el modelo, subir el PDF y registrarlo.
// El modelo original no se toca: se rellena una copia en memoria.
export const generarDocumento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        modeloId: z.string().uuid(),
        destinatario: z.string().trim().min(2).max(200),
        chopperId: z.string().uuid().optional(),
        candidatoId: z.string().uuid().optional(),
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
    if (modelo.archivo_path.toLowerCase().endsWith(".pdf"))
      throw new Error("Este documento es solo de descarga: no se genera para una persona.");

    const { data: archivo, error: eA } = await sb.storage
      .from("documentos")
      .download(modelo.archivo_path);
    if (eA || !archivo) throw new Error("No se pudo leer el archivo del modelo.");
    const nombre = nombreDocumento(modelo.nombre, data.destinatario);
    const pdf = await docxAPdf(rellenarDocx(await archivo.arrayBuffer(), data.valores), nombre);

    const pdfPath = `generados/${crypto.randomUUID()}.pdf`;
    const { error: eS } = await sb.storage
      .from("documentos")
      .upload(pdfPath, pdf, { contentType: "application/pdf" });
    if (eS) throw new Error("No se pudo guardar el PDF.");
    const { error: eD } = await sb.from("chopper_documentos").insert({
      modelo_id: modelo.id,
      chopper_id: data.chopperId ?? null,
      candidato_id: data.candidatoId ?? null,
      destinatario: data.destinatario,
      nombre,
      pdf_path: pdfPath,
      valores: data.valores,
      generado_por: context.userId,
    });
    if (eD) throw new Error(eD.message);
    return { pdfPath, nombre: `${nombre}.pdf` };
  });

// Para avisar en pantalla si falta la clave de ConvertAPI antes de intentar generar.
export const estadoConversion = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { conversionConfigurada } = await import("@/lib/documentos.server");
    return { configurada: conversionConfigurada() };
  });
