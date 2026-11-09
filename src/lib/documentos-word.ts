// Modelos en Word (.docx) con llaves {nombre}, {cedula}…: se leen al subirlos y se rellenan con docxtemplater.
// Sin dependencias del navegador: lo usan el cliente («Descargar Word lleno», al subir) y el servidor (antes de ConvertAPI).
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import InspectModule from "docxtemplater/js/inspect-module.js";

// Mensaje entendible para los errores de llaves mal escritas en el Word.
export function explicarErrorPlantilla(e: unknown): string {
  const errores = (
    e as {
      properties?: { errors?: { properties?: { id?: string; xtag?: string; context?: string } }[] };
    }
  )?.properties?.errors;
  const primero =
    errores?.[0]?.properties ??
    (e as { properties?: { id?: string; xtag?: string; context?: string } })?.properties;
  if (primero?.id) {
    const cerca =
      primero.xtag || primero.context
        ? ` (cerca de «${(primero.xtag || primero.context || "").slice(0, 40)}»)`
        : "";
    if (primero.id.includes("unclosed") || primero.id.includes("unopened"))
      return `El Word tiene una llave { } sin abrir o sin cerrar${cerca}.`;
    if (primero.id.includes("duplicate"))
      return `El Word tiene llaves dobles {{ }} o repetidas${cerca}. Usa una sola llave a cada lado: {nombre}.`;
    return `El Word tiene un campo mal escrito${cerca}.`;
  }
  return "No se pudo leer el archivo. Asegúrate de que sea un Word .docx (no .doc antiguo).";
}

// Llaves que contiene un .docx. Lanza un error explicado si el archivo o las llaves están mal.
export function detectarCampos(archivo: ArrayBuffer): string[] {
  try {
    const inspector = new InspectModule();
    new Docxtemplater(new PizZip(archivo), { paragraphLoop: true, linebreaks: true, modules: [inspector] });
    return Object.keys(inspector.getAllTags());
  } catch (e) {
    throw new Error(explicarErrorPlantilla(e));
  }
}

// Rellena una copia del modelo: solo cambia el texto de las llaves; estilos, tablas, encabezados e imágenes quedan igual.
export function rellenarDocx(modelo: ArrayBuffer, valores: Record<string, string>): Uint8Array {
  try {
    const doc = new Docxtemplater(new PizZip(modelo), { paragraphLoop: true, linebreaks: true, nullGetter: () => "" });
    doc.render(valores);
    return doc.getZip().generate({ type: "uint8array", compression: "DEFLATE" });
  } catch (e) {
    throw new Error(explicarErrorPlantilla(e));
  }
}

export const MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
