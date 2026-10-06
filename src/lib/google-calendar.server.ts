// Google Calendar con una cuenta de servicio (sin librerías: JWT firmado con WebCrypto, funciona en el servidor de Lovable).
// Secretos:
//   GOOGLE_CALENDAR_CREDENTIALS  JSON de la clave de la cuenta de servicio (client_email y private_key).
//   GOOGLE_CALENDAR_ID           correo del calendario compartido con la cuenta de servicio («Hacer cambios en eventos»).
//   GOOGLE_CALENDAR_DELEGADO     opcional: usuario de Google Workspace que la cuenta suplanta (delegación de dominio);
//                                solo así Google deja invitar al candidato por correo.

const API = "https://www.googleapis.com/calendar/v3";
const ZONA_HORARIA = "America/Caracas";

export type Evento = {
  titulo: string;
  descripcion: string;
  inicio: string; // ISO
  minutos: number;
  invitado?: string | undefined; // correo del candidato
};

type Config = { email: string; clave: string; calendario: string; delegado?: string | undefined };

function leerConfig(): Config | null {
  const json = process.env["GOOGLE_CALENDAR_CREDENTIALS"];
  const calendario = process.env["GOOGLE_CALENDAR_ID"]?.trim();
  if (!json || !calendario) return null;
  let cred: { client_email?: string; private_key?: string };
  try { cred = JSON.parse(json); } catch { throw new Error("El secreto GOOGLE_CALENDAR_CREDENTIALS no es un JSON válido (pega el archivo de la clave completo)."); }
  if (!cred.client_email || !cred.private_key) throw new Error("A GOOGLE_CALENDAR_CREDENTIALS le falta client_email o private_key.");
  return { email: cred.client_email, clave: cred.private_key, calendario, delegado: process.env["GOOGLE_CALENDAR_DELEGADO"]?.trim() || undefined };
}

export const calendarConfigurado = () => leerConfig() !== null;

const base64url = (datos: Uint8Array | string) => {
  const bytes = typeof datos === "string" ? new TextEncoder().encode(datos) : datos;
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

let token: { valor: string; vence: number; para: string } | null = null;

async function obtenerToken(cfg: Config) {
  const para = `${cfg.email}|${cfg.delegado ?? ""}`;
  if (token && token.para === para && token.vence > Date.now() + 60_000) return token.valor;
  const der = Uint8Array.from(atob(cfg.clave.replace(/-----[^-]+-----|\\n|\s/g, "")), (c) => c.charCodeAt(0));
  const llave = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const ahora = Math.floor(Date.now() / 1000);
  const sinFirmar = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(JSON.stringify({
    iss: cfg.email, scope: "https://www.googleapis.com/auth/calendar.events", aud: "https://oauth2.googleapis.com/token",
    iat: ahora, exp: ahora + 3600, ...(cfg.delegado ? { sub: cfg.delegado } : {}),
  }))}`;
  const firma = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", llave, new TextEncoder().encode(sinFirmar)));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${sinFirmar}.${base64url(firma)}` }),
  });
  const cuerpo = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !cuerpo.access_token) throw new Error(`Google no aceptó la cuenta de servicio: ${cuerpo.error_description ?? cuerpo.error ?? res.status}`);
  token = { valor: cuerpo.access_token, vence: Date.now() + (cuerpo.expires_in ?? 3600) * 1000, para };
  return token.valor;
}

async function llamar(cfg: Config, metodo: string, ruta: string, cuerpo?: object) {
  const res = await fetch(`${API}/calendars/${encodeURIComponent(cfg.calendario)}${ruta}`, {
    method: metodo,
    headers: { authorization: `Bearer ${await obtenerToken(cfg)}`, ...(cuerpo ? { "content-type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : null,
  });
  return res;
}

async function errorDe(res: Response) {
  const cuerpo = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
  const msg = cuerpo.error?.message ?? `error ${res.status}`;
  if (res.status === 404) return new Error("Google Calendar no encuentra el calendario: revisa GOOGLE_CALENDAR_ID y que esté compartido con la cuenta de servicio.");
  if (res.status === 403) return new Error(`Google Calendar rechazó el permiso: ${msg}. El calendario debe estar compartido con la cuenta de servicio con «Hacer cambios en eventos».`);
  return new Error(`Google Calendar: ${msg}`);
}

// Crea el evento o actualiza el existente (si lo borraron en Google, crea uno nuevo). Devuelve su ID y enlace.
export async function guardarEvento(eventoId: string | null, e: Evento): Promise<{ id: string; enlace: string }> {
  const cfg = leerConfig();
  if (!cfg) throw new Error("Google Calendar no está configurado.");
  const fin = new Date(new Date(e.inicio).getTime() + e.minutos * 60_000).toISOString();
  // Sin delegación de dominio Google no deja a una cuenta de servicio invitar gente: el correo queda en la descripción.
  const invitar = !!(cfg.delegado && e.invitado);
  const cuerpo = {
    // «confirmed» también restaura el evento si alguien lo borró en Google.
    summary: e.titulo, description: e.descripcion, status: "confirmed",
    start: { dateTime: e.inicio, timeZone: ZONA_HORARIA }, end: { dateTime: fin, timeZone: ZONA_HORARIA },
    ...(invitar ? { attendees: [{ email: e.invitado }] } : {}),
  };
  const aviso = `?sendUpdates=${invitar ? "all" : "none"}`;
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
  const res = await llamar(cfg, "DELETE", `/events/${encodeURIComponent(eventoId)}?sendUpdates=${cfg.delegado ? "all" : "none"}`);
  if (!res.ok && res.status !== 404 && res.status !== 410) throw await errorDe(res);
}
