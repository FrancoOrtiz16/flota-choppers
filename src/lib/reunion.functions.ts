import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { informeReunionSchema, semanaSchema } from "@/lib/reunion";

export const cargarReunion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((v) => semanaSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { data: informe, error } = await context.supabase.rpc("reunion_semanal", { _semana: data.semana });
    if (error) throw new Error("No se pudo cargar el informe semanal.");
    return informeReunionSchema.parse(informe);
  });

export const cargarSemanasReunion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("resumen_cancelaciones_semanal").select("semana").eq("tipo_programacion", "total").order("semana", { ascending: false });
    if (error) throw new Error("No se pudieron cargar las semanas.");
    return (data ?? []).flatMap((r) => r.semana ? [r.semana] : []);
  });

export const compartirReunion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((v) => semanaSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { data: enlace, error } = await context.supabase.rpc("compartir_reunion", { _semana: data.semana });
    if (error) throw new Error("No se pudo crear el enlace.");
    return z.object({ id: z.string().uuid(), token: z.string(), vence_at: z.string() }).parse(enlace);
  });

export const listarEnlacesReunion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((v) => semanaSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { data: enlaces, error } = await context.supabase.from("reunion_enlaces").select("id,created_at,vence_at,revocado").eq("semana", data.semana).order("created_at", { ascending: false });
    if (error) throw new Error("No se pudieron cargar los enlaces.");
    return enlaces ?? [];
  });

export const revocarEnlaceReunion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase.from("reunion_enlaces").update({ revocado: true }).eq("id", data.id).select("id");
    if (error || !rows?.length) throw new Error("No se pudo revocar el enlace.");
    return { ok: true };
  });

export const leerReunionCompartida = createServerFn({ method: "GET" })
  .inputValidator((v) => z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) }).parse(v))
  .handler(async ({ data }) => {
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("El informe no está disponible en este momento.");
    const cliente = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      } },
    });
    const { data: informe, error } = await cliente.rpc("leer_reunion_compartida", { _token: data.token });
    if (error) throw new Error("No se pudo consultar el informe.");
    return informe ? informeReunionSchema.parse(informe) : null;
  });