// Sin dependencias del navegador: lo usan el cliente (al subir el modelo) y el servidor (al rellenarlo).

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

// Nombre del PDF generado, para saber de quién es al descargarlo: el tipo de documento (la primera palabra del
// modelo) y la persona. «Contrato Chopper Regular» para María Pérez → «Contrato María Pérez».
export function nombreDocumento(modelo: string, destinatario: string): string {
  const tipo = modelo.trim().split(/\s+/)[0] || "Documento";
  return `${tipo} ${destinatario}`
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
