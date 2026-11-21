// Avisos de faltantes por pedido a Slack. La llama el panel con la sesión del usuario (JWT verificado por Supabase);
// todo se lee y escribe con esa sesión, así que rigen las mismas políticas RLS que en el panel (solo personal).
//   POST { codigos: string[] } → tras importar pedidos: un mensaje por pedido con faltantes nuevos
//        (faltantes_por_avisar: sin cancelados, sin pedidos con productos pendientes, sin repetir lo ya avisado).
//        Respeta el interruptor ajustes_operacion.avisos_faltantes_slack.
//   POST { reintentar: uuid } → vuelve a enviar un aviso que falló (Configuración → Avisos de faltantes).
// El canal es el Incoming Webhook del secreto SLACK_WEBHOOK_FALTANTES. Cada aviso queda en avisos_faltantes con su
// resultado (enviado o fallido y el error).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PEDIDOS = 2000;

type Faltante = { clave: string; producto: string; sku: string; cantidad_pedida: number | null };
type PorAvisar = {
  pedido_id: string; codigo_pedido: string; comercio: string | null; chopper_nombre: string | null; creado_at: string | null;
  productos_surtidos: number | null; productos_pedidos: number | null; faltantes: Faltante[]; reemplazos: { producto: string; reemplazo: string }[];
  // Fill rate del comercio en el mes del pedido y en el anterior (misma regla que Comercios).
  mes: string | null; fill_rate_mes: number | null; fill_rate_mes_anterior: number | null;
};

// «noviembre» a partir de 2026-11-01; con anterior = true, el mes previo.
function nombreMes(mes: string, anterior = false) {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1 - (anterior ? 1 : 0), 15)).toLocaleDateString("es-VE", { month: "long", timeZone: "UTC" });
}
const porcentaje = (v: number | null) => (v == null ? "sin datos" : `${Number(v).toLocaleString("es-VE", { maximumFractionDigits: 1 })} %`);

// DD/MM/YYYY h:mm a, en hora de Caracas.
function fecha(iso: string | null) {
  if (!iso) return "—";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Caracas", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute} ${String(p.dayPeriod ?? "").toLowerCase()}`;
}
const cantidad = (v: number | null) => (v == null ? "—" : Number(v).toLocaleString("es-VE", { maximumFractionDigits: 3 }));

function mensaje(p: PorAvisar) {
  const lineas = [
    `⚠️ Faltantes en pedido ${p.codigo_pedido}`,
    `Comercio: ${p.comercio || "—"}`,
    `Chopper: ${p.chopper_nombre || "Sin chopper"}`,
    `Fecha: ${fecha(p.creado_at)}`,
    "Productos faltantes:",
    ...p.faltantes.map((f) => `• ${f.producto} — pedido: ${cantidad(f.cantidad_pedida)}`),
    `Surtido: ${p.productos_surtidos ?? "—"} de ${p.productos_pedidos ?? "—"} productos`,
  ];
  if (p.mes) lineas.push(`Fill rate de ${p.comercio || "este comercio"} en ${nombreMes(p.mes)}: ${porcentaje(p.fill_rate_mes)} (${nombreMes(p.mes, true)}: ${porcentaje(p.fill_rate_mes_anterior)})`);
  if (p.reemplazos.length) lineas.push(`Reemplazos: ${p.reemplazos.map((r) => `${r.producto} → ${r.reemplazo}`).join("; ")}`);
  return lineas.join("\n");
}

async function enviar(webhook: string, texto: string): Promise<string | null> {
  try {
    const res = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: texto }) });
    if (res.ok) return null;
    return `Slack respondió ${res.status}: ${(await res.text()).slice(0, 300)}`;
  } catch (e) {
    return `No se pudo conectar con Slack: ${(e as Error).message}`.slice(0, 300);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  const auth = req.headers.get("Authorization");
  if (!auth) return json({ error: "Falta la sesión" }, 401);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let cuerpo: { codigos?: unknown; reintentar?: unknown };
  try { cuerpo = await req.json(); } catch { return json({ error: "Cuerpo JSON inválido" }, 400); }
  const webhook = Deno.env.get("SLACK_WEBHOOK_FALTANTES");

  // Reintento de un aviso que falló: se reenvía el mismo mensaje.
  if (typeof cuerpo.reintentar === "string") {
    if (!UUID.test(cuerpo.reintentar)) return json({ error: "Aviso no válido" }, 400);
    const { data: aviso, error } = await sb.from("avisos_faltantes").select("id, mensaje, estado, intentos").eq("id", cuerpo.reintentar).maybeSingle();
    if (error) return json({ error: "No se pudo leer el aviso" }, 500);
    if (!aviso) return json({ error: "Aviso no encontrado" }, 404);
    if (aviso.estado === "enviado") return json({ enviados: 0, fallidos: 0, ya_enviado: true });
    const fallo = webhook ? await enviar(webhook, aviso.mensaje) : "Falta configurar el secreto SLACK_WEBHOOK_FALTANTES";
    const { error: e2 } = await sb.from("avisos_faltantes").update({
      estado: fallo ? "fallido" : "enviado", error: fallo, intentos: aviso.intentos + 1, enviado_at: fallo ? null : new Date().toISOString(),
    }).eq("id", aviso.id);
    if (e2) return json({ error: "Se intentó enviar, pero no se pudo guardar el resultado" }, 500);
    return json({ enviados: fallo ? 0 : 1, fallidos: fallo ? 1 : 0, error: fallo });
  }

  if (!Array.isArray(cuerpo.codigos)) return json({ error: "Envía «codigos» (lista de códigos de pedido) o «reintentar»" }, 400);
  const codigos = [...new Set(cuerpo.codigos.filter((c): c is string => typeof c === "string" && c.trim() !== "").map((c) => c.trim()))].slice(0, MAX_PEDIDOS);
  if (!codigos.length) return json({ enviados: 0, fallidos: 0 });

  const { data: ajustes, error: eAj } = await sb.from("ajustes_operacion").select("avisos_faltantes_slack").maybeSingle();
  if (eAj) return json({ error: "No tienes permiso o no se pudieron leer los ajustes" }, 403);
  if (ajustes && !ajustes.avisos_faltantes_slack) return json({ enviados: 0, fallidos: 0, desactivado: true });

  const { data, error } = await sb.rpc("faltantes_por_avisar", { _codigos: codigos });
  if (error) return json({ error: "No se pudieron revisar los faltantes" }, 500);
  let enviados = 0, fallidos = 0;
  for (const p of (data ?? []) as PorAvisar[]) {
    const texto = mensaje(p);
    // Se registra antes de enviar: así una carga simultánea no lo repite y, si algo falla, queda para reintentar.
    const { data: aviso, error: eIns } = await sb.from("avisos_faltantes").insert({
      pedido_id: p.pedido_id, codigo_pedido: p.codigo_pedido, productos: p.faltantes, cantidad: p.faltantes.length, mensaje: texto,
    }).select("id").single();
    if (eIns || !aviso) { fallidos++; continue; }
    const fallo = webhook ? await enviar(webhook, texto) : "Falta configurar el secreto SLACK_WEBHOOK_FALTANTES";
    await sb.from("avisos_faltantes").update({
      estado: fallo ? "fallido" : "enviado", error: fallo, intentos: 1, enviado_at: fallo ? null : new Date().toISOString(),
    }).eq("id", aviso.id);
    if (fallo) fallidos++; else enviados++;
  }
  return json({ enviados, fallidos });
});
