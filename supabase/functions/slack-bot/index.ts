// Edge function `slack-bot` — Bot Soporte Choppi dentro de Choppi Flota.
// Recibe de Slack: eventos (mensajes, menciones), el comando /caso y las interacciones (botones y formulario).
// Responde siempre en <3 s y hace el trabajo en segundo plano (EdgeRuntime.waitUntil).
//
// Secrets necesarios: SLACK_BOT_TOKEN, SLACK_SIGNING_SECRET, BOT_INCIDENCIAS_SECRET
// (SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY ya existen en el proyecto). Opcional: SLACK_CANALES (IDs separados por coma).
// Esta función debe tener verify_jwt = false (Slack no envía JWT; se valida con la firma de Slack).

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  aplicaATipo, buscar, type Busqueda, type Caso, type Chopper, construirIndice, detectarChoppers,
  type Indice, normalizar, quitarNombres,
} from "./buscador.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const SLACK_TOKEN = () => env("SLACK_BOT_TOKEN");
const CANALES = () => new Set(env("SLACK_CANALES").split(",").map((s) => s.trim()).filter(Boolean));
const FLOTA_URL = () => `${env("SUPABASE_URL")}/functions/v1/bot-incidencias`;

const PIE = "Ante la duda: registra el hecho con su evidencia y consulta con Franco antes de aplicar un cargo.";
const ETIQUETA: Record<string, string> = { alta: "Coincidencia alta", media: "Coincidencia media — revisa las otras opciones", baja: "" };
const TIPO_TXT: Record<string, string> = { fijo: "Fijo", regular: "Regular" };

let _db: ReturnType<typeof createClient> | null = null;
const db = () => (_db ??= createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY")));

// ---------------------------------------------------------------- utilidades
function enSegundoPlano(p: Promise<unknown>) {
  const tarea = p.catch((e) => console.error("slack-bot:", e));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(tarea);
  return tarea;
}

async function slack(metodo: string, cuerpo: Record<string, unknown>) {
  const r = await fetch(`https://slack.com/api/${metodo}`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Authorization: `Bearer ${SLACK_TOKEN()}` },
    body: JSON.stringify(cuerpo),
  });
  const j = await r.json();
  if (!j.ok) console.error(`Slack ${metodo}:`, j.error, j.response_metadata ?? "");
  return j;
}

async function responderUrl(url: string, cuerpo: Record<string, unknown>) {
  await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
}

async function firmaValida(req: Request, cuerpo: string): Promise<boolean> {
  const ts = req.headers.get("x-slack-request-timestamp") ?? "";
  const firma = req.headers.get("x-slack-signature") ?? "";
  if (!ts || !firma || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const clave = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env("SLACK_SIGNING_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(`v0:${ts}:${cuerpo}`));
  const esperado = "v0=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (esperado.length !== firma.length) return false;
  let dif = 0;
  for (let i = 0; i < esperado.length; i++) dif |= esperado.charCodeAt(i) ^ firma.charCodeAt(i);
  return dif === 0;
}

// ---------------------------------------------------------------- datos (con caché corta)
let _indice: { i: Indice; t: number } | null = null;
async function indice(forzar = false): Promise<Indice> {
  if (!forzar && _indice && Date.now() - _indice.t < 60_000) return _indice.i;
  const { data, error } = await db().from("bot_casos").select("*").eq("activo", true).order("orden");
  if (error) throw error;
  _indice = { i: construirIndice(data as Caso[]), t: Date.now() };
  return _indice.i;
}
const casoPorId = async (id: string) => (await indice()).casos.find((c) => String(c.id) === String(id).toUpperCase() || String(c.id) === String(id));

type Opciones = { choppers: Chopper[]; tipos: { id: string; nombre: string; clase?: string }[]; gravedades: string[]; responsables: { id: string; nombre: string }[] };
let _opc: { o: Opciones; t: number } | null = null;
async function opciones(forzar = false): Promise<Opciones | null> {
  if (!forzar && _opc && Date.now() - _opc.t < 600_000) return _opc.o;
  try {
    const r = await fetch(`${FLOTA_URL()}?accion=opciones`, { headers: { "x-bot-secret": env("BOT_INCIDENCIAS_SECRET") } });
    if (!r.ok) throw new Error(`bot-incidencias ${r.status}`);
    const o = await r.json();
    _opc = { o: { choppers: o.choppers ?? [], tipos: o.tipos ?? [], gravedades: o.gravedades ?? [], responsables: o.responsables ?? [] }, t: Date.now() };
    return _opc.o;
  } catch (e) {
    console.error("opciones:", e);
    return _opc?.o ?? null;
  }
}

async function registrarLog(fila: Record<string, unknown>) {
  const { error } = await db().from("bot_consultas").insert(fila);
  if (error) console.error("bot_consultas:", error.message);
}

// ---------------------------------------------------------------- tarjetas
const cita = (t: string) => t.trim().split("\n").map((l) => `>${l}`).join("\n");
const etiquetaChopper = (c: Chopper) => `${c.nombre}${c.codigo ? ` · ${c.codigo}` : ""} (${TIPO_TXT[String(c.tipo).toLowerCase()] ?? c.tipo ?? ""})`;

function tarjeta(caso: Caso, confianza?: string) {
  const titulo = `Caso ${caso.id} — ${caso.titulo}`.replaceAll('"', "");
  let contexto = `*${caso.seccion ?? ""}*  ·  Aplica a: ${caso.aplica_a ?? "Todos"}`;
  if (confianza && ETIQUETA[confianza]) contexto += `  ·  _${ETIQUETA[confianza]}_`;
  // deno-lint-ignore no-explicit-any
  const b: any[] = [
    { type: "header", text: { type: "plain_text", text: titulo.slice(0, 150) } },
    { type: "context", elements: [{ type: "mrkdwn", text: contexto }] },
  ];
  if (caso.alerta) b.push({ type: "section", text: { type: "mrkdwn", text: `:rotating_light: *${String(caso.alerta).trim()}*` } });
  b.push(
    { type: "section", text: { type: "mrkdwn", text: `*Qué hacer con el pedido*\n${String(caso.pedido ?? "").trim()}` } },
    { type: "section", text: { type: "mrkdwn", text: `*Qué registrar al chopper*\n${String(caso.registro ?? "").trim()}` } },
  );
  if (caso.porque) b.push({ type: "context", elements: [{ type: "mrkdwn", text: `*Por qué:* ${String(caso.porque).trim()}` }] });
  if (caso.guion) b.push({ type: "section", text: { type: "mrkdwn", text: `*Guion para el chopper*\n${cita(String(caso.guion))}` } });
  return b;
}

const botonAlternativas = (casos: Caso[]) => ({
  type: "actions",
  elements: casos.map((c, n) => ({
    type: "button", action_id: `ver_caso_${n}`, value: String(c.id),
    text: { type: "plain_text", text: `Caso ${c.id}: ${c.titulo}`.slice(0, 75) },
  })),
});

const botonRegistrar = (casoId: string, chopperId = "", texto = "") => ({
  type: "button", action_id: "registrar_incidencia", style: "danger",
  text: { type: "plain_text", text: "Registrar incidencia" },
  value: JSON.stringify({ c: String(casoId), ch: chopperId, t: texto.slice(0, 1200) }),
});

function bloqueChoppers(caso: Caso, det: Chopper[]) {
  if (!det.length) return [];
  if (det.length > 1) {
    return [{ type: "context", elements: [{ type: "mrkdwn", text: `:bust_in_silhouette: Posibles choppers: ${det.slice(0, 4).map(etiquetaChopper).join(", ")}` }] }];
  }
  const c = det[0];
  let t = `:bust_in_silhouette: *Chopper:* ${etiquetaChopper(c)}`;
  if (!aplicaATipo(caso, String(c.tipo ?? ""))) {
    t += `\n:warning: Este caso aplica a *${caso.aplica_a}* y ${c.nombre.split(" ")[0]} es *${c.tipo}*. Revisa las otras opciones (p. ej. Caso 24 o 27).`;
  }
  return [{ type: "context", elements: [{ type: "mrkdwn", text: t }] }];
}

function respuesta(b: Busqueda, consultaId: string, det: Chopper[], texto: string) {
  const res = b.resultados;
  const top = res[0].caso;
  if (b.confianza === "baja") {
    return {
      text: "No encontré un caso claro en el manual.",
      blocks: [
        { type: "section", text: { type: "mrkdwn", text: "No encontré un caso claro en el manual para esto. Los más parecidos son estos — toca uno para verlo:" } },
        botonAlternativas(res.map((r) => r.caso)),
        { type: "context", elements: [{ type: "mrkdwn", text: "*Árbol de decisión:* 1) ¿Hay pedido en juego? Resuélvelo primero.  2) ¿Reportó a tiempo con evidencia? → cero cargo.  3) ¿Tengo evidencia? Sin evidencia no hay cargo.  4) ¿1.ª, 2.ª, 3.ª vez o falta grave?" }] },
      ],
    };
  }
  const blocks = [...tarjeta(top, b.confianza), ...bloqueChoppers(top, det)];
  const otros = res.slice(1).map((r) => r.caso);
  if (b.confianza === "media" && otros.length) {
    blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: "¿No es este? Otras opciones parecidas:" }] }, botonAlternativas(otros));
  }
  blocks.push(
    {
      type: "actions",
      elements: [
        botonRegistrar(String(top.id), det.length === 1 ? String(det[0].id) : "", texto),
        { type: "button", action_id: "feedback_ok", style: "primary", text: { type: "plain_text", text: "Era este caso" }, value: `${consultaId}|${top.id}` },
        { type: "button", action_id: "feedback_no", text: { type: "plain_text", text: "No era este" }, value: `${consultaId}|${top.id}` },
      ],
    },
    { type: "context", elements: [{ type: "mrkdwn", text: PIE }] },
  );
  return { text: `Caso ${top.id} — ${top.titulo}`.replaceAll('"', ""), blocks };
}

async function procesar(texto: string, usuario: string, canal: string) {
  const consultaId = crypto.randomUUID().slice(0, 8);
  const [idx, opc] = await Promise.all([indice(), opciones()]);
  const det = opc ? detectarChoppers(texto, opc.choppers) : [];
  const b = buscar(idx, opc ? quitarNombres(texto, opc.choppers) : texto);
  const top = b.resultados[0];
  await registrarLog({ tipo: "consulta", consulta_id: consultaId, usuario, canal, mensaje: texto, caso_id: String(top.caso.id), score: top.score, confianza: b.confianza });
  return respuesta(b, consultaId, det, texto);
}

const AYUDA = "*Bot Soporte Choppi* — describe la situación y te digo qué dice el manual.\n" +
  "• Escribe en #soporte-casos: _\"Pedro dice que no tiene gasolina para venir hoy\"_\n" +
  "• O usa `/caso [situación]` desde cualquier canal (solo lo ves tú).\n" +
  "• `/caso 21` muestra directamente el Caso 21.\n" +
  "• `/caso recargar` vuelve a leer los casos y los choppers del panel.";

const limpiarMencion = (t: string) => (t ?? "").replace(/<@[A-Z0-9]+>/g, "").trim();

// ---------------------------------------------------------------- formulario de incidencia
const opcion = (texto: string, valor: string) => ({ text: { type: "plain_text", text: texto.slice(0, 75) }, value: String(valor).slice(0, 150) });

function sugerirTipo(caso: Caso, tipos: Opciones["tipos"]) {
  if (!tipos.length) return null;
  if (caso.tipo_flota) {
    const t = tipos.find((x) => normalizar(x.nombre) === normalizar(String(caso.tipo_flota)));
    if (t) return t;
  }
  const ref = new Set(normalizar(`${caso.titulo} ${caso.seccion ?? ""}`).split(" ").filter((w) => w.length > 3));
  let mejor = null, max = 0;
  for (const t of tipos) {
    const comunes = normalizar(t.nombre).split(" ").filter((w) => w.length > 3 && ref.has(w)).length;
    if (comunes > max) { max = comunes; mejor = t; }
  }
  return mejor;
}

function sugerirGravedad(caso: Caso, gravedades: string[]) {
  if (!gravedades.length) return null;
  const buscada = Number(caso.nivel) === 3 ? "grave" : "leve";
  return gravedades.find((g) => normalizar(g).includes(buscada)) ?? gravedades[0];
}

function sugerirResponsable(nombres: string[], responsables: Opciones["responsables"]) {
  if (!responsables.length) return null;
  const ns = nombres.map(normalizar).filter(Boolean);
  return responsables.find((r) => ns.some((n) => normalizar(r.nombre).includes(n) || n.includes(normalizar(r.nombre))))
    ?? responsables.find((r) => normalizar(r.nombre).includes("soporte")) ?? responsables[0];
}

// deno-lint-ignore no-explicit-any
function select(blockId: string, label: string, ops: any[], inicial: any, opcional = false) {
  // deno-lint-ignore no-explicit-any
  const el: any = { type: "static_select", action_id: "v", options: ops.slice(0, 100), placeholder: { type: "plain_text", text: "Elegir" } };
  if (inicial) el.initial_option = inicial;
  return { type: "input", block_id: blockId, optional: opcional, label: { type: "plain_text", text: label }, element: el };
}

function modalIncidencia(caso: Caso, o: Opciones, chopperId: string, texto: string, nombresUsuario: string[], meta: Record<string, unknown>) {
  const opCh = o.choppers.map((c) => opcion(etiquetaChopper(c), String(c.id)));
  const opTipo = o.tipos.map((t) => opcion(t.nombre + (t.clase === "suceso" ? " (suceso)" : ""), String(t.id)));
  const opGrav = o.gravedades.map((g) => opcion(g, g));
  const opResp = o.responsables.map((r) => opcion(r.nombre, String(r.id)));
  const tipoSug = sugerirTipo(caso, o.tipos);
  const gravSug = sugerirGravedad(caso, o.gravedades);
  const respSug = sugerirResponsable(nombresUsuario, o.responsables);

  const manual: string[] = [];
  const ef = (caso.escalera_fijo as string[]) ?? [];
  const er = (caso.escalera_regular as string[]) ?? [];
  if (ef.length) manual.push(`*Fijo:* ${ef.join(" → ")}`);
  if (er.length) manual.push(`*Regular:* ${er.join(" → ")}`);
  let resumen = `*Caso ${caso.id} — ${caso.titulo}*`;
  if (manual.length) resumen += `\n_Según el manual:_ ${manual.join("  ·  ")}`;
  resumen += "\n_La consecuencia final la calcula Choppi Flota con la escalera de Configuración._";

  // deno-lint-ignore no-explicit-any
  const blocks: any[] = [
    { type: "section", text: { type: "mrkdwn", text: resumen.slice(0, 2900) } },
    select("chopper", "Chopper", opCh, opCh.find((x) => x.value === String(chopperId))),
  ];
  if (opTipo.length) blocks.push(select("tipo", "Tipo", opTipo, opTipo.find((x) => tipoSug && x.value === String(tipoSug.id))));
  if (opGrav.length) blocks.push(select("gravedad", "Gravedad", opGrav, opGrav.find((x) => x.value === gravSug)));
  blocks.push(
    { type: "input", block_id: "cuando", label: { type: "plain_text", text: "¿Cuándo ocurrió?" }, element: { type: "datetimepicker", action_id: "v", initial_date_time: Math.floor(Date.now() / 1000) } },
    { type: "input", block_id: "pedido", optional: true, label: { type: "plain_text", text: "Pedido (opcional)" }, element: { type: "plain_text_input", action_id: "v", placeholder: { type: "plain_text", text: "Código del pedido" } } },
  );
  if (caso.si_reporto) {
    const no = opcion("No", "no");
    blocks.push({ type: "input", block_id: "reporto", label: { type: "plain_text", text: "¿Reportó / avisó a tiempo con evidencia?" }, element: { type: "radio_buttons", action_id: "v", initial_option: no, options: [no, opcion("Sí", "si")] } });
  }
  // deno-lint-ignore no-explicit-any
  const desc: any = { type: "plain_text_input", action_id: "v", multiline: true, placeholder: { type: "plain_text", text: "Qué pasó, dónde y con quién." } };
  if (texto) desc.initial_value = texto.slice(0, 2900);
  blocks.push(
    { type: "input", block_id: "descripcion", label: { type: "plain_text", text: "Descripción" }, element: desc },
    { type: "input", block_id: "evidencia", optional: true, label: { type: "plain_text", text: "Evidencia" }, hint: { type: "plain_text", text: "Timestamp de la App, foto, chat o factura. Sin evidencia no hay cargo." }, element: { type: "plain_text_input", action_id: "v" } },
  );
  if (opResp.length) blocks.push(select("responsable", "Responsable", opResp, opResp.find((x) => respSug && x.value === String(respSug.id))));
  return {
    type: "modal", callback_id: "modal_incidencia",
    title: { type: "plain_text", text: "Registrar incidencia" },
    submit: { type: "plain_text", text: "Registrar" },
    close: { type: "plain_text", text: "Cancelar" },
    private_metadata: JSON.stringify(meta),
    blocks,
  };
}

const modalCargando = { type: "modal", title: { type: "plain_text", text: "Registrar incidencia" }, blocks: [{ type: "section", text: { type: "mrkdwn", text: "Cargando choppers de Choppi Flota…" } }] };

function isoVenezuela(epoch: number) {
  const d = new Date((epoch - 4 * 3600) * 1000).toISOString().slice(0, 19);
  return `${d}-04:00`;
}

// deno-lint-ignore no-explicit-any
const val = (v: any, b: string, campo: "value" | "option" | "selected_date_time" = "value") => {
  const el = v?.[b]?.v ?? {};
  return campo === "option" ? el.selected_option?.value ?? null : el[campo] ?? null;
};

// ---------------------------------------------------------------- manejadores
// deno-lint-ignore no-explicit-any
async function alEvento(ev: any, botUserId: string) {
  if (ev.type === "app_mention") {
    const texto = limpiarMencion(ev.text);
    const hilo = ev.thread_ts ?? ev.ts;
    if (texto.length < 4) return slack("chat.postMessage", { channel: ev.channel, thread_ts: hilo, text: AYUDA });
    return slack("chat.postMessage", { channel: ev.channel, thread_ts: hilo, ...(await procesar(texto, ev.user, ev.channel)) });
  }
  if (ev.type !== "message" || ev.subtype || ev.bot_id) return;
  if (ev.thread_ts && ev.thread_ts !== ev.ts) return; // no se mete en hilos
  const esDM = ev.channel_type === "im";
  if (!esDM) {
    if (botUserId && String(ev.text ?? "").includes(`<@${botUserId}>`)) return; // lo maneja app_mention
    const canales = CANALES();
    if (canales.size && !canales.has(ev.channel)) return;
  }
  const texto = limpiarMencion(ev.text);
  if (texto.length < 4) return;
  return slack("chat.postMessage", { channel: ev.channel, thread_ts: esDM ? undefined : ev.ts, ...(await procesar(texto, ev.user, ev.channel)) });
}

async function alComando(f: URLSearchParams) {
  const texto = (f.get("text") ?? "").trim();
  const url = f.get("response_url") ?? "";
  if (!texto || ["ayuda", "help"].includes(texto.toLowerCase())) return responderUrl(url, { response_type: "ephemeral", text: AYUDA });
  if (texto.toLowerCase() === "recargar") {
    const [idx, opc] = await Promise.all([indice(true), opciones(true)]);
    return responderUrl(url, { response_type: "ephemeral", text: `Listo: ${idx.casos.length} casos cargados${opc ? ` y ${opc.choppers.length} choppers de Choppi Flota` : " (Choppi Flota no respondió)"}.` });
  }
  const id = texto.toUpperCase().replace(/^CASO\s*/, "").trim();
  const caso = await casoPorId(id);
  if (caso) {
    return responderUrl(url, { response_type: "ephemeral", text: String(caso.titulo), blocks: [...tarjeta(caso), { type: "actions", elements: [botonRegistrar(String(caso.id))] }] });
  }
  return responderUrl(url, { response_type: "ephemeral", ...(await procesar(texto, f.get("user_id") ?? "", f.get("channel_id") ?? "")) });
}

// deno-lint-ignore no-explicit-any
async function alAccion(p: any) {
  const accion = p.actions?.[0];
  if (!accion) return;
  const id: string = accion.action_id;
  const efimero = p.container?.is_ephemeral || !p.message;

  if (id.startsWith("ver_caso_")) {
    const caso = await casoPorId(accion.value);
    if (!caso) return;
    const blocks = [...tarjeta(caso), { type: "actions", elements: [botonRegistrar(String(caso.id))] }, { type: "context", elements: [{ type: "mrkdwn", text: PIE }] }];
    await registrarLog({ tipo: "ver_caso", usuario: p.user?.id, canal: p.channel?.id, caso_id: String(caso.id) });
    if (efimero) return responderUrl(p.response_url, { response_type: "ephemeral", replace_original: false, text: String(caso.titulo), blocks });
    return slack("chat.postMessage", { channel: p.channel.id, thread_ts: p.message.thread_ts ?? p.message.ts, text: String(caso.titulo), blocks });
  }

  if (id === "feedback_ok" || id === "feedback_no") {
    const [consultaId, casoId] = String(accion.value).split("|");
    await registrarLog({ tipo: id, consulta_id: consultaId, usuario: p.user?.id, canal: p.channel?.id, caso_id: casoId });
    return responderUrl(p.response_url, {
      response_type: "ephemeral", replace_original: false,
      text: id === "feedback_ok" ? "Gracias, anotado." : "Anotado. Si sabes cuál era, agrega la frase al caso correcto en Choppi Flota → Casos del bot.",
    });
  }

  if (id === "registrar_incidencia") {
    // 1) abrir el modal al instante (el trigger_id vence en 3 s), 2) llenarlo con los datos del panel
    const abierto = await slack("views.open", { trigger_id: p.trigger_id, view: modalCargando });
    const valor = String(accion.value).startsWith("{") ? JSON.parse(accion.value) : { c: accion.value };
    const [caso, o] = await Promise.all([casoPorId(valor.c), opciones()]);
    if (!abierto.ok) return;
    if (!caso || !o || !o.choppers.length) {
      return slack("views.update", { view_id: abierto.view.id, view: { ...modalCargando, blocks: [{ type: "section", text: { type: "mrkdwn", text: "No pude conectarme con Choppi Flota. Intenta de nuevo en un momento." } }] } });
    }
    const meta = { caso: String(caso.id), canal: efimero ? null : p.channel?.id, hilo: efimero ? null : (p.message?.thread_ts ?? p.message?.ts) };
    return slack("views.update", { view_id: abierto.view.id, view: modalIncidencia(caso, o, valor.ch ?? "", valor.t ?? "", [p.user?.name, p.user?.username], meta) });
  }
}

// deno-lint-ignore no-explicit-any
async function alEnviarModal(p: any) {
  const meta = JSON.parse(p.view.private_metadata || "{}");
  const v = p.view.state.values;
  const caso = await casoPorId(meta.caso);
  const o = await opciones();
  const chopperId = val(v, "chopper", "option");
  const chopper = o?.choppers.find((c) => String(c.id) === String(chopperId)) ?? { id: chopperId, nombre: "?" };
  const reporto = val(v, "reporto", "option") === "si";
  let descripcion = String(val(v, "descripcion") ?? "");
  const evidencia = val(v, "evidencia");
  if (evidencia) descripcion += `\n\nEvidencia: ${evidencia}`;
  if (reporto) descripcion += "\n\nReportó a tiempo con evidencia (escudo, Anexo G.6).";
  const usuario = p.user ?? {};
  const destino = meta.canal ? { channel: meta.canal, thread_ts: meta.hilo } : { channel: usuario.id };

  const incidencia = {
    chopper_id: chopperId, tipo_id: val(v, "tipo", "option"), gravedad: val(v, "gravedad", "option"),
    ocurrido_en: isoVenezuela(Number(val(v, "cuando", "selected_date_time"))), pedido_codigo: val(v, "pedido") || null,
    descripcion: descripcion.trim(), responsable_id: val(v, "responsable", "option"), reporto_a_tiempo: reporto,
    caso_manual: caso ? `Caso ${caso.id} — ${caso.titulo}` : null, origen: "slack",
    registrado_por: usuario.username ?? usuario.name ?? usuario.id,
  };
  const r = await fetch(FLOTA_URL(), {
    method: "POST", headers: { "Content-Type": "application/json", "x-bot-secret": env("BOT_INCIDENCIAS_SECRET") },
    body: JSON.stringify({ accion: "registrar", incidencia }),
  });
  if (!r.ok) {
    return slack("chat.postMessage", { channel: usuario.id, text: `No se pudo registrar la incidencia en Choppi Flota (${r.status}): ${(await r.text()).slice(0, 300)}` });
  }
  const res = await r.json().catch(() => ({}));
  let texto = `*Incidencia registrada en Choppi Flota* · ${etiquetaChopper(chopper as Chopper)}${caso ? ` · Caso ${caso.id} — ${caso.titulo}` : ""}`;
  if (res.consecuencia) texto += `\n${res.vez ? `${res.vez}.ª vez → ` : ""}*${res.consecuencia}*`;
  for (const a of res.alertas ?? []) texto += `\n:warning: ${a}`;
  if (res.url) texto += `\n<${res.url}|Ver en Choppi Flota>`;
  if (!reporto && res.consecuencia) texto += "\n_Notificar al chopper con el guion del Caso A. Tiene 48h para apelar._";
  await registrarLog({ tipo: "incidencia", usuario: usuario.id, canal: meta.canal ?? "", caso_id: caso ? String(caso.id) : null, mensaje: (chopper as Chopper).nombre, confianza: res.consecuencia ?? "" });
  return slack("chat.postMessage", { ...destino, text: texto });
}

// ---------------------------------------------------------------- entrada HTTP
export async function manejar(req: Request): Promise<Response> {
  if (req.method !== "POST") return new Response("Bot Soporte Choppi", { status: 200 });
  const cuerpo = await req.text();
  if (!(await firmaValida(req, cuerpo))) return new Response("firma inválida", { status: 401 });
  if (req.headers.get("x-slack-retry-num")) return new Response("", { status: 200 }); // Slack reintenta: ya se procesó

  const tipo = req.headers.get("content-type") ?? "";
  if (tipo.includes("application/json")) {
    const j = JSON.parse(cuerpo);
    if (j.type === "url_verification") return new Response(j.challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
    if (j.type === "event_callback") enSegundoPlano(alEvento(j.event, j.authorizations?.[0]?.user_id ?? ""));
    return new Response("", { status: 200 });
  }

  const f = new URLSearchParams(cuerpo);
  if (f.get("payload")) {
    const p = JSON.parse(f.get("payload")!);
    if (p.type === "block_actions") enSegundoPlano(alAccion(p));
    else if (p.type === "view_submission" && p.view?.callback_id === "modal_incidencia") enSegundoPlano(alEnviarModal(p));
    return new Response("", { status: 200 }); // cierra el modal al enviar
  }
  if (f.get("command")) {
    enSegundoPlano(alComando(f));
    return new Response("", { status: 200 });
  }
  return new Response("", { status: 200 });
}

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(manejar);
