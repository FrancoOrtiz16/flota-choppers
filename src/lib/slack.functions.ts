import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { STAGES, average } from "@/lib/operaciones";

// Envía a Slack los tiempos por etapa de los pedidos entregados hoy (hora de Caracas), con el desglose por chopper.
// Con chopperId, solo los de ese chopper y pedido por pedido. Lee la vista orders_tiempos con la sesión del usuario (RLS).
// El canal se define con el secreto SLACK_WEBHOOK_URL (Incoming Webhook de Slack).

const ABREV: Record<(typeof STAGES)[number]["key"], string> = {
  espera_asignacion: "Asig",
  llegada_comercio: "Lleg",
  seleccion_productos: "Selec",
  caja_pago: "Caja",
  entrega_cliente: "Entr",
};
const PAGINA = 1000;
const MAX_TEXTO = 2900; // Slack corta cada bloque de texto en 3000 caracteres.

const num = (v: number | null | undefined, d = 1) => (v == null ? "—" : Number(v).toFixed(d));
const col = (s: string, n: number, derecha = false) => {
  const t = s.length > n ? `${s.slice(0, n - 1)}…` : s;
  return derecha ? t.padStart(n) : t.padEnd(n);
};
const hora = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("es-VE", {
        timeZone: "America/Caracas",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : "—";

// Parte una tabla en varios bloques de código para no pasar el límite de Slack.
function bloquesTabla(encabezado: string, filas: string[]) {
  const bloques: object[] = [];
  let actual: string[] = [];
  const cerrar = () => {
    if (actual.length)
      bloques.push({
        type: "section",
        text: { type: "mrkdwn", text: "```" + [encabezado, ...actual].join("\n") + "```" },
      });
    actual = [];
  };
  for (const f of filas) {
    if ([encabezado, ...actual, f].join("\n").length > MAX_TEXTO) cerrar();
    actual.push(f);
  }
  cerrar();
  return bloques;
}

export const enviarTiemposHoySlack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ chopperId: z.string().uuid().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const webhook = process.env["SLACK_WEBHOOK_URL"];
    if (!webhook)
      throw new Error("Falta configurar el webhook de Slack (secreto SLACK_WEBHOOK_URL).");

    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Caracas" });
    const manana = new Date(Date.parse(`${hoy}T00:00:00-04:00`) + 86_400_000).toLocaleDateString(
      "en-CA",
      { timeZone: "America/Caracas" },
    );
    type Fila = {
      codigo_pedido: string | null;
      chopper_id: string | null;
      chopper_nombre: string | null;
      entregado_at: string | null;
      tiempo_total: number | null;
      min_por_producto: number | null;
    } & Record<(typeof STAGES)[number]["key"], number | null>;
    const pedidos: Fila[] = [];
    for (let desde = 0; ; desde += PAGINA) {
      let q = context.supabase
        .from("orders_tiempos")
        .select(
          `codigo_pedido, chopper_id, chopper_nombre, entregado_at, tiempo_total, min_por_producto, ${STAGES.map((s) => s.key).join(", ")}`,
        )
        .gte("entregado_at", `${hoy}T00:00:00-04:00`)
        .lt("entregado_at", `${manana}T00:00:00-04:00`)
        .or("cancelado.is.null,cancelado.eq.false")
        .order("entregado_at")
        .range(desde, desde + PAGINA - 1);
      if (data.chopperId) q = q.eq("chopper_id", data.chopperId);
      const { data: lote, error } = await q;
      if (error) throw new Error(error.message);
      pedidos.push(...(lote as unknown as Fila[]));
      if (lote.length < PAGINA) break;
    }

    const fecha = new Date(`${hoy}T12:00:00-04:00`).toLocaleDateString("es-VE", {
      timeZone: "America/Caracas",
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    const nombreChopper = data.chopperId ? (pedidos[0]?.chopper_nombre ?? "Chopper") : null;
    const titulo = nombreChopper
      ? `Tiempos de hoy · ${nombreChopper}`
      : "Tiempos de los pedidos entregados hoy";
    const promedio = (lista: Fila[]) =>
      STAGES.map((s) => `*${s.name}:* ${num(average(lista.map((o) => o[s.key])))} min`)
        .concat(
          `*Total:* ${num(average(lista.map((o) => o.tiempo_total)))} min`,
          `*Por producto:* ${num(average(lista.map((o) => o.min_por_producto)), 2)} min`,
        )
        .join("\n");
    const encabezadoEtapas =
      STAGES.map((s) => col(ABREV[s.key], 5, true)).join(" ") + " " + col("Total", 5, true);
    const etapas = (lista: Fila[]) =>
      STAGES.map((s) => col(num(average(lista.map((o) => o[s.key]))), 5, true)).join(" ") +
      " " +
      col(num(average(lista.map((o) => o.tiempo_total))), 5, true);

    const blocks: object[] = [
      { type: "header", text: { type: "plain_text", text: titulo } },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `${fecha.charAt(0).toUpperCase()}${fecha.slice(1)} · ${pedidos.length} ${pedidos.length === 1 ? "pedido entregado" : "pedidos entregados"} · minutos promedio por etapa`,
          },
        ],
      },
    ];
    if (!pedidos.length) {
      blocks.push({
        type: "section",
        text: { type: "mrkdwn", text: "Todavía no hay pedidos entregados hoy." },
      });
    } else {
      blocks.push(
        { type: "section", text: { type: "mrkdwn", text: promedio(pedidos) } },
        { type: "divider" },
      );
      if (data.chopperId) {
        blocks.push(
          { type: "section", text: { type: "mrkdwn", text: "*Pedido por pedido*" } },
          ...bloquesTabla(
            `${col("Pedido", 12)} ${col("Entregado", 9)} ${encabezadoEtapas}`,
            pedidos.map(
              (o) =>
                `${col(o.codigo_pedido ?? "—", 12)} ${col(hora(o.entregado_at), 9)} ${etapas([o])}`,
            ),
          ),
        );
      } else {
        const porChopper = [
          ...pedidos
            .reduce((m, o) => {
              const k = o.chopper_id ?? "sin";
              return m.set(k, [...(m.get(k) ?? []), o]);
            }, new Map<string, Fila[]>())
            .values(),
        ].sort(
          (a, b) =>
            b.length - a.length ||
            (a[0]!.chopper_nombre ?? "").localeCompare(b[0]!.chopper_nombre ?? ""),
        );
        blocks.push(
          { type: "section", text: { type: "mrkdwn", text: "*Por chopper*" } },
          ...bloquesTabla(
            `${col("Chopper", 20)} ${col("Ped", 3, true)} ${encabezadoEtapas}`,
            porChopper.map(
              (l) =>
                `${col(l[0]!.chopper_id ? (l[0]!.chopper_nombre ?? "—") : "Sin chopper", 20)} ${col(String(l.length), 3, true)} ${etapas(l)}`,
            ),
          ),
        );
      }
      blocks.push({
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `Etapas: ${STAGES.map((s) => `${ABREV[s.key]} = ${s.name}`).join(" · ")}. Sin pedidos cancelados.`,
          },
        ],
      });
    }

    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `${titulo} (${pedidos.length})`, blocks }),
    });
    if (!res.ok) throw new Error(`Slack rechazó el mensaje: ${await res.text()}`);
    return { pedidos: pedidos.length };
  });
