import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Sin sesión: quien abre /entrega/<token> es el candidato. El token (uuid aleatorio) es la autorización.
// El formato lo revisa el servidor, así un enlace mal copiado muestra un mensaje claro y no el error de validación.
const token = z.string().max(100);

export const obtenerEntregaDocumentos = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token }).parse(input))
  .handler(async ({ data }) => {
    const { obtenerEntrega } = await import("@/lib/entrega-documentos.server");
    return obtenerEntrega(data.token);
  });

// Un archivo por llamada. El PDF viaja en base64 (máximo 10 MB ya decodificado; el servidor vuelve a comprobarlo).
export const subirDocumentoEntrega = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      token,
      tipo: z.string().regex(/^[a-z0-9_]{2,30}$/),
      origen: z.enum(["pdf", "imagen"]),
      archivo: z.string().max(500),
      base64: z.string().min(8).max(14_000_000),
    }).parse(input))
  .handler(async ({ data }) => {
    const { subirDocumento } = await import("@/lib/entrega-documentos.server");
    return subirDocumento(data.token, data.tipo, data.base64, data.origen, data.archivo);
  });

export const quitarDocumentoEntrega = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token, id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { quitarDocumento } = await import("@/lib/entrega-documentos.server");
    return quitarDocumento(data.token, data.id);
  });
