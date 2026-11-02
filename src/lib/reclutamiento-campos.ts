// Datos del formulario de reclutamiento que no necesitan la librería de Excel (xlsx).
// La pantalla importa desde aquí; xlsx solo se descarga al importar un archivo.

// Los de la hoja traen url; los entregados por el enlace del candidato traen ruta (archivo privado: se abre con un enlace firmado).
export type Documento = { nombre: string; url: string; tipo?: string; ruta?: string; fecha?: string };

export const CAMPO_TEXTO: Record<string, string> = {
  fecha_registro: "Fecha de registro", tipo_cedula: "Tipo de cédula", cedula: "Cédula", correo: "Correo", telefono: "Teléfono", apellido: "Apellido",
  nombre: "Nombre", zona: "Zona", direccion: "Dirección", etapa_excel: "Etapa", vehiculo: "Vehículo", experiencia: "Experiencia en entregas", experiencia_detalle: "Dónde tiene experiencia",
};

// Documentos del formulario de nuevos choppers. El tipo se reconoce por el encabezado de la columna del archivo.
export const TIPOS_DOCUMENTO = [
  { tipo: "cedula", nombre: "Cédula", claves: ["cedula"], requerido: true },
  { tipo: "licencia", nombre: "Licencia de conducir", claves: ["licencia"], requerido: true },
  { tipo: "rif", nombre: "RIF", claves: ["rif"], requerido: true },
  { tipo: "registro", nombre: "Certificado de registro / carnet de circulación", claves: ["certificado de registro", "carnet de circulacion"], requerido: true },
  { tipo: "rcv", nombre: "RCV", claves: ["responsabilidad civil", "rcv"], requerido: true },
  { tipo: "foto", nombre: "Foto tipo carnet", claves: ["foto"], requerido: true },
  { tipo: "antecedentes", nombre: "Antecedentes penales", claves: ["antecedentes"], requerido: false },
] as const;

const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function tipoDocumento(encabezado: string): { tipo?: string; nombre: string } {
  const n = normalizar(encabezado);
  const t = TIPOS_DOCUMENTO.find((d) => d.claves.some((k) => new RegExp(`\\b${k}\\b`).test(n)));
  if (!t) return { nombre: encabezado };
  // Los papeles del segundo vehículo son opcionales y no cuentan para los requeridos.
  if (n.includes("segundo vehiculo")) return { tipo: `${t.tipo}_2`, nombre: `${t.nombre} (2.º vehículo)` };
  return { tipo: t.tipo, nombre: t.nombre };
}

// Documentos que se piden por el enlace de entrega (los del segundo vehículo siguen llegando por la hoja).
export const DOCUMENTOS_ENTREGA = TIPOS_DOCUMENTO.map(({ tipo, nombre, requerido }) => ({ tipo, nombre, requerido }));
export const PDF_MAX_BYTES = 10 * 1024 * 1024;
// Archivos por documento (cada foto o PDF queda por separado).
export const ARCHIVOS_MAX_POR_DOCUMENTO = 6;

// Documentos obligatorios que el candidato todavía no ha subido.
export function documentosFaltantes(docs: Documento[]): string[] {
  const tiene = new Set(docs.map((d) => d.tipo));
  return TIPOS_DOCUMENTO.filter((d) => d.requerido && !tiene.has(d.tipo)).map((d) => d.nombre);
}

// Zonas de operación (las mismas de las flotas). Si la hoja no trae una columna de zona, se deduce de la dirección.
export const ZONAS = ["Caracas", "Guarenas-Guatire"] as const;

// Convierte el enlace que se copia desde Google Sheets, OneDrive o SharePoint en uno de descarga directa.
export function enlaceDescarga(entrada: string): string {
  let u: URL;
  try { u = new URL(entrada.trim()); } catch { throw new Error("El enlace no es válido."); }
  if (u.protocol !== "https:") throw new Error("El enlace debe empezar por https://");
  const host = u.hostname.toLowerCase();

  if (host === "docs.google.com") {
    const m = /^\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(u.pathname);
    if (!m) throw new Error("Usa el enlace de una hoja de Google Sheets.");
    // Enlaces «Publicar en la web» (/d/e/…/pub) y de exportación ya descargan la hoja.
    if (m[1] === "e" || /\/(pub|export)$/.test(u.pathname)) return u.toString();
    const gid = u.searchParams.get("gid") ?? /gid=(\d+)/.exec(u.hash)?.[1];
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
  }
  if (host === "1drv.ms" || host === "onedrive.live.com" || host.endsWith(".sharepoint.com")) {
    u.searchParams.set("download", "1");
    return u.toString();
  }
  throw new Error("Usa un enlace de Google Sheets, OneDrive o SharePoint.");
}
