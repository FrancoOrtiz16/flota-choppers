// Bot de Slack → Incidencias. Sin JWT: exige el header x-bot-secret igual al secreto BOT_INCIDENCIAS_SECRET.
//   GET  ?accion=opciones  → choppers activos, tipos, gravedades y responsables (las mismas opciones del formulario).
//   POST { accion: "registrar", incidencia } → la crea con la misma regla que «Registrar incidencia» del panel
//        (src/components/incidencias/IncidenciaForm.tsx): sugerir_consecuencia da el paso de la escalera del régimen del
//        chopper (Fijos — Anexo G, por tipo; Regulares — Anexo B, por contador mensual), la vez y las alertas; las faltas
//        guardan ese paso, los sucesos ninguno. reporto_a_tiempo = escudo G.6 en Fijos (sin cargo económico; la falta
//        cuenta) y, en Regulares, evento no imputable reportado a tiempo.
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
    sb.from("tipos_incidencia").select("id, nombre, disciplinaria, codigo, nivel_fijo, clase_regular").eq("activo", true).order("orden").order("nombre"),
    sb.from("profiles").select("id, nombre, email").eq("activo", true).order("nombre"),
  ]);
  for (const r of [choppers, tipos, responsables]) if (r.error) throw r.error;
  return {
    choppers: choppers.data!.map((c) => ({ id: c.id, nombre: c.nombre, codigo: c.codigo, tipo: c.tipo.toLowerCase(), estado: c.estado })),
    // regimenes: a qué choppers se ofrece (igual que aplicaA de src/lib/incidencias.ts).
    tipos: tipos.data!.map((t) => ({
      id: t.id, nombre: t.nombre, codigo: t.codigo || null, clase: t.disciplinaria ? "falta" : "suceso",
      nivel_fijo: t.nivel_fijo, clase_regular: t.clase_regular,
      regimenes: [...(t.nivel_fijo || !t.clase_regular ? ["fijo"] : []), ...(t.clase_regular || !t.nivel_fijo ? ["regular"] : [])],
    })),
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

  // Paso de la escalera del régimen del chopper y alertas (tope, pausa, suspensiones, críticas seguidas, escudo…).
  const { data, error: errorSug } = await sb.rpc("sugerir_consecuencia", {
    _chopper: chopperId, _tipo: tipo.data.nombre, _fecha: ocurridoAt, _reporto: reportoATiempo,
  });
  if (errorSug) throw errorSug;
  const s = data as { regimen: string; contador: string | null; vez: number | null; consecuencia: string | null; alertas: string[] };
  alertas.push(...s.alertas);
  const vez = s.vez;
  const consecuencia = s.consecuencia;
  const escudo = reportoATiempo && s.regimen === "Fijo";

  const { data: creada, error } = await sb.from("incidencias").insert({
    chopper_id: chopperId, tipo: tipo.data.nombre, gravedad, descripcion, ocurrido_at: ocurridoAt,
    codigo_pedido: codigoPedido, consecuencia: tipo.data.disciplinaria ? consecuencia ?? "" : "", responsable: responsableId,
    resolucion: escudo ? NOTA_ESCUDO : "", reporto_a_tiempo: reportoATiempo,
    caso_manual: texto(inc.caso_manual, 2000, "caso_manual"),
    origen: texto(inc.origen, 40, "origen") ?? "slack",
    registrado_por_externo: texto(inc.registrado_por, 120, "registrado_por"),
  }).select("id, pedido_id, cargo_usd").single();
  if (error) {
    if (error.message.includes("incidencias_descripcion_check")) throw new ErrorBot("Describe qué ocurrió (mínimo 5 caracteres).");
    throw error;
  }
  // guard_incidencias enlaza el pedido por su código; si no lo encuentra, queda solo el código.
  if (codigoPedido && !creada.pedido_id) alertas.push(`No se encontró el pedido ${codigoPedido}; se guardó solo el código.`);

  // consecuencia = paso aplicado; vez = por tipo (Fijos y Manual del Regular) o por contador mensual (críticas / operativas).
  return {
    id: creada.id, regimen: s.regimen.toLowerCase(), contador: s.contador, consecuencia, vez, cargo_usd: Number(creada.cargo_usd),
    alertas, url: `${PANEL_URL}/flota/${chopperId}`,
  };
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
