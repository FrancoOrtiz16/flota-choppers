import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Cada 5 minutos: si hoy (hora de Caracas) hay una hora de salida configurada que ya pasó (hace menos de 30 min)
// y aún no se envió hoy, manda a Slack el mensaje predefinido por Administración. Solo una vez por día.
export const Route = createFileRoute("/api/public/jobs/aviso-salida")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: cfg } = await supabaseAdmin.from("aviso_salida_config").select("mensaje, activo").eq("id", 1).single();
        if (!cfg?.activo) return Response.json({ enviado: false, motivo: "inactivo" });

        const ahora = new Date();
        const partes = Object.fromEntries(
          new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" })
            .formatToParts(ahora).map((p) => [p.type, p.value]),
        );
        const hoy = `${partes["year"]}-${partes["month"]}-${partes["day"]}`;
        const dia = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(partes["weekday"] ?? "") + 1;
        const minutos = (Number(partes["hour"]) % 24) * 60 + Number(partes["minute"]);
        const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;

        // Reclamo atómico: solo una ejecución marca el día y envía.
        const { data: fila } = await supabaseAdmin
          .from("aviso_salida_horarios")
          .update({ ultimo_envio: hoy })
          .eq("dia", dia)
          .lte("hora", hhmm(minutos))
          .gte("hora", hhmm(Math.max(0, minutos - 30)))
          .or(`ultimo_envio.is.null,ultimo_envio.neq.${hoy}`)
          .select("dia")
          .maybeSingle();
        if (!fila) return Response.json({ enviado: false });

        const webhook = process.env["SLACK_WEBHOOK_URL"];
        if (!webhook) return Response.json({ enviado: false, motivo: "Falta SLACK_WEBHOOK_URL" }, { status: 500 });
        const res = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: cfg.mensaje }) });
        if (!res.ok) {
          await supabaseAdmin.from("aviso_salida_horarios").update({ ultimo_envio: null }).eq("dia", dia);
          return Response.json({ enviado: false, error: `Slack [${res.status}]: ${await res.text()}` }, { status: 502 });
        }
        return Response.json({ enviado: true });
      },
    },
  },
});
