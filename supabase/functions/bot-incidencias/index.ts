// Bot de Slack → Incidencias. Sin JWT: exige el header x-bot-secret igual al secreto BOT_INCIDENCIAS_SECRET.
//   GET  ?accion=opciones  → choppers activos, tipos, gravedades y responsables (las mismas opciones del formulario).
//   POST { accion: "registrar", incidencia } → la crea con la misma regla que «Registrar incidencia» del panel
//        (src/components/incidencias/IncidenciaForm.tsx): las faltas disciplinarias llevan la consecuencia que da
//        sugerir_consecuencia (escalera de Configuración, 90 días); los sucesos, ninguna. Con reporto_a_tiempo, la falta
//        queda sin consecuencia y con la nota del escudo (Anexo G.6).
// La service role key solo se usa aquí dentro; la tabla y sus triggers (guard_incidencias) son los mismos del panel.
import { createClient } from "npm:@supabase/supabase-js@2";

// Iguales a GRAVEDADES de src/lib/incidencias.ts (y al CHECK de la tabla).
const GRAVEDADES = ["Leve", "Grave", "Muy grave"];
const NOTA_ESCUDO = "Reportó a tiempo con evidencia (escudo, Anexo G.6)";
const PANEL_URL = (Deno.env.get("PANEL_URL") ?? "https://flota-choppers.lovable.app").replace(/\/+$/, "");
const ISO_CON_ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-bot-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

class ErrorBot extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

// Comparación en tiempo constante para no filtrar el secreto por tiempos de respuesta.
function mismoSecreto(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return dif === 0;
}

const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
type Db = ReturnType<typeof db>;

async function opciones(sb: Db) {
  const [choppers, tipos, responsables] = await Promise.all([
    sb.from("choppers").select("id, nombre, codigo, tipo, estado").eq("estado", "Activo").order("nombre"),
    sb.from("tipos_incidencia").select("id, nombre, disciplinaria").eq("activo", true).order("orden").order("nombre"),
    sb.from("profiles").select("id, nombre, email").eq("activo", true).order("nombre"),
  ]);
  for (const r of [choppers, tipos, responsables]) if (r.error) throw r.error;
  return {
    choppers: choppers.data!.map((c) => ({ id: c.id, nombre: c.nombre, codigo: c.codigo, tipo: c.tipo.toLowerCase(), estado: c.estado })),
    tipos: tipos.data!.map((t) => ({ id: t.id, nombre: t.nombre, clase: t.disciplinaria ? "falta" : "suceso" })),
    gravedades: GRAVEDADES,
    responsables: responsables.data!.map((r) => ({ id: r.id, nombre: r.nombre || r.email })),
  };
}

const texto = (v: unknown, max: number, campo: string) => {
  if (v == null || v === "") return null;
  if (typeof v !== "string") throw new ErrorBot(`${campo} debe ser texto.`);
  const t = v.trim();
  if (t.length > max) throw new ErrorBot(`${campo} admite como máximo ${max} caracteres.`);
  return t || null;
};

async function registrar(sb: Db, inc: Record<string, unknown> | undefined) {
  if (!inc || typeof inc !== "object") throw new ErrorBot("Falta el objeto incidencia.");
  const alertas: string[] = [];

  const chopperId = String(inc.chopper_id ?? "");
  const tipoId = String(inc.tipo_id ?? "");
  if (!UUID.test(chopperId)) throw new ErrorBot("chopper_id no es válido.");
  if (!UUID.test(tipoId)) throw new ErrorBot("tipo_id no es válido.");
  const ocurrido = String(inc.ocurrido_en ?? "");
  if (!ISO_CON_ZONA.test(ocurrido) || Number.isNaN(Date.parse(ocurrido))) throw new ErrorBot("ocurrido_en debe ser una fecha ISO con zona horaria.");
  const ocurridoAt = new Date(ocurrido).toISOString();
  const descripcion = typeof inc.descripcion === "string" ? inc.descripcion.trim() : "";
  if (descripcion.length < 5) throw new ErrorBot("Describe qué ocurrió (mínimo 5 caracteres).");
  if (inc.reporto_a_tiempo != null && typeof inc.reporto_a_tiempo !== "boolean") throw new ErrorBot("reporto_a_tiempo debe ser true o false.");
  const reportoATiempo = inc.reporto_a_tiempo === true;
  const responsableId = inc.responsable_id ? String(inc.responsable_id) : null;
  const codigoPedido = texto(inc.pedido_codigo, 80, "pedido_codigo");

  const [chopper, tipo, responsable] = await Promise.all([
    sb.from("choppers").select("id, nombre, estado").eq("id", chopperId).maybeSingle(),
    sb.from("tipos_incidencia").select("nombre, disciplinaria, gravedad, activo").eq("id", tipoId).maybeSingle(),
    responsableId && UUID.test(responsableId)
      ? sb.from("profiles").select("id").eq("id", responsableId).eq("activo", true).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [chopper, tipo, responsable]) if (r.error) throw r.error;
  // Mismas opciones que el formulario: chopper no retirado, tipo activo, responsable entre los usuarios activos.
  if (!chopper.data || chopper.data.estado === "Retirado") throw new ErrorBot("El chopper no existe o está retirado.");
  if (!tipo.data || !tipo.data.activo) throw new ErrorBot("El tipo de incidencia no existe o está desactivado.");
  if (responsableId && !responsable.data) throw new ErrorBot("El responsable no es un usuario activo del panel.");
  if (chopper.data.estado !== "Activo") alertas.push(`${chopper.data.nombre} está ${chopper.data.estado.toLowerCase()}.`);

  // Como en el formulario, la gravedad por defecto es la del tipo.
  const gravedad = inc.gravedad == null || inc.gravedad === "" ? tipo.data.gravedad : String(inc.gravedad);
  if (!GRAVEDADES.includes(gravedad)) throw new ErrorBot(`gravedad debe ser una de: ${GRAVEDADES.join(", ")}.`);

  let vez: number | null = null;
  let consecuencia: string | null = null;
  if (tipo.data.disciplinaria) {
    const { data, error } = await sb.rpc("sugerir_consecuencia", { _chopper: chopperId, _gravedad: gravedad, _fecha: ocurridoAt });
    if (error) throw error;
    const s = data as { previas: number; ocurrencia: number; consecuencia: string | null };
    vez = s.ocurrencia;
    if (!s.consecuencia) alertas.push(`No hay consecuencia configurada para faltas ${gravedad.toLowerCase()}s en Configuración.`);
    if (reportoATiempo) {
      alertas.push(`${NOTA_ESCUDO}: no se aplicó${s.consecuencia ? ` «${s.consecuencia}»` : " consecuencia"}; la falta cuenta en la escalera.`);
    } else {
      consecuencia = s.consecuencia;
    }
    if (vez >= 3) alertas.push(`Es la ${vez}.ª falta ${gravedad.toLowerCase()} de ${chopper.data.nombre} en 90 días.`);
  }

  const { data: creada, error } = await sb.from("incidencias").insert({
    chopper_id: chopperId, tipo: tipo.data.nombre, gravedad, descripcion, ocurrido_at: ocurridoAt,
    codigo_pedido: codigoPedido, consecuencia: consecuencia ?? "", responsable: responsableId,
    resolucion: reportoATiempo ? NOTA_ESCUDO : "",
    caso_manual: texto(inc.caso_manual, 2000, "caso_manual"),
    origen: texto(inc.origen, 40, "origen") ?? "slack",
    registrado_por_externo: texto(inc.registrado_por, 120, "registrado_por"),
  }).select("id, pedido_id").single();
  if (error) {
    if (error.message.includes("incidencias_descripcion_check")) throw new ErrorBot("Describe qué ocurrió (mínimo 5 caracteres).");
    throw error;
  }
  // guard_incidencias enlaza el pedido por su código; si no lo encuentra, queda solo el código.
  if (codigoPedido && !creada.pedido_id) alertas.push(`No se encontró el pedido ${codigoPedido}; se guardó solo el código.`);

  return { id: creada.id, consecuencia, vez, alertas, url: `${PANEL_URL}/flota/${chopperId}` };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const secreto = Deno.env.get("BOT_INCIDENCIAS_SECRET");
  if (!secreto) return json({ error: "El secreto BOT_INCIDENCIAS_SECRET no está configurado." }, 500);
  if (!mismoSecreto(req.headers.get("x-bot-secret") ?? "", secreto)) return json({ error: "No autorizado." }, 401);

  try {
    const sb = db();
    if (req.method === "GET") {
      const accion = new URL(req.url).searchParams.get("accion");
      if (accion !== "opciones") throw new ErrorBot("Acción GET no válida. Usa ?accion=opciones.");
      return json(await opciones(sb));
    }
    if (req.method === "POST") {
      let cuerpo: { accion?: string; incidencia?: Record<string, unknown> };
      try { cuerpo = await req.json(); } catch { throw new ErrorBot("El cuerpo debe ser JSON."); }
      if (cuerpo?.accion !== "registrar") throw new ErrorBot("Acción POST no válida. Usa \"registrar\".");
      return json(await registrar(sb, cuerpo.incidencia));
    }
    return json({ error: "Método no permitido." }, 405);
  } catch (e) {
    if (e instanceof ErrorBot) return json({ error: e.message }, e.status);
    console.error("bot-incidencias", e);
    return json({ error: "Error interno.", detalle: (e as { message?: string })?.message ?? String(e) }, 500);
  }
});
