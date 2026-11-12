import Papa from "papaparse";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { numeroWhatsApp } from "@/lib/whatsapp";

// Investigación de clientes: por qué los usuarios registrados no han comprado.
// Las opciones de la encuesta deben coincidir con los CHECK de drizzle/migrations/0034_investigacion_clientes.sql.
// Cada opción trae la mejora sugerida que muestra el dashboard.

export const MOTIVOS = [
  { motivo: "No sé bien cómo funciona", mejora: "Enviar un tutorial corto (video o carrusel) y acompañar la primera compra por WhatsApp." },
  { motivo: "Precios altos", mejora: "Comparar precios con la tienda física, destacar promociones y revisar el margen de los productos más buscados." },
  { motivo: "Costo del delivery", mejora: "Probar envío gratis en la primera compra o a partir de un monto mínimo." },
  { motivo: "No encontré lo que busco", mejora: "Leer en los comentarios qué buscaban y sumar esos comercios o productos." },
  { motivo: "No hay cobertura en mi zona", mejora: "Cruzar las zonas de estos clientes con Mapas y priorizar ahí la expansión; avisarles cuando lleguemos." },
  { motivo: "Problemas para registrarme o pagar", mejora: "Revisar con producto el registro y el pago, y llamar a estos clientes para guiarlos paso a paso." },
  { motivo: "Métodos de pago que no me sirven", mejora: "Sumar el método de pago más pedido (Pago móvil, Zelle, efectivo…)." },
  { motivo: "No confío / prefiero comprar en persona", mejora: "Mostrar reseñas, garantía de reembolso y el seguimiento del pedido en vivo." },
  { motivo: "Tiempos de entrega", mejora: "Comunicar el tiempo estimado real y reforzar la flota en horas pico (Comercios → demanda vs cobertura)." },
  { motivo: "Uso otra app", mejora: "Dar un incentivo para probar Choppi y comunicar lo que nos diferencia." },
  { motivo: "No lo he necesitado", mejora: "Recordatorios en momentos de compra (fin de semana, quincena) con una oferta puntual." },
  { motivo: "Otro", mejora: "Leer los comentarios para descubrir motivos nuevos." },
] as const;

export const FALTANTES = [
  { faltante: "Cupón o descuento en la primera compra", mejora: "Campaña de cupón de bienvenida para clientes sin compras." },
  { faltante: "Envío gratis", mejora: "Envío gratis en la primera compra o desde un monto mínimo." },
  { faltante: "Más comercios o productos", mejora: "Sumar comercios en las categorías más pedidas." },
  { faltante: "Cobertura en mi zona", mejora: "Ampliar la cobertura donde se concentran estos clientes." },
  { faltante: "Más métodos de pago", mejora: "Agregar los métodos de pago que más piden." },
  { faltante: "Saber cómo funciona la app", mejora: "Guía de primera compra dentro de la app y por WhatsApp." },
  { faltante: "Entregas más rápidas", mejora: "Reducir tiempos de entrega y mostrar el estimado antes de pagar." },
  { faltante: "Atención por WhatsApp", mejora: "Canal de WhatsApp para dudas y pedidos asistidos." },
  { faltante: "Nada, pronto compraré", mejora: "Seguimiento con un recordatorio y una oferta en los próximos días." },
  { faltante: "Otro", mejora: "Revisar los comentarios de estos clientes." },
] as const;

export type Motivo = (typeof MOTIVOS)[number]["motivo"];
export type Faltante = (typeof FALTANTES)[number]["faltante"];

export const INTENCION = [
  { valor: 1, texto: "Nada probable" },
  { valor: 2, texto: "Poco probable" },
  { valor: 3, texto: "Tal vez" },
  { valor: 4, texto: "Probable" },
  { valor: 5, texto: "Muy probable" },
] as const;


// Mismo esquema para la página pública y la función de servidor.
export const respuestaClienteSchema = z.object({
  token: z.string().uuid("Este enlace no es válido."),
  motivo: z.enum(MOTIVOS.map((m) => m.motivo) as [Motivo, ...Motivo[]], { errorMap: () => ({ message: "Elige el motivo principal." }) }),
  faltantes: z.array(z.enum(FALTANTES.map((f) => f.faltante) as [Faltante, ...Faltante[]])).min(1, "Marca al menos una opción de lo que te falta.").max(3, "Marca hasta 3 opciones."),
  intencion: z.number({ invalid_type_error: "Dinos qué tan probable es que compres." }).int().min(1, "Dinos qué tan probable es que compres.").max(5),
  comentario: z.string().max(1000, "El comentario puede tener hasta 1000 caracteres.").default(""),
});
export type RespuestaCliente = z.infer<typeof respuestaClienteSchema>;

// ============ Importación JSON / CSV ============
export type FilaCliente = {
  id_externo?: string; nombre?: string; telefono?: string; email?: string; zona?: string;
  registrado_at?: string; ultima_compra_at?: string; pedidos?: string; datos?: Record<string, string>;
};
type Campo = Exclude<keyof FilaCliente, "datos">;

// Nombres de columna aceptados (sin acentos, minúsculas, sin espacios ni guiones).
const ALIAS: Record<Campo, string[]> = {
  id_externo: ["id", "idexterno", "userid", "idusuario", "usuarioid", "clienteid", "idcliente", "uid", "customerid"],
  nombre: ["nombre", "name", "fullname", "nombrecompleto", "cliente", "usuario", "displayname"],
  telefono: ["telefono", "phone", "phonenumber", "celular", "whatsapp", "movil", "tlf", "numero", "mobile"],
  email: ["email", "correo", "mail", "correoelectronico"],
  zona: ["zona", "ciudad", "city", "zone", "sector", "municipio"],
  registrado_at: ["registradoat", "fecharegistro", "registro", "createdat", "registeredat", "signupdate", "fechadecreacion", "creado"],
  ultima_compra_at: ["ultimacompraat", "ultimacompra", "lastorderat", "lastpurchase", "lastorder", "fechaultimacompra"],
  pedidos: ["pedidos", "orders", "totalorders", "compras", "orderscount", "cantidadpedidos", "numpedidos", "totalcompras"],
};
const normalizarColumna = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const CAMPO_DE: Record<string, Campo> = Object.fromEntries(
  (Object.entries(ALIAS) as [Campo, string[]][]).flatMap(([campo, alias]) => alias.map((a) => [a, campo])),
);
const PARTES_NOMBRE = { firstname: 0, nombres: 0, primernombre: 0, lastname: 1, apellido: 1, apellidos: 1 } as Record<string, number>;

const texto = (v: unknown): string | undefined => {
  if (v == null) return undefined;
  if (typeof v === "object") return JSON.stringify(v).slice(0, 500);
  const t = String(v).trim();
  return t ? t.slice(0, 500) : undefined;
};

function aFila(obj: Record<string, unknown>): FilaCliente {
  const fila: FilaCliente = {};
  const datos: Record<string, string> = {};
  const partes: string[] = [];
  for (const [col, valor] of Object.entries(obj)) {
    const t = texto(valor);
    if (t == null) continue;
    const n = normalizarColumna(col);
    const campo = CAMPO_DE[n];
    if (campo && fila[campo] == null) fila[campo] = t;
    else if (n in PARTES_NOMBRE) partes[PARTES_NOMBRE[n]!] = t;
    else if (Object.keys(datos).length < 30) datos[col.slice(0, 60)] = t;
  }
  if (!fila.nombre && partes.length) fila.nombre = partes.filter(Boolean).join(" ");
  if (Object.keys(datos).length) fila.datos = datos;
  return fila;
}

export type ArchivoClientes = {
  origen: "json" | "csv";
  filas: FilaCliente[];
  total: number;
  sinIdentificar: number;
  repetidos: number;
  sinTelefono: number;
  columnas: string[];
};

// Lee un JSON (lista de clientes, o un objeto con la lista en clientes/data/users/items) o un CSV con encabezados.
export async function leerArchivoClientes(archivo: File): Promise<ArchivoClientes> {
  const contenido = await archivo.text();
  const esJson = /\.json$/i.test(archivo.name) || /^\s*[[{]/.test(contenido);
  let objetos: Record<string, unknown>[];
  let columnas: string[];
  if (esJson) {
    let v: unknown;
    try { v = JSON.parse(contenido); } catch { throw new Error("El archivo JSON no es válido."); }
    if (v && !Array.isArray(v) && typeof v === "object") {
      const o = v as Record<string, unknown>;
      v = o["clientes"] ?? o["data"] ?? o["users"] ?? o["usuarios"] ?? o["items"] ?? o["results"] ?? Object.values(o).find(Array.isArray);
    }
    if (!Array.isArray(v)) throw new Error("El JSON debe ser una lista de clientes.");
    objetos = v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
    columnas = [...new Set(objetos.slice(0, 200).flatMap((o) => Object.keys(o)))];
  } else {
    const r = Papa.parse<Record<string, string>>(contenido.replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy", delimitersToGuess: [",", ";", "\t", "|"] });
    if (!r.meta.fields?.length) throw new Error("El CSV debe traer una fila de encabezados (nombre, telefono…).");
    objetos = r.data;
    columnas = r.meta.fields;
  }
  if (!objetos.length) throw new Error("El archivo no trae clientes.");
  if (objetos.length > 20000) throw new Error("Máximo 20.000 clientes por archivo; divídelo en partes.");

  const vistos = new Set<string>();
  const filas: FilaCliente[] = [];
  let sinIdentificar = 0, repetidos = 0, sinTelefono = 0;
  for (const o of objetos) {
    const f = aFila(o);
    const tel = numeroWhatsApp(f.telefono);
    if (!f.id_externo && !tel) { sinIdentificar++; continue; }
    const clave = f.id_externo ? `i:${f.id_externo}` : `t:${tel}`;
    if (vistos.has(clave)) { repetidos++; continue; }
    vistos.add(clave);
    if (!tel) sinTelefono++;
    filas.push(f);
  }
  return { origen: esJson ? "json" : "csv", filas, total: objetos.length, sinIdentificar, repetidos, sinTelefono, columnas };
}

export const columnasReconocidas = (columnas: string[]) =>
  columnas.map((c) => ({ columna: c, campo: CAMPO_DE[normalizarColumna(c)] ?? (normalizarColumna(c) in PARTES_NOMBRE ? "nombre" : null) }));

export const ETIQUETA_CAMPO: Record<Campo, string> = {
  id_externo: "ID del cliente", nombre: "Nombre", telefono: "Teléfono", email: "Correo", zona: "Zona",
  registrado_at: "Fecha de registro", ultima_compra_at: "Última compra", pedidos: "Pedidos",
};

export const resultadoImportacionSchema = z.object({ nuevos: z.number(), actualizados: z.number(), omitidos: z.number() });

// ============ Consultas ============
export const enlaceEncuesta = (token: string) => `${window.location.origin}/encuesta-cliente/${token}`;

// Variables de la plantilla «encuesta_cliente»: la usan el botón WhatsApp de la lista y la cola de envío.
export const variablesEncuesta = (c: { nombre: string; token_encuesta: string }) => ({
  nombre: c.nombre.trim().split(/\s+/)[0] || "",
  enlace: enlaceEncuesta(c.token_encuesta),
});

export function useResumenInvestigacion() {
  return useQuery({
    queryKey: ["investigacion-clientes", "resumen"],
    queryFn: async () => {
      const [r, m, f] = await Promise.all([
        supabase.from("investigacion_clientes_resumen").select("*").maybeSingle(),
        supabase.from("investigacion_clientes_motivos").select("*"),
        supabase.from("investigacion_clientes_faltantes").select("*"),
      ]);
      const fallo = [r, m, f].find((x) => x.error);
      if (fallo?.error) throw fallo.error;
      return { resumen: r.data, motivos: m.data ?? [], faltantes: f.data ?? [] };
    },
  });
}

export type ClienteEstado = {
  id: string; id_externo: string | null; nombre: string; telefono: string | null; email: string | null; zona: string | null;
  registrado_at: string | null; ultima_compra_at: string | null; pedidos: number | null; origen: string; token_encuesta: string;
  contactos: number; contactado_at: string | null; created_at: string; sin_compras: boolean;
  estado: "Sin contactar" | "Contactado" | "Respondió";
  motivo: string | null; faltantes: string[] | null; intencion: number | null; comentario: string | null; respondido_at: string | null;
};

export function useClientesInvestigacion() {
  return useQuery({
    queryKey: ["investigacion-clientes", "lista"],
    queryFn: async (): Promise<ClienteEstado[]> => {
      // Se pide por páginas: la API devuelve hasta 1000 filas por consulta.
      const todos: ClienteEstado[] = [];
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await supabase.from("clientes_investigacion_estado")
          .select("id, id_externo, nombre, telefono, email, zona, registrado_at, ultima_compra_at, pedidos, origen, token_encuesta, contactos, contactado_at, created_at, sin_compras, estado, motivo, faltantes, intencion, comentario, respondido_at")
          .order("created_at", { ascending: false }).order("id").range(desde, desde + 999);
        if (error) throw error;
        todos.push(...((data ?? []) as ClienteEstado[]));
        if (!data || data.length < 1000) break;
      }
      return todos;
    },
  });
}
