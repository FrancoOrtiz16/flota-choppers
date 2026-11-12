import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { respuestaZonasSchema } from "@/lib/zona-operativa";

// Sin sesión: el enlace de la encuesta es la autorización. Se usa la clave pública (anon): la base solo deja leer
// el título y la pregunta de una encuesta activa y guardar una respuesta validada (sin acceso a las tablas).
export function clienteAnonimo() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("La encuesta no está disponible en este momento.");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}

const NO_ACTIVA = "Este enlace ya no está activo. Pide uno nuevo a Soporte Choppi.";

export const leerEncuestaZonas = createServerFn({ method: "POST" })
  .inputValidator((v) => z.object({ token: z.string().max(100) }).parse(v))
  .handler(async ({ data }) => {
    if (!/^[0-9a-f]{64}$/.test(data.token)) throw new Error(NO_ACTIVA);
    const { data: e, error } = await clienteAnonimo().rpc("leer_encuesta_zonas", { _token: data.token });
    if (error) throw new Error("No se pudo abrir la encuesta. Intenta de nuevo en unos minutos.");
    if (!e) throw new Error(NO_ACTIVA);
    return z.object({ titulo: z.string(), pregunta: z.string(), vence_at: z.string() }).parse(e);
  });

export const responderEncuestaZonas = createServerFn({ method: "POST" })
  .inputValidator((v) => respuestaZonasSchema.parse(v))
  .handler(async ({ data }) => {
    const { data: r, error } = await clienteAnonimo().rpc("responder_encuesta_zonas", {
      _token: data.token, _cedula: data.cedula, _comentario: data.comentario, _zonas: data.zonas as never,
    });
    if (error) {
      if (error.message.includes("encuesta_no_valida")) throw new Error(NO_ACTIVA);
      if (error.message.includes("cedula_no_encontrada")) throw new Error("No encontramos esa cédula entre los choppers activos. Revísala o escríbele a Soporte Choppi.");
      if (error.message.includes("zonas_marcadas_en_ciudad")) throw new Error("Una zona quedó fuera de la ciudad elegida. Muévela dentro del mapa.");
      throw new Error("No se pudo guardar tu respuesta. Intenta de nuevo en unos minutos.");
    }
    return z.object({ nombre: z.string(), zonas: z.number() }).parse(r);
  });
