import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Trae la hoja conectada con la sesión del usuario: RLS y los permisos de sincronizar_candidatos siguen aplicando.
export const sincronizarCandidatos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ soloSiVencida: z.boolean().default(false) }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { sincronizarDesdeFuente } = await import("@/lib/reclutamiento.server");
    return sincronizarDesdeFuente(context.supabase, { soloSiVencida: data.soloSiVencida, ignorarPausa: !data.soloSiVencida });
  });
