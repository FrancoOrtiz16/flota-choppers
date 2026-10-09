import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function exigirAdmin(supabase: { rpc: (fn: string, args: unknown) => PromiseLike<{ data: unknown }> }, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (data !== true) throw new Error("Reclutamiento es solo para administradores");
}

// Trae la hoja conectada con la sesión del usuario: RLS y los permisos de sincronizar_candidatos siguen aplicando.
export const sincronizarCandidatos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ soloSiVencida: z.boolean().default(false) }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase as never, context.userId);
    const { sincronizarDesdeFuente } = await import("@/lib/reclutamiento.server");
    return sincronizarDesdeFuente(context.supabase, { soloSiVencida: data.soloSiVencida, ignorarPausa: !data.soloSiVencida });
  });
