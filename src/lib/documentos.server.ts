import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { explicarErrorPlantilla } from "@/lib/documentos-plantilla";

// Clave de ConvertAPI (convertapi.com → Authentication → API Token), guardada como secreto en Lovable.
export const conversionConfigurada = () => !!process.env["CONVERTAPI_SECRET"]?.trim();

// Rellena una copia del modelo: solo cambia el texto de las llaves; estilos, tablas, encabezados e imágenes quedan igual.
export function rellenarDocx(modelo: ArrayBuffer, valores: Record<string, string>): Uint8Array {
  try {
    const doc = new Docxtemplater(new PizZip(modelo), {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => "",
    });
    doc.render(valores);
    return doc.getZip().generate({ type: "uint8array", compression: "DEFLATE" });
  } catch (e) {
    throw new Error(explicarErrorPlantilla(e));
  }
}

const aBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const deBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Convierte el .docx a PDF con el motor de ConvertAPI (fiel al Word). No guarda el archivo en sus servidores.
export async function docxAPdf(docx: Uint8Array, nombre: string): Promise<Uint8Array> {
  const token = process.env["CONVERTAPI_SECRET"]?.trim();
  if (!token)
    throw new Error("Falta configurar la conversión a PDF (secreto CONVERTAPI_SECRET en Lovable).");
  const res = await fetch("https://v2.convertapi.com/convert/docx/to/pdf", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      Parameters: [
        { Name: "File", FileValue: { Name: `${nombre}.docx`, Data: aBase64(docx) } },
        { Name: "StoreFile", Value: false },
      ],
    }),
  });
  if (!res.ok) {
    const detalle = await res.text().catch(() => "");
    console.error("[ConvertAPI]", res.status, detalle.slice(0, 500));
    if (res.status === 401 || res.status === 403)
      throw new Error(
        "La clave de ConvertAPI no es válida o se acabaron las conversiones del plan.",
      );
    throw new Error(
      "El servicio de conversión a PDF no respondió. Intenta de nuevo en unos minutos.",
    );
  }
  const json = (await res.json()) as { Files?: { FileData?: string }[] };
  const datos = json.Files?.[0]?.FileData;
  if (!datos) throw new Error("El servicio de conversión no devolvió el PDF.");
  return deBase64(datos);
}
