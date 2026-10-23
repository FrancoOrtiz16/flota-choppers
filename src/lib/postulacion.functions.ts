import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { postulacionSchema } from "@/lib/postulacion";

export const crearPropuesta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => postulacionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error: permisoError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (permisoError || admin !== true) throw new Error("Solo Administración puede añadir propuestas.");
    const { data: inicial, error: etapaError } = await context.supabase.from("reclutamiento_etapas").select("nombre").eq("inicial", true).single();
    if (etapaError || !inicial) throw new Error("Configura una etapa inicial antes de añadir propuestas.");
    const { error } = await context.supabase.from("candidatos").insert({ ...data, clave: `manual:${crypto.randomUUID()}`, origen: "manual", en_excel: false, etapa: inicial.nombre });
    if (error) throw new Error("No se pudo guardar la propuesta. Revisa los datos e intenta nuevamente.");
    return { ok: true };
  });

export const enviarPostulacion = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => postulacionSchema.parse(input))
  .handler(async ({ data }) => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    const url = process.env["SUPABASE_URL"];
    if (!key || !url) throw new Error("No se pudo enviar la postulación. Intenta más tarde.");
    const db = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      } },
    });
    const { error } = await db.rpc("recibir_postulacion_basica", { _datos: data });
    if (error) throw new Error("No se pudo enviar la postulación. Intenta más tarde.");
    return { ok: true };
  });