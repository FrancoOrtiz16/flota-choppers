import { createFileRoute } from "@tanstack/react-router";
import { COLUMNAS_CASO, ErrorBot, mismoSecreto, validarConsulta } from "@/lib/bot-casos-api";

// Bot de Slack de Soporte → base de conocimiento. Sin sesión: exige el header x-bot-secret igual a BOT_CASOS_SECRET.
//   GET  ?accion=casos    → casos activos (orden, id) con todas sus columnas.
//   GET  ?accion=pruebas  → frases de prueba con su caso esperado.
//   POST { accion: "registrar", consulta } → guarda una fila en bot_consultas.
// La service role solo se usa aquí dentro, después de verificar el secreto.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-bot-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

const ACCIONES = "GET ?accion=casos, GET ?accion=pruebas o POST {\"accion\":\"registrar\"}";

async function atender(request: Request) {
  const secreto = process.env["BOT_CASOS_SECRET"];
  if (!secreto) return json({ error: "El secreto BOT_CASOS_SECRET no está configurado." }, 500);
  if (!mismoSecreto(request.headers.get("x-bot-secret") ?? "", secreto)) return json({ error: "No autorizado." }, 401);

  try {
    const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");
    if (request.method === "GET") {
      const accion = new URL(request.url).searchParams.get("accion");
      if (accion === "casos") {
        const { data, error } = await sb.from("bot_casos").select(COLUMNAS_CASO).eq("activo", true)
          .order("orden", { ascending: true, nullsFirst: false }).order("id");
        if (error) throw error;
        return json({ casos: data });
      }
      if (accion === "pruebas") {
        const { data, error } = await sb.from("bot_pruebas").select("frase, caso_esperado");
        if (error) throw error;
        return json({ pruebas: data });
      }
      throw new ErrorBot(`Acción no válida. Acciones válidas: ${ACCIONES}.`);
    }
    if (request.method === "POST") {
      let cuerpo: { accion?: unknown; consulta?: unknown };
      try { cuerpo = await request.json(); } catch { throw new ErrorBot("El cuerpo debe ser JSON."); }
      if (cuerpo?.accion !== "registrar") throw new ErrorBot(`Acción no válida. Acciones válidas: ${ACCIONES}.`);
      const fila = validarConsulta(cuerpo.consulta);
      const { data, error } = await sb.from("bot_consultas").insert(fila).select("id").single();
      if (error) throw error;
      return json({ ok: true, id: data.id });
    }
    return json({ error: "Método no permitido." }, 405);
  } catch (e) {
    if (e instanceof ErrorBot) return json({ error: e.message }, e.status);
    console.error("bot-casos", e);
    return json({ error: (e as { message?: string })?.message ?? String(e) }, 500);
  }
}

export const Route = createFileRoute("/api/public/bot-casos")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 200, headers: CORS }),
      GET: async ({ request }) => atender(request),
      POST: async ({ request }) => atender(request),
    },
  },
});
