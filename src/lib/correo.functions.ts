import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Carpetas del bucket «documentos» que se pueden adjuntar: PDF generados, archivos subidos para el correo y los
// modelos de solo descarga (PDF). Los Word originales de los modelos no salen por correo.
const adjuntoPermitido = (path: string) =>
  /^(generados|choppers|correo)\//.test(path) ||
  (path.startsWith("modelos/") && path.toLowerCase().endsWith(".pdf"));

const correos = z.array(z.string().trim().toLowerCase().email()).max(30);

// Envía el correo desde el Gmail de Choppi con los adjuntos elegidos y deja el registro (también si falla).
// Solo administración: se comprueba antes de enviar y RLS lo vuelve a exigir al registrar.
export const enviarCorreo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        para: correos.min(1, "Agrega al menos un destinatario."),
        cc: correos,
        cco: correos,
        asunto: z.string().trim().min(1, "Escribe el asunto.").max(300),
        mensaje: z.string().max(20000),
        adjuntos: z
          .array(
            z.object({
              path: z.string().min(3).max(500).refine(adjuntoPermitido, "Adjunto no permitido."),
              nombre: z.string().trim().min(1).max(200),
            }),
          )
          .max(20),
        destinatario: z.string().trim().max(200).default(""),
        plantillaId: z.string().uuid().optional(),
        chopperId: z.string().uuid().optional(),
        candidatoId: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { enviarGmail, correoConfigurado, MAX_ADJUNTOS_BYTES } =
      await import("@/lib/correo.server");
    const sb = context.supabase;
    const { data: esAdmin } = await sb.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!esAdmin) throw new Error("Solo administración puede enviar correos.");
    if (!correoConfigurado())
      throw new Error("Gmail no está conectado: conecta soporte@choppiapp.com en Lovable.");

    const adjuntos = [];
    let total = 0;
    for (const a of data.adjuntos) {
      const { data: archivo, error } = await sb.storage.from("documentos").download(a.path);
      if (error || !archivo) throw new Error(`No se pudo leer el adjunto «${a.nombre}».`);
      total += archivo.size;
      if (total > MAX_ADJUNTOS_BYTES)
        throw new Error("Los adjuntos pasan de 25 MB, el máximo de Gmail por correo.");
      adjuntos.push({
        nombre: a.nombre,
        tipo: archivo.type || "application/octet-stream",
        datos: new Uint8Array(await archivo.arrayBuffer()),
      });
    }

    const registro = {
      para: data.para,
      cc: data.cc,
      cco: data.cco,
      asunto: data.asunto,
      mensaje: data.mensaje,
      adjuntos: data.adjuntos,
      destinatario: data.destinatario,
      plantilla_id: data.plantillaId ?? null,
      chopper_id: data.chopperId ?? null,
      candidato_id: data.candidatoId ?? null,
      enviado_por: context.userId,
    };
    let gmailId: string;
    try {
      gmailId = await enviarGmail({ ...data, adjuntos });
    } catch (e) {
      const error = (e as Error).message;
      await sb.from("correo_envios").insert({ ...registro, estado: "error", error });
      throw e;
    }
    const { error: eR } = await sb
      .from("correo_envios")
      .insert({ ...registro, estado: "enviado", gmail_id: gmailId });
    if (eR) console.error("[correo] enviado pero sin registrar:", eR.message);
    return { gmailId, registrado: !eR };
  });

// Para avisar en pantalla si falta conectar Gmail.
export const estadoCorreo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { correoConfigurado } = await import("@/lib/correo.server");
    return { configurado: correoConfigurado() };
  });
