import { createFileRoute } from "@tanstack/react-router";

// Llamada programada (cron de Lovable) que trae las filas nuevas de la hoja de reclutamiento.
// Requiere el encabezado Authorization: Bearer <LOVABLE_CRON_SECRET>.
export const Route = createFileRoute("/api/cron/sincronizar-candidatos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const rechazo = await authenticateCronRequest(request);
        if (rechazo) return rechazo;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sincronizarDesdeFuente } = await import("@/lib/reclutamiento.server");
        const resultado = await sincronizarDesdeFuente(supabaseAdmin);
        return Response.json(resultado, { status: resultado.estado === "error" ? 502 : 200 });
      },
    },
  },
});
