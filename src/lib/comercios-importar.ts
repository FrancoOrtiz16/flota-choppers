// Comercios → «Importar fichas». Aquí solo se lee el archivo y se arma la lista; el cruce, qué campos se llenan y el
// resumen los decide la base (importar_fichas_comercios / simular_importacion_fichas).
export const CAMPOS_FICHA = [
  "id_sistema", "nombre", "marca", "direccion", "horario", "zona", "contacto", "notas_operativas",
  "latitud", "longitud", "pedidos_totales", "ultimo_pedido",
] as const;
export type CampoFicha = (typeof CAMPOS_FICHA)[number];
export type FichaComercio = Partial<Record<CampoFicha, string | number | null>>;

export type ResumenFichas = {
  total: number; creados: number; actualizados: number; sin_cambios: number; por_id: number;
  nuevos: string[]; ambiguos: string[]; conflictos: string[]; invalidos: string[]; zonas_desconocidas: string[];
};

const valor = (v: unknown): string | number | null =>
  v == null ? null : typeof v === "number" ? (Number.isFinite(v) ? v : null) : typeof v === "string" ? v : typeof v === "boolean" ? String(v) : null;

// Acepta una lista de comercios o un objeto que la traiga en «comercios» o «data». Solo pasan los campos conocidos;
// los demás se ignoran y se avisan una vez.
export function leerFichas(texto: string): { fichas: FichaComercio[]; ignorados: string[] } {
  let datos: unknown;
  try {
    datos = JSON.parse(texto.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("El archivo no es un JSON válido.");
  }
  const lista = Array.isArray(datos) ? datos
    : datos && typeof datos === "object" ? ((datos as Record<string, unknown>)["comercios"] ?? (datos as Record<string, unknown>)["data"]) : null;
  if (!Array.isArray(lista)) throw new Error("El JSON debe ser una lista de comercios: [{ \"nombre\": …, \"direccion\": … }, …].");
  if (!lista.length) throw new Error("La lista está vacía.");
  const ignorados = new Set<string>();
  const fichas = lista.map((fila, i) => {
    if (!fila || typeof fila !== "object" || Array.isArray(fila)) throw new Error(`El elemento ${i + 1} no es un comercio (debe ser un objeto con sus campos).`);
    const ficha: FichaComercio = {};
    for (const [k, v] of Object.entries(fila as Record<string, unknown>)) {
      const clave = k.trim().toLowerCase();
      if ((CAMPOS_FICHA as readonly string[]).includes(clave)) ficha[clave as CampoFicha] = valor(v);
      else ignorados.add(k);
    }
    return ficha;
  });
  return { fichas, ignorados: [...ignorados] };
}
