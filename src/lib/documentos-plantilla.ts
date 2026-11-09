// Sin dependencias del navegador ni de Supabase.

// Nombres de uso común en los formularios que significan lo mismo que un dato automático.
const SINONIMOS: Record<string, string> = { ano: "anio", telefono: "whatsapp", celular: "whatsapp", email: "correo" };
// Nombre de un campo del PDF → dato: «Cédula» → cedula, «Fecha corta» → fecha_corta, «Año» → anio.
export function claveCampo(campo: string) {
  const c = campo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return SINONIMOS[c] ?? c;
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
