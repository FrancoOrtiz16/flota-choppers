import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Quien llega con el enlace de "Olvidé mi contraseña" no conoce la actual, y Supabase la exige al cambiarla.
// Solo se permite si la sesión nació de ese enlace (amr "recovery"/"otp") en la última hora.
const VIGENCIA_ENLACE_S = 60 * 60;

export const restablecerConEnlace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ password: z.string().min(8) }).parse(input))
  .handler(async ({ data, context }) => {
    const amr = (context.claims as { amr?: { method: string; timestamp: number }[] }).amr ?? [];
    const ahora = Math.floor(Date.now() / 1000);
    const desdeEnlace = amr.some(
      (a) =>
        (a.method === "recovery" || a.method === "otp") && ahora - a.timestamp < VIGENCIA_ENLACE_S,
    );
    if (!desdeEnlace)
      throw new Error('El enlace venció. Pide uno nuevo desde "Olvidé mi contraseña".');

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: actual } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    const { error } = await supabaseAdmin.auth.admin.updateUserById(context.userId, {
      password: data.password,
      user_metadata: { ...(actual.user?.user_metadata ?? {}), debe_cambiar_password: false },
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
