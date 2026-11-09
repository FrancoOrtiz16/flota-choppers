// Conversión de Word a PDF con ConvertAPI (solo servidor). El token es el secreto CONVERTAPI_SECRET de Lovable.
export const NOMBRE_SECRETO = "CONVERTAPI_SECRET";
export const conversionConfigurada = () => !!process.env[NOMBRE_SECRETO]?.trim();

const aBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const deBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Convierte el .docx a PDF (fiel al Word). El token va como «Authorization: Bearer <token>», no como ?Secret=.
// ConvertAPI no guarda el archivo (StoreFile = false). Si responde un error, se muestra su código y mensaje reales.
export async function docxAPdf(docx: Uint8Array, nombre: string): Promise<Uint8Array> {
  const token = process.env[NOMBRE_SECRETO]?.trim();
  if (!token) throw new Error(`Falta el secreto ${NOMBRE_SECRETO} en Lovable con el token de ConvertAPI.`);
  let res: Response;
  try {
    res = await fetch("https://v2.convertapi.com/convert/docx/to/pdf", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        Parameters: [
          { Name: "File", FileValue: { Name: `${nombre}.docx`, Data: aBase64(docx) } },
          { Name: "StoreFile", Value: false },
        ],
      }),
    });
  } catch (e) {
    throw new Error(`No se pudo conectar con ConvertAPI: ${(e as Error).message}`);
  }
  if (!res.ok) {
    const texto = await res.text().catch(() => "");
    let detalle = texto.slice(0, 300);
    try {
      const j = JSON.parse(texto) as { Code?: number | string; Message?: string; message?: string };
      detalle = [j.Code, j.Message ?? j.message].filter((x) => x !== undefined && x !== "").join(" · ") || detalle;
    } catch { /* respuesta sin JSON: se muestra el texto */ }
    console.error("[ConvertAPI]", res.status, texto.slice(0, 500));
    throw new Error(`ConvertAPI respondió HTTP ${res.status}${detalle ? `: ${detalle}` : ""}`);
  }
  const json = (await res.json()) as { Files?: { FileData?: string }[] };
  const datos = json.Files?.[0]?.FileData;
  if (!datos) throw new Error("ConvertAPI respondió sin el PDF.");
  return deBase64(datos);
}
