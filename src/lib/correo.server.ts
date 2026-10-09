// Gmail a través del conector de Lovable: el correo sale de la cuenta conectada (soporte@choppiapp.com) y queda en
// «Enviados». Secretos: LOVABLE_API_KEY y GOOGLE_MAIL_API_KEY (los pone el conector al conectar Gmail en Lovable).

const GATEWAY = "https://connector-gateway.lovable.dev/google_mail";
// Gmail admite hasta 25 MB de adjuntos por correo.
export const MAX_ADJUNTOS_BYTES = 25 * 1024 * 1024;
// Por encima de esto el mensaje se sube como archivo (endpoint de subida) en vez de ir dentro del JSON.
const MAX_JSON_BYTES = 4 * 1024 * 1024;

export type Adjunto = { nombre: string; tipo: string; datos: Uint8Array };
export type Correo = {
  para: string[];
  cc: string[];
  cco: string[];
  asunto: string;
  mensaje: string;
  adjuntos: Adjunto[];
};

function leerConfig() {
  const lovable = process.env["LOVABLE_API_KEY"];
  const conexion = process.env["GOOGLE_MAIL_API_KEY"] ?? process.env["GMAIL_API_KEY"];
  return lovable && conexion ? { lovable, conexion } : null;
}

export const correoConfigurado = () => leerConfig() !== null;

// Sin Buffer: el servidor corre en Cloudflare.
const base64 = (datos: Uint8Array) => {
  let s = "";
  for (let i = 0; i < datos.length; i += 0x8000)
    s += String.fromCharCode(...datos.subarray(i, i + 0x8000));
  return btoa(s);
};
const base64url = (datos: Uint8Array) =>
  base64(datos).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enLineas = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n");
// Encabezados con acentos (asunto, nombres de archivo): RFC 2047.
const encabezado = (texto: string) =>
  /^[\x20-\x7e]*$/.test(texto) ? texto : `=?UTF-8?B?${base64(new TextEncoder().encode(texto))}?=`;
const sinSaltos = (texto: string) => texto.replace(/[\r\n]+/g, " ").trim();

// Mensaje MIME: texto del correo + un adjunto por archivo.
export function armarMime(c: Correo): Uint8Array<ArrayBuffer> {
  const limite = `choppi-${crypto.randomUUID()}`;
  const partes = [
    `To: ${c.para.join(", ")}`,
    ...(c.cc.length ? [`Cc: ${c.cc.join(", ")}`] : []),
    ...(c.cco.length ? [`Bcc: ${c.cco.join(", ")}`] : []),
    `Subject: ${encabezado(sinSaltos(c.asunto))}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${limite}"`,
    "",
    `--${limite}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    enLineas(base64(new TextEncoder().encode(c.mensaje.replace(/\r?\n/g, "\r\n")))),
  ];
  for (const a of c.adjuntos) {
    const nombre = sinSaltos(a.nombre).replace(/"/g, "'");
    partes.push(
      `--${limite}`,
      `Content-Type: ${a.tipo}; name="${encabezado(nombre)}"`,
      `Content-Disposition: attachment; filename="${encabezado(nombre)}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      "Content-Transfer-Encoding: base64",
      "",
      enLineas(base64(a.datos)),
    );
  }
  partes.push(`--${limite}--`, "");
  return new TextEncoder().encode(partes.join("\r\n"));
}

async function errorDe(res: Response) {
  const texto = await res.text().catch(() => "");
  console.error(`[Gmail] ${res.status}: ${texto.slice(0, 500)}`);
  let msg = texto;
  try {
    msg = (JSON.parse(texto) as { error?: { message?: string } }).error?.message ?? texto;
  } catch {
    /* texto plano */
  }
  if (res.status === 401 || res.status === 403)
    return new Error(
      `Gmail rechazó el envío: revisa la conexión de Gmail en Lovable. (${msg.slice(0, 200)})`,
    );
  return new Error(`Gmail [${res.status}]: ${msg.slice(0, 300)}`);
}

// Envía el correo y devuelve el id del mensaje en Gmail.
export async function enviarGmail(c: Correo): Promise<string> {
  const cfg = leerConfig();
  if (!cfg) throw new Error("Gmail no está conectado (conector de Gmail en Lovable).");
  const mime = armarMime(c);
  const auth = { Authorization: `Bearer ${cfg.lovable}`, "X-Connection-Api-Key": cfg.conexion };
  const res =
    mime.byteLength <= MAX_JSON_BYTES
      ? await fetch(`${GATEWAY}/gmail/v1/users/me/messages/send`, {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/json" },
          body: JSON.stringify({ raw: base64url(mime) }),
        })
      : await fetch(`${GATEWAY}/upload/gmail/v1/users/me/messages/send?uploadType=media`, {
          method: "POST",
          headers: { ...auth, "Content-Type": "message/rfc822" },
          body: mime,
        });
  if (!res.ok) throw await errorDe(res);
  return ((await res.json()) as { id: string }).id;
}
