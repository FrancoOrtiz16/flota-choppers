import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function exigirAdmin(supabase: { rpc: (fn: string, args: unknown) => PromiseLike<{ data: unknown }> }, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (data !== true) throw new Error("Reclutamiento es solo para administradores");
}

// Duración de cada cita: la usa el evento del calendario y la web para avisar de choques de horario.
export const MINUTOS_CITA = { entrevista: 30, capacitacion: 120 } as const;
const CITAS = {
  entrevista: { titulo: "Entrevista", minutos: MINUTOS_CITA.entrevista, fecha: "fecha_entrevista", evento: "evento_entrevista" },
  capacitacion: { titulo: "Capacitación", minutos: MINUTOS_CITA.capacitacion, fecha: "fecha_capacitacion", evento: "evento_capacitacion" },
} as const;
export type TipoCita = keyof typeof CITAS;

export type ResultadoCalendar =
  | { estado: "sin_configurar" | "sin_cambios" | "eliminado" }
  | { estado: "agendado"; enlace: string };

// Deja Google Calendar igual que la ficha del candidato: con fecha crea o actualiza el evento; sin fecha, borra el que hubiera.
// Lee y escribe con la sesión del usuario, así RLS sigue decidiendo quién puede tocar candidatos.
export const sincronizarCitaCalendar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ candidatoId: z.string().uuid(), tipo: z.enum(["entrevista", "capacitacion"]) }).parse(input))
  .handler(async ({ data, context }): Promise<ResultadoCalendar> => {
    await exigirAdmin(context.supabase as never, context.userId);
    const { calendarConfigurado, guardarEvento, borrarEvento } = await import("@/lib/google-calendar.server");
    if (!calendarConfigurado()) return { estado: "sin_configurar" };
    const cita = CITAS[data.tipo];

    const { data: c, error } = await context.supabase.from("candidatos")
      .select("nombre, cedula, telefono, correo, zona, zona_asignada, notas, fecha_entrevista, fecha_capacitacion, evento_entrevista, evento_capacitacion")
      .eq("id", data.candidatoId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!c) throw new Error("No se encontró el candidato.");
    const fecha = c[cita.fecha];
    const eventoId = c[cita.evento];

    const guardarId = async (id: string | null) => {
      if (id === eventoId) return;
      const { error } = await context.supabase.from("candidatos").update(data.tipo === "entrevista" ? { evento_entrevista: id } : { evento_capacitacion: id }).eq("id", data.candidatoId);
      if (error) throw new Error(error.message);
    };

    if (!fecha) {
      if (!eventoId) return { estado: "sin_cambios" };
      await borrarEvento(eventoId);
      await guardarId(null);
      return { estado: "eliminado" };
    }

    const zona = c.zona_asignada.trim() || c.zona.trim();
    const descripcion = [
      `${cita.titulo} de reclutamiento · ${c.nombre}`,
      c.telefono && `Teléfono: ${c.telefono}`,
      c.cedula && `Cédula: ${c.cedula}`,
      c.correo && `Correo: ${c.correo}`,
      zona && `Zona: ${zona}`,
      c.notas.trim() && `\nNotas: ${c.notas.trim()}`,
      "\nAgendado desde Choppi → Reclutamiento.",
    ].filter(Boolean).join("\n");
    const ev = await guardarEvento(eventoId, {
      titulo: `${cita.titulo} · ${c.nombre}`, descripcion, inicio: fecha, minutos: cita.minutos,
      invitado: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.correo.trim()) ? c.correo.trim() : undefined,
    });
    await guardarId(ev.id);
    return { estado: "agendado", enlace: ev.enlace };
  });

// Si el servidor tiene los secretos de Google Calendar (no llama a Google).
export const calendarConectado = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context.supabase as never, context.userId);
    const { calendarConfigurado } = await import("@/lib/google-calendar.server");
    return calendarConfigurado();
  });

export type EstadoCitaCalendar =
  | { estado: "sin_configurar" | "sin_fecha" | "falta" }
  | { estado: "ok"; enlace: string }
  | { estado: "otra_hora"; enlace: string; inicio: string };

// Comprueba en Google que la cita de la ficha está en el calendario y a la misma hora.
export const verificarCitaCalendar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ candidatoId: z.string().uuid(), tipo: z.enum(["entrevista", "capacitacion"]) }).parse(input))
  .handler(async ({ data, context }): Promise<EstadoCitaCalendar> => {
    await exigirAdmin(context.supabase as never, context.userId);
    const { calendarConfigurado, leerEvento } = await import("@/lib/google-calendar.server");
    if (!calendarConfigurado()) return { estado: "sin_configurar" };
    const cita = CITAS[data.tipo];
    const { data: c, error } = await context.supabase.from("candidatos")
      .select("fecha_entrevista, fecha_capacitacion, evento_entrevista, evento_capacitacion").eq("id", data.candidatoId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!c) throw new Error("No se encontró el candidato.");
    const fecha = c[cita.fecha];
    const eventoId = c[cita.evento];
    if (!fecha) return { estado: "sin_fecha" };
    const ev = eventoId ? await leerEvento(eventoId) : null;
    if (!ev) return { estado: "falta" };
    return Date.parse(ev.inicio) === Date.parse(fecha) ? { estado: "ok", enlace: ev.enlace } : { estado: "otra_hora", enlace: ev.enlace, inicio: ev.inicio };
  });
