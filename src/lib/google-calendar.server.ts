// Google Calendar a través del conector de Lovable (cuenta de Google conectada en el proyecto).
// Secretos: LOVABLE_API_KEY y GOOGLE_CALENDAR_API_KEY (los pone el conector).
// Opcional: GOOGLE_CALENDAR_ID para usar otro calendario distinto al principal.

const GATEWAY = "https://connector-gateway.lovable.dev/google_calendar/calendar/v3";
const ZONA_HORARIA = "America/Caracas";

export type Evento = {
  titulo: string;
  descripcion: string;
  inicio: string; // ISO
  minutos: number;
  invitado?: string | undefined;
};

type Config = { lovable: string; conexion: string; calendario: string };

function leerConfig(): Config | null {
  const lovable = process.env["LOVABLE_API_KEY"];
  const conexion = process.env["GOOGLE_CALENDAR_API_KEY"];
  if (!lovable || !conexion) return null;
  return { lovable, conexion, calendario: process.env["GOOGLE_CALENDAR_ID"]?.trim() || "primary" };
}

export const calendarConfigurado = () => leerConfig() !== null;

async function llamar(cfg: Config, metodo: string, ruta: string, cuerpo?: object) {
  return fetch(`${GATEWAY}/calendars/${encodeURIComponent(cfg.calendario)}${ruta}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${cfg.lovable}`,
      "X-Connection-Api-Key": cfg.conexion,
      ...(cuerpo ? { "Content-Type": "application/json" } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : null,
  });
}

async function errorDe(res: Response) {
  const texto = await res.text().catch(() => "");
  console.error(`Google Calendar [${res.status}]: ${texto}`);
  let msg = texto;
  try { msg = (JSON.parse(texto) as { error?: { message?: string } }).error?.message ?? texto; } catch { /* texto plano */ }
  return new Error(`Google Calendar [${res.status}]: ${msg}`);
}

// Crea el evento o actualiza el existente (si lo borraron en Google, crea uno nuevo).
export async function guardarEvento(eventoId: string | null, e: Evento): Promise<{ id: string; enlace: string }> {
  const cfg = leerConfig();
  if (!cfg) throw new Error("Google Calendar no está conectado.");
  const fin = new Date(new Date(e.inicio).getTime() + e.minutos * 60_000).toISOString();
  const cuerpo = {
    summary: e.titulo, description: e.descripcion, status: "confirmed",
    start: { dateTime: e.inicio, timeZone: ZONA_HORARIA }, end: { dateTime: fin, timeZone: ZONA_HORARIA },
    ...(e.invitado ? { attendees: [{ email: e.invitado }] } : {}),
  };
  const aviso = `?sendUpdates=${e.invitado ? "all" : "none"}`;
  if (eventoId) {
    const res = await llamar(cfg, "PATCH", `/events/${encodeURIComponent(eventoId)}${aviso}`, cuerpo);
    if (res.ok) {
      const ev = (await res.json()) as { id: string; htmlLink: string };
      return { id: ev.id, enlace: ev.htmlLink };
    }
    if (res.status !== 404 && res.status !== 410) throw await errorDe(res);
  }
  const res = await llamar(cfg, "POST", `/events${aviso}`, cuerpo);
  if (!res.ok) throw await errorDe(res);
  const ev = (await res.json()) as { id: string; htmlLink: string };
  return { id: ev.id, enlace: ev.htmlLink };
}

export async function borrarEvento(eventoId: string) {
  const cfg = leerConfig();
  if (!cfg) return;
  const res = await llamar(cfg, "DELETE", `/events/${encodeURIComponent(eventoId)}?sendUpdates=all`);
  if (!res.ok && res.status !== 404 && res.status !== 410) throw await errorDe(res);
}

// Lee el evento tal como está en Google; null si no existe o lo borraron (Google lo deja como «cancelled»).
export async function leerEvento(eventoId: string): Promise<{ inicio: string; enlace: string } | null> {
  const cfg = leerConfig();
  if (!cfg) return null;
  const res = await llamar(cfg, "GET", `/events/${encodeURIComponent(eventoId)}`);
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) throw await errorDe(res);
  const ev = (await res.json()) as { status?: string; start?: { dateTime?: string }; htmlLink: string };
  if (ev.status === "cancelled" || !ev.start?.dateTime) return null;
  return { inicio: ev.start.dateTime, enlace: ev.htmlLink };
}
