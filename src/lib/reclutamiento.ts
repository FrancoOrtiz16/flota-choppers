import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { FLOTAS } from "@/lib/flota";
import type { Documento } from "@/lib/reclutamiento-campos";

export { ZONAS, documentosFaltantes, type Documento } from "@/lib/reclutamiento-campos";

// Las respuestas completas de la hoja (datos_extra) no viajan en las listas: se piden al abrir la ficha.
export type Candidato = Omit<Database["public"]["Tables"]["candidatos"]["Row"], "documentos" | "datos_extra" | "hash_excel" | "evento_entrevista" | "evento_capacitacion" | "token_entrega"> & {
  documentos: Documento[];
  // De su etapa: si está en proceso no pasa al Archivo.
  en_proceso?: boolean | null;
};
export type Etapa = string;
export type EtapaReclutamiento = Database["public"]["Tables"]["reclutamiento_etapas"]["Row"];
const COLUMNAS_LISTA = "id, clave, origen, en_excel, fila_excel, nombre, cedula, telefono, correo, zona, zona_asignada, direccion, vehiculo, experiencia, experiencia_detalle, documentos, fecha_registro, etapa, etapa_excel, fecha_entrevista, fecha_capacitacion, notas, created_at, updated_at, documentos_web";

// Los documentos entregados por el enlace se suman a los de la hoja: así cuentan para «Faltan…».
type FilaLista = Omit<Candidato, "documentos"> & { documentos: Documento[]; documentos_web?: { tipo: string; nombre: string; ruta: string; fecha: string }[] | null };
// Cada archivo va por separado: si un documento tiene varios se numeran («Cédula (1/2)»).
const conDocumentosWeb = (filas: unknown[]): Candidato[] =>
  (filas as FilaLista[]).map(({ documentos_web, ...c }) => {
    const web = documentos_web ?? [];
    const total = (tipo: string) => web.filter((d) => d.tipo === tipo).length;
    const numero = (i: number) => web.slice(0, i + 1).filter((d) => d.tipo === web[i]!.tipo).length;
    return {
      ...c,
      documentos: [...c.documentos, ...web.map((d, i) => ({
        nombre: total(d.tipo) > 1 ? `${d.nombre} (${numero(i)}/${total(d.tipo)})` : d.nombre, url: "", tipo: d.tipo, ruta: d.ruta, fecha: d.fecha,
      }))],
    };
  });

// Postulaciones con más de 60 días pasan al Archivo, salvo las que están en una etapa marcada «en proceso».
export const ARCHIVO_DIAS = 60;
export const limiteArchivo = () => new Date(Date.now() - ARCHIVO_DIAS * 86_400_000).toISOString();
export type FuenteReclutamiento = Database["public"]["Tables"]["reclutamiento_fuente"]["Row"];
export type CandidatosZona = Database["public"]["Views"]["candidatos_por_zona"]["Row"];

// Colores que se pueden elegir para una etapa (usan los tokens de color de la app).
export const COLORES_ETAPA = [
  { valor: "naranja", nombre: "Naranja", clase: "bg-primary/10 text-primary border-primary/30", punto: "bg-primary" },
  { valor: "mandarina", nombre: "Mandarina", clase: "bg-fleet-mc/15 text-fleet-mc border-fleet-mc/30", punto: "bg-fleet-mc" },
  { valor: "ambar", nombre: "Ámbar", clase: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30", punto: "bg-state-inactivo" },
  { valor: "verde", nombre: "Verde", clase: "bg-state-activo/15 text-state-activo border-state-activo/30", punto: "bg-state-activo" },
  { valor: "turquesa", nombre: "Turquesa", clase: "bg-fleet-mg/15 text-fleet-mg border-fleet-mg/30", punto: "bg-fleet-mg" },
  { valor: "azul", nombre: "Azul", clase: "bg-fleet-cc/15 text-fleet-cc border-fleet-cc/30", punto: "bg-fleet-cc" },
  { valor: "morado", nombre: "Morado", clase: "bg-fleet-cg/15 text-fleet-cg border-fleet-cg/30", punto: "bg-fleet-cg" },
  { valor: "rojo", nombre: "Rojo", clase: "bg-state-error/15 text-state-error border-state-error/30", punto: "bg-state-error" },
  { valor: "gris", nombre: "Gris", clase: "bg-state-retirado/15 text-state-retirado border-state-retirado/30", punto: "bg-state-retirado" },
] as const;
export const colorEtapa = (valor: string | null | undefined) => COLORES_ETAPA.find((c) => c.valor === valor) ?? COLORES_ETAPA[COLORES_ETAPA.length - 1]!;

// Etapas configuradas en la pestaña Etapas, en su orden.
export function useEtapas() {
  const consulta = useQuery({
    queryKey: ["reclutamiento", "etapas-config"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("reclutamiento_etapas").select("*").order("orden").order("nombre");
      if (error) throw error;
      return data;
    },
  });
  const lista = consulta.data ?? [];
  const clases = Object.fromEntries(lista.map((e) => [e.nombre, colorEtapa(e.color).clase])) as Record<string, string>;
  const ayuda = (nombre: string) => lista.find((e) => e.nombre === nombre)?.descripcion ?? "";
  return { ...consulta, etapas: lista, nombres: lista.map((e) => e.nombre), clases, ayuda };
}

// Zona efectiva: la asignada en la web manda sobre la leída o deducida de la hoja.
export const zonaCandidato = (c: Pick<Candidato, "zona" | "zona_asignada">) => c.zona_asignada.trim() || c.zona.trim();

// Flota en la que encajaría según vehículo (Carro/Moto) y zona (Caracas/Guarenas-Guatire).
export function flotaSugerida(c: Candidato) {
  const v = c.vehiculo.toLowerCase();
  const z = zonaCandidato(c);
  const letra = v.includes("moto") ? "M" : v.includes("carro") || v.includes("auto") ? "C" : null;
  const sufijo = z === "Caracas" ? "C" : z === "Guarenas-Guatire" ? "G" : null;
  return letra && sufijo ? (FLOTAS.find((f) => f.codigo === `${letra}${sufijo}`) ?? null) : null;
}

export { diaCaracas, mesCaracas, nombreMes } from "@/lib/format";

// La hoja se revisa sola cada minuto mientras la pantalla está abierta (el servidor la descarga como mucho cada 2 minutos).
export const REFRESCO_MS = 60_000;

const PAGINA = 1000;
const PAGINA_ARCHIVO = 50;

export function useCandidatos() {
  return useQuery({
    queryKey: ["reclutamiento", "candidatos"],
    queryFn: async () => {
      // Solo las activas: recientes o en proceso. Supabase entrega máximo 1000 filas por consulta, se piden por páginas.
      const limite = limiteArchivo();
      const todas: Candidato[] = [];
      for (let desde = 0; ; desde += PAGINA) {
        const { data, error } = await supabase.from("candidatos_lista").select(`${COLUMNAS_LISTA}, en_proceso`)
          .or(`fecha_registro.gte.${limite},en_proceso.is.true`)
          .order("fecha_registro", { ascending: false }).order("id").range(desde, desde + PAGINA - 1);
        if (error) throw error;
        todas.push(...conDocumentosWeb(data));
        if (data.length < PAGINA) return todas;
      }
    },
  });
}

// El Archivo se pide aparte, por páginas y con búsqueda en la base, solo cuando se abre su pestaña.
export function useCandidatosArchivo(opciones: { busqueda: string; pagina: number; habilitado: boolean }) {
  const q = opciones.busqueda.trim().replace(/[,()*%\\]/g, " ").trim();
  return useQuery({
    queryKey: ["reclutamiento", "archivo", q, opciones.pagina],
    enabled: opciones.habilitado,
    placeholderData: (previo) => previo,
    queryFn: async () => {
      let consulta = supabase.from("candidatos_lista").select(`${COLUMNAS_LISTA}, en_proceso`, { count: "exact" })
        .lt("fecha_registro", limiteArchivo()).eq("en_proceso", false);
      if (q) consulta = consulta.or(["nombre", "cedula", "telefono", "correo", "zona", "direccion"].map((c) => `${c}.ilike.*${q}*`).join(","));
      const desde = opciones.pagina * PAGINA_ARCHIVO;
      const { data, error, count } = await consulta.order("fecha_registro", { ascending: false }).order("id").range(desde, desde + PAGINA_ARCHIVO - 1);
      if (error) throw error;
      return { filas: conDocumentosWeb(data), total: count ?? 0, paginas: Math.max(1, Math.ceil((count ?? 0) / PAGINA_ARCHIVO)) };
    },
  });
}

export function useRespuestasCandidato(id: string | null) {
  return useQuery({
    queryKey: ["reclutamiento", "respuestas", id],
    enabled: !!id,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("candidatos").select("datos_extra").eq("id", id!).single();
      if (error) throw error;
      return (data.datos_extra ?? {}) as Record<string, string>;
    },
  });
}

// IDs de los eventos de Google Calendar de unos candidatos (la vista de la lista no los trae): la agenda marca las citas sin evento.
export function useEventosCalendar(ids: string[]) {
  return useQuery({
    queryKey: ["reclutamiento", "calendar", "eventos", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("candidatos").select("id, evento_entrevista, evento_capacitacion").in("id", ids);
      if (error) throw error;
      return Object.fromEntries(data.map((c) => [c.id, { entrevista: c.evento_entrevista, capacitacion: c.evento_capacitacion }]));
    },
  });
}

export function useHistorialEtapas(id: string | null) {
  return useQuery({
    queryKey: ["reclutamiento", "etapas", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("candidato_etapas_detalle").select("*").eq("candidato_id", id!).order("fecha", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useFuenteReclutamiento() {
  return useQuery({
    queryKey: ["reclutamiento", "fuente"],
    queryFn: async () => {
      const { data, error } = await supabase.from("reclutamiento_fuente").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useCandidatosPorZona() {
  return useQuery({
    queryKey: ["reclutamiento", "zonas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("candidatos_por_zona").select("*").order("total", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function traducirErrorReclutamiento(msg: string): string {
  if (msg.includes("se editan en la hoja")) return "Nombre, zona y documentos se corrigen en la hoja de Excel; la web los toma en la próxima sincronización.";
  if (msg.includes("No tienes permiso") || msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  if (msg.includes("candidatos_etapa_fk")) return "Esa etapa ya no existe; recarga la página.";
  if (msg.includes("reclutamiento_etapas_nombre_key")) return "Ya existe una etapa con ese nombre.";
  if (msg.includes("reclutamiento_etapas_nombre_check")) return "El nombre de la etapa debe tener entre 2 y 40 caracteres.";
  return msg || "No se pudo guardar. Revisa los datos e intenta de nuevo.";
}

// Candidatos aprobados (de cualquier fecha, también los del Archivo): Flota los muestra hasta que se registran como chopper.
export const ETAPA_APROBADO = "Aprobado";
export function useCandidatosAprobados() {
  return useQuery({
    queryKey: ["reclutamiento", "aprobados"],
    queryFn: async () => {
      const { data, error } = await supabase.from("candidatos_lista").select(COLUMNAS_LISTA)
        .eq("etapa", ETAPA_APROBADO).order("updated_at", { ascending: false }).limit(1000);
      if (error) throw error;
      return conDocumentosWeb(data);
    },
  });
}

export const soloDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

// Datos de la hoja llevados al formulario de chopper: cédula y WhatsApp normalizados (58414… → 0414…), vehículo y flota sugerida.
export function datosChopperDeCandidato(c: Candidato) {
  const tel = soloDigitos(c.telefono);
  const whatsapp = tel.startsWith("58") ? `0${tel.slice(2)}` : tel.length === 10 && tel.startsWith("4") ? `0${tel}` : tel;
  const v = c.vehiculo.toLowerCase();
  const tieneMoto = v.includes("moto");
  const tieneCarro = v.includes("carro") || v.includes("auto");
  const correo = c.correo.trim();
  return {
    nombre: c.nombre.trim(),
    cedula: soloDigitos(c.cedula),
    correo: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) ? correo : "",
    whatsapp,
    ...(tieneMoto || tieneCarro ? { vehiculo: (tieneMoto && tieneCarro ? "Ambos" : tieneMoto ? "Moto" : "Carro") as "Carro" | "Moto" | "Ambos" } : {}),
    ...(flotaSugerida(c) ? { flota: flotaSugerida(c)!.codigo } : {}),
    comentarios: `Ingresó por reclutamiento${zonaCandidato(c) ? ` (zona ${zonaCandidato(c)})` : ""}.`,
  };
}
