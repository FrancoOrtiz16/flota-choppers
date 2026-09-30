import { createFileRoute } from "@tanstack/react-router";

// Llamada programada (cron de Lovable) que trae las filas nuevas de la hoja de reclutamiento.
// Acepta Authorization: Bearer <LOVABLE_CRON_SECRET> o el token guardado en el vault
// ("cron_sincronizar_candidatos"), que es el que envía el cron de la base de datos.
export const Route = createFileRoute("/api/cron/sincronizar-candidatos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const rechazo = await authenticateCronRequest(request);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (rechazo) {
          // Respaldo: el cron de pg_cron envía el token guardado en el vault.
          const token = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
          const { data } = await supabaseAdmin
            .from("decrypted_secrets" as never)
            .select("decrypted_secret")
            .eq("name", "cron_sincronizar_candidatos")
            .maybeSingle();
          const esperado = (data as { decrypted_secret?: string } | null)?.decrypted_secret;
          if (!token || !esperado || token !== esperado) return rechazo;
        }
        const { sincronizarDesdeFuente } = await import("@/lib/reclutamiento.server");
        const resultado = await sincronizarDesdeFuente(supabaseAdmin);
        return Response.json(resultado, { status: resultado.estado === "error" ? 502 : 200 });
      },
    },
  },
});
