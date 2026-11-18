import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { STAGES, average } from "@/lib/operaciones";

// Envía a Slack los tiempos por etapa de los pedidos entregados entre «desde» y «hasta» (días de Caracas, por defecto hoy):
// un bloque por chopper con cada pedido (su ID) y el promedio del chopper al final. Con chopperId, solo los de ese chopper;
// con pedidoIds, solo esos pedidos del rango. Lee la vista orders_tiempos con la sesión del usuario (RLS).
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
const MAX_BLOQUES = 45; // Slack acepta 50 bloques por mensaje; si hay muchos choppers se manda en varios mensajes.

const diaHoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Caracas" });
const diaSiguiente = (dia: string) =>
  new Date(Date.parse(`${dia}T00:00:00-04:00`) + 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Caracas",
  });
const textoDia = (dia: string, conSemana = true) =>
  new Date(`${dia}T12:00:00-04:00`).toLocaleDateString("es-VE", {
    timeZone: "America/Caracas",
    ...(conSemana ? { weekday: "long" } : {}),
    day: "numeric",
    month: "long",
  });
const diaCorto = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("es-VE", {
        timeZone: "America/Caracas",
        day: "2-digit",
        month: "2-digit",
      })
    : "";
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

// Parte la tabla de un chopper en varios bloques de código para no pasar el límite de Slack; el título va en el primero.
function bloquesTabla(titulo: string, encabezado: string, filas: string[]) {
  const bloques: object[] = [];
  let actual: string[] = [];
  const cerrar = () => {
    if (!actual.length) return;
    const tabla = "```" + [encabezado, ...actual].join("\n") + "```";
    bloques.push({
      type: "section",
      text: { type: "mrkdwn", text: bloques.length ? tabla : `${titulo}\n${tabla}` },
    });
    actual = [];
  };
  for (const f of filas) {
    if ([titulo, encabezado, ...actual, f].join("\n").length > MAX_TEXTO) cerrar();
    actual.push(f);
  }
  cerrar();
  return bloques;
}

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const enviarTiemposSlack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        chopperId: z.string().uuid().optional(),
        desde: dia.optional(),
        hasta: dia.optional(),
        pedidoIds: z.array(z.string().uuid()).max(5000).optional(),
      })
      .refine((d) => !d.desde || !d.hasta || d.desde <= d.hasta, {
        message: "La fecha «desde» no puede ser posterior a «hasta».",
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const webhook = process.env["SLACK_WEBHOOK_URL"];
    if (!webhook)
      throw new Error("Falta configurar el webhook de Slack (secreto SLACK_WEBHOOK_URL).");

    const hoy = diaHoy();
    const desde = data.desde ?? data.hasta ?? hoy;
    const hasta = data.hasta ?? desde;
    const variosDias = desde !== hasta;
    const elegidos = data.pedidoIds ? new Set(data.pedidoIds) : null;
    type Fila = {
      id: string | null;
      codigo_pedido: string | null;
      chopper_id: string | null;
      chopper_nombre: string | null;
      entregado_at: string | null;
      tiempo_total: number | null;
      min_por_producto: number | null;
      tipo_programacion: string | null;
    } & Record<(typeof STAGES)[number]["key"], number | null>;
    const pedidos: Fila[] = [];
    for (let pag = 0; ; pag += PAGINA) {
      let q = context.supabase
        .from("orders_tiempos")
        .select(
          `id, codigo_pedido, chopper_id, chopper_nombre, entregado_at, tiempo_total, min_por_producto, tipo_programacion, ${STAGES.map((s) => s.key).join(", ")}`,
        )
        .gte("entregado_at", `${desde}T00:00:00-04:00`)
        .lt("entregado_at", `${diaSiguiente(hasta)}T00:00:00-04:00`)
        .or("cancelado.is.null,cancelado.eq.false")
        .eq("es_prueba", false)
        .order("entregado_at")
        .range(pag, pag + PAGINA - 1);
      if (data.chopperId) q = q.eq("chopper_id", data.chopperId);
      const { data: lote, error } = await q;
      if (error) throw new Error(error.message);
      pedidos.push(
        ...(lote as unknown as Fila[]).filter((o) => !elegidos || (o.id && elegidos.has(o.id))),
      );
      if (lote.length < PAGINA) break;
    }

    const fecha = variosDias
      ? `Del ${textoDia(desde, false)} al ${textoDia(hasta, false)}`
      : textoDia(desde);
    const periodo = variosDias
      ? "del período"
      : desde === hoy
        ? "de hoy"
        : `del ${textoDia(desde, false)}`;
    let nombreChopper: string | null = null;
    if (data.chopperId) {
      const { data: c } = await context.supabase
        .from("choppers")
        .select("nombre")
        .eq("id", data.chopperId)
        .maybeSingle();
      nombreChopper = c?.nombre ?? pedidos[0]?.chopper_nombre ?? "Chopper";
    }
    const titulo = nombreChopper
      ? `Tiempos ${periodo} · ${nombreChopper}`
      : `Tiempos de los pedidos entregados ${periodo}`;
    // Con varios días, la columna de entrega lleva también el día (dd/mm).
    const anchoEntregado = variosDias ? 17 : 11;
    const entregado = (iso: string | null) =>
      variosDias && iso ? `${diaCorto(iso)} ${hora(iso)}` : hora(iso);
    const encabezado =
      `${col("Pedido", 12)} ${col("Entregado", anchoEntregado)} ` +
      STAGES.map(
        (s) =>
          col(ABREV[s.key], 5, true) +
          (s.key === "seleccion_productos" ? ` ${col("Prod", 5, true)}` : ""),
      ).join(" ") +
      " " +
      col("Total", 5, true);
    const fila = (pedido: string, entrega: string, lista: Fila[]) =>
      `${col(pedido, 12)} ${col(entrega, anchoEntregado)} ` +
      STAGES.map((s) =>
        // Un programado no tiene espera de asignación: se marca «Prog» en vez de «—».
        s.key === "espera_asignacion" &&
        lista.length === 1 &&
        lista[0]!.tipo_programacion === "programmed"
          ? col("Prog", 5, true)
          : col(num(average(lista.map((o) => o[s.key]))), 5, true) +
            // Minutos por producto, justo después de la selección.
            (s.key === "seleccion_productos"
              ? ` ${col(num(average(lista.map((o) => o.min_por_producto)), 2), 5, true)}`
              : ""),
      ).join(" ") +
      " " +
      col(num(average(lista.map((o) => o.tiempo_total))), 5, true);

    const porChopper = [
      ...pedidos
        .reduce((m, o) => {
          const k = o.chopper_id ?? "sin";
          return m.set(k, [...(m.get(k) ?? []), o]);
        }, new Map<string, Fila[]>())
        .values(),
    ].sort((a, b) => (a[0]!.chopper_nombre ?? "").localeCompare(b[0]!.chopper_nombre ?? ""));
    const cuerpo = porChopper.flatMap((lista) => {
      const nombre = lista[0]!.chopper_id ? (lista[0]!.chopper_nombre ?? "—") : "Sin chopper";
      const filas = lista.map((o) => fila(o.codigo_pedido ?? "—", entregado(o.entregado_at), [o]));
      return [
        ...bloquesTabla(
          `*${nombre}* · ${lista.length} ${lista.length === 1 ? "pedido" : "pedidos"}`,
          encabezado,
          [...filas, "─".repeat(encabezado.length), fila("Promedio", "", lista)],
        ),
        { type: "divider" },
      ];
    });

    const inicio: object[] = [
      { type: "header", text: { type: "plain_text", text: titulo } },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `${fecha.charAt(0).toUpperCase()}${fecha.slice(1)} · ${pedidos.length} ${pedidos.length === 1 ? "pedido entregado" : "pedidos entregados"}${elegidos ? " seleccionados" : ""} · minutos por etapa`,
          },
        ],
      },
    ];
    const pie = {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `Etapas: ${STAGES.map((s) => `${ABREV[s.key]} = ${s.name}`).join(" · ")}. Prod = minutos por producto. Prog = pedido programado: su total se cuenta desde la asignación al chopper. Sin pedidos cancelados.`,
        },
      ],
    };
    const todos = pedidos.length
      ? [...inicio, ...cuerpo.slice(0, -1), pie]
      : [
          ...inicio,
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: elegidos
                ? "Ninguno de los pedidos elegidos está entregado en el período."
                : desde === hoy && !variosDias
                  ? "Todavía no hay pedidos entregados hoy."
                  : "No hay pedidos entregados en el período.",
            },
          },
        ];

    for (let i = 0; i < todos.length; i += MAX_BLOQUES) {
      const res = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `${titulo} (${pedidos.length})`,
          blocks: todos.slice(i, i + MAX_BLOQUES),
        }),
      });
      if (!res.ok) throw new Error(`Slack rechazó el mensaje: ${await res.text()}`);
    }
    return { pedidos: pedidos.length };
  });

// Envía a Slack los choppers activos de UNA zona (Caracas o Guarenas-Guatire) en una o dos fechas (días de Caracas,
// por defecto hoy) con la hora de su turno de esa fecha (turnos_en_fechas: semanal, rotativo y cambios por fecha),
// agrupados por flota; un mensaje por fecha.
// Cuentan los choppers en estado «Activo» cuyo turno del día tiene horario; los que tienen el día por confirmar (NC)
// se nombran aparte. Lee choppers y turnos con la sesión del usuario (RLS).

const FLOTAS_SLACK: Record<string, string> = {
  CC: "Carros Caracas",
  MC: "Motos Caracas",
  CG: "Carros Guarenas-Guatire",
  MG: "Motos Guarenas-Guatire",
};
// Zonas operativas: cada zona se envía por separado, con su propio botón.
const ZONAS_SLACK = [
  { codigo: "caracas", nombre: "Caracas", flotas: ["CC", "MC"] },
  { codigo: "guarenas", nombre: "Guarenas-Guatire", flotas: ["CG", "MG"] },
] as const;
const ZONA_CODIGOS = ZONAS_SLACK.map((z) => z.codigo) as [string, ...string[]];
const zonaDeFlotaSlack = (flota: string) =>
  ZONAS_SLACK.find((z) => (z.flotas as readonly string[]).includes(flota)) ?? ZONAS_SLACK[0]!;
const zonaPorCodigo = (codigo: string) =>
  ZONAS_SLACK.find((z) => z.codigo === codigo) ?? ZONAS_SLACK[0]!;


const hora12 = (h: string | null) => {
  if (!h) return "—";
  const [hh, mm] = h.split(":").map(Number);
  const h12 = hh! % 12 === 0 ? 12 : hh! % 12;
  return `${h12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${hh! >= 12 ? "pm" : "am"}`;
};

export const enviarChoppersActivosSlack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        fechas: z.array(dia).min(1).max(2).optional(),
        zona: z.enum(ZONA_CODIGOS),
        comentarios: z.record(dia, z.string().trim().max(1500)).optional(),
      })
      .parse(input ?? {}),
  )

  .handler(async ({ data, context }) => {
    const webhook = process.env["SLACK_WEBHOOK_URL"];
    if (!webhook)
      throw new Error("Falta configurar el webhook de Slack (secreto SLACK_WEBHOOK_URL).");

    const fechas = [...new Set(data.fechas ?? [diaHoy()])].sort();
    const zona = zonaPorCodigo(data.zona);

    const [choppers, turnos, programados] = await Promise.all([
      context.supabase.from("choppers").select("id, nombre, flota").eq("estado", "Activo"),
      context.supabase
        .from("turnos")
        .select("codigo, hora_inicio, hora_fin, break_inicio, break_fin"),
      context.supabase.rpc("turnos_en_fechas", { _fechas: fechas }),
    ]);
    if (choppers.error) throw new Error(choppers.error.message);
    if (turnos.error) throw new Error(turnos.error.message);
    if (programados.error) throw new Error(programados.error.message);
    const turno = new Map(turnos.data.map((t) => [t.codigo, t]));
    const programado = new Map(programados.data.map((x) => [`${x.fecha}|${x.chopper_id}`, x.turno]));

    const resultado: { fecha: string; choppers: number }[] = [];
    for (const fecha of fechas) {
      const filas = choppers.data.map((c) => {
        const codigo = programado.get(`${fecha}|${c.id}`) ?? null;
        return { nombre: c.nombre ?? "—", flota: c.flota ?? "", turno: codigo ? turno.get(codigo) : undefined, codigo };
      });
      // Solo la zona elegida: cada zona se envía con su propio botón.
      const delZona = filas.filter((c) => zonaDeFlotaSlack(c.flota).codigo === zona.codigo);
      const activos = delZona
        .filter((c) => c.turno?.hora_inicio)
        .sort(
          (a, b) =>
            a.turno!.hora_inicio!.localeCompare(b.turno!.hora_inicio!) ||
            a.nombre.localeCompare(b.nombre),
        );
      // Los días por confirmar (NC) de esa zona se nombran aparte.
      const pendientes = delZona
        .filter((c) => c.codigo === "NC")
        .map((c) => c.nombre)
        .sort();



      const titulo = `Choppers activos · ${zona.nombre} · ${textoDia(fecha)}`;
      const linea = (c: (typeof activos)[number]) => {
        const t = c.turno!;
        const brk = t.break_inicio
          ? ` (break ${hora12(t.break_inicio)}–${hora12(t.break_fin)})`
          : "";
        return `• *${c.nombre}* — ${hora12(t.hora_inicio)} a ${hora12(t.hora_fin)}${brk}`;
      };
      // Un bloque por flota de la zona; si un bloque no cabe en el límite de Slack se parte en varios.
      const cuerpo = zona.flotas.flatMap((codigo) => {
        const lista = activos.filter((c) => c.flota === codigo);
        if (!lista.length) return [];
        const bloques: object[] = [];
        let actual = `*${FLOTAS_SLACK[codigo] ?? codigo}* · ${lista.length}`;
        for (const l of lista.map(linea)) {
          if (actual.length + l.length + 1 > MAX_TEXTO) {
            bloques.push({ type: "section", text: { type: "mrkdwn", text: actual } });
            actual = l;
          } else actual += `\n${l}`;
        }
        bloques.push({ type: "section", text: { type: "mrkdwn", text: actual } });
        return bloques;
      });


      const todos: object[] = [
        { type: "header", text: { type: "plain_text", text: titulo.slice(0, 150) } },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `${zona.nombre}: ${activos.length} ${activos.length === 1 ? "chopper activo" : "choppers activos"} según su horario semanal`,
            },
          ],
        },
        ...(cuerpo.length
          ? cuerpo
          : [
              {
                type: "section",
                text: { type: "mrkdwn", text: "No hay choppers con turno ese día." },
              },
            ]),
        ...(pendientes.length
          ? [
              {
                type: "context",
                elements: [
                  {
                    type: "mrkdwn",
                    text: `Por confirmar · ${zona.nombre} (${pendientes.length}): ${pendientes.join(", ")}`.slice(
                      0,
                      MAX_TEXTO,
                    ),
                  },
                ],
              },
            ]
          : []),
        ...(data.comentarios?.[fecha]
          ? [
              { type: "divider" },
              {
                type: "section",
                text: { type: "mrkdwn", text: `*Comentarios:*\n${data.comentarios[fecha]}`.slice(0, MAX_TEXTO) },
              },
            ]
          : []),
      ];

      for (let i = 0; i < todos.length; i += MAX_BLOQUES) {
        const res = await fetch(webhook, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: `${titulo} (${activos.length})`,
            blocks: todos.slice(i, i + MAX_BLOQUES),
          }),
        });
        if (!res.ok) throw new Error(`Slack rechazó el mensaje: ${await res.text()}`);
      }
      resultado.push({ fecha, choppers: activos.length });
    }
    return { dias: resultado };
  });

// Avisa por Slack de los productos marcados «No encontrado» varias veces en el mismo comercio
// (productos_no_encontrados_alertas: umbral y ventana en Configuración). Va a un canal aparte, con el secreto
// SLACK_WEBHOOK_FALTANTES (Incoming Webhook de ese canal). Cada producto y comercio se avisa una vez por ventana:
// el aviso queda en faltantes_notificados. Sin el secreto no envía nada ni falla (la carga de pedidos sigue igual).
export const avisarFaltantesSlack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const webhook = process.env["SLACK_WEBHOOK_FALTANTES"];
    if (!webhook) return { avisados: 0, sinCanal: true };
    const { data, error } = await context.supabase
      .from("productos_no_encontrados_alertas")
      .select("comercio, producto_clave, sku, nombre, veces, pedidos, ultima, umbral, dias")
      .eq("pendiente_aviso", true)
      .order("veces", { ascending: false })
      .limit(200);
    if (error) throw new Error("No se pudieron leer los productos no encontrados.");
    const alertas = data ?? [];
    if (!alertas.length) return { avisados: 0, sinCanal: false };

    const dias = alertas[0]?.dias ?? 7;
    const lineas = alertas.map((a) => {
      const pedidos = (a.pedidos ?? []).slice(0, 8).join(", ");
      const mas = (a.pedidos?.length ?? 0) > 8 ? ` y ${(a.pedidos?.length ?? 0) - 8} más` : "";
      return `• *${a.nombre || a.sku}*${a.sku && a.nombre ? ` (${a.sku})` : ""} — ${a.comercio}: *${a.veces} veces* en ${dias} días · pedidos ${pedidos}${mas}`;
    });
    const bloques: object[] = [
      { type: "header", text: { type: "plain_text", text: "Productos no encontrados repetidos" } },
      { type: "context", elements: [{ type: "mrkdwn", text: `Mismo producto marcado «No encontrado» ${alertas[0]?.umbral ?? 3} veces o más en el mismo comercio en los últimos ${dias} días. Revisa si pasó algo con el producto.` }] },
    ];
    let actual = "";
    for (const l of lineas) {
      if ((actual + "\n" + l).length > MAX_TEXTO) { bloques.push({ type: "section", text: { type: "mrkdwn", text: actual } }); actual = ""; }
      actual = actual ? `${actual}\n${l}` : l;
    }
    if (actual) bloques.push({ type: "section", text: { type: "mrkdwn", text: actual } });
    for (let i = 0; i < bloques.length; i += MAX_BLOQUES) {
      const res = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `Productos no encontrados repetidos (${alertas.length})`, blocks: bloques.slice(i, i + MAX_BLOQUES) }),
      });
      if (!res.ok) throw new Error(`Slack rechazó el aviso de productos no encontrados: ${await res.text()}`);
    }
    const { error: errAviso } = await context.supabase.from("faltantes_notificados").insert(
      alertas.map((a) => ({ comercio: a.comercio ?? "", producto_clave: a.producto_clave ?? "", veces: a.veces ?? 1 })),
    );
    if (errAviso) throw new Error("El aviso se envió, pero no se pudo registrar; podría repetirse en la próxima carga.");
    return { avisados: alertas.length, sinCanal: false };
  });
