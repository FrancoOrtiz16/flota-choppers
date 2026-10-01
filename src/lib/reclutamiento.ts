import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { FLOTAS } from "@/lib/flota";
import type { Documento } from "@/lib/reclutamiento-campos";

export { ETAPAS, ZONAS, documentosFaltantes, type Etapa, type Documento } from "@/lib/reclutamiento-campos";

// Las respuestas completas de la hoja (datos_extra) no viajan en las listas: se piden al abrir la ficha.
export type Candidato = Omit<Database["public"]["Tables"]["candidatos"]["Row"], "documentos" | "datos_extra" | "hash_excel"> & {
  documentos: Documento[];
};
const COLUMNAS_LISTA = "id, clave, origen, en_excel, fila_excel, nombre, cedula, telefono, correo, zona, zona_asignada, direccion, vehiculo, experiencia, experiencia_detalle, documentos, fecha_registro, etapa, etapa_excel, fecha_entrevista, fecha_capacitacion, notas, created_at, updated_at";

// Postulaciones con más de 60 días pasan al Archivo, salvo las que siguen en proceso (entrevista o capacitación).
export const ARCHIVO_DIAS = 60;
export const ETAPAS_EN_PROCESO = ["Entrevista", "Capacitación"] as const;
export const limiteArchivo = () => new Date(Date.now() - ARCHIVO_DIAS * 86_400_000).toISOString();
export type FuenteReclutamiento = Database["public"]["Tables"]["reclutamiento_fuente"]["Row"];
export type CandidatosZona = Database["public"]["Views"]["candidatos_por_zona"]["Row"];

export const etapaClase: Record<string, string> = {
  Propuesta: "bg-primary/10 text-primary border-primary/30",
  Entrevista: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Capacitación: "bg-fleet-mc/15 text-fleet-mc border-fleet-mc/30",
  Aprobado: "bg-state-activo/15 text-state-activo border-state-activo/30",
  Descartado: "bg-state-retirado/15 text-state-retirado border-state-retirado/30",
};

export const etapaTitulo: Record<string, string> = {
  Propuesta: "Propuestas", Entrevista: "Entrevistas", Capacitación: "En capacitación", Aprobado: "Aprobados", Descartado: "Descartados",
};

export const etapaAyuda: Record<string, string> = {
  Propuesta: "Llegó por la hoja; falta contactarlo.",
  Entrevista: "Pendiente o en proceso de entrevista.",
  Capacitación: "Aprobó la entrevista y está en formación.",
  Aprobado: "Listo para registrarse como chopper.",
  Descartado: "No continúa en el proceso.",
};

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

// Día y mes de registro en hora de Caracas, para filtrar por fecha y agrupar por mes.
export const diaCaracas = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Caracas" });
export const mesCaracas = (iso: string) => diaCaracas(iso).slice(0, 7);
export function nombreMes(clave: string) {
  const [a, m] = clave.split("-").map(Number);
  const texto = new Intl.DateTimeFormat("es-VE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(a ?? 2000, (m ?? 1) - 1, 15)));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// La hoja se revisa sola cada minuto mientras la pantalla está abierta (el servidor la descarga como mucho cada 2 minutos).
export const REFRESCO_MS = 60_000;

const PAGINA = 1000;
const PAGINA_ARCHIVO = 50;
const lista = () => `(${ETAPAS_EN_PROCESO.map((e) => `"${e}"`).join(",")})`;

export function useCandidatos() {
  return useQuery({
    queryKey: ["reclutamiento", "candidatos"],
    queryFn: async () => {
      // Solo las activas: recientes o en proceso. Supabase entrega máximo 1000 filas por consulta, se piden por páginas.
      const limite = limiteArchivo();
      const todas: Candidato[] = [];
      for (let desde = 0; ; desde += PAGINA) {
        const { data, error } = await supabase.from("candidatos").select(COLUMNAS_LISTA)
          .or(`fecha_registro.gte.${limite},etapa.in.${lista()}`)
          .order("fecha_registro", { ascending: false }).order("id").range(desde, desde + PAGINA - 1);
        if (error) throw error;
        todas.push(...(data as unknown as Candidato[]));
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
      let consulta = supabase.from("candidatos").select(COLUMNAS_LISTA, { count: "exact" })
        .lt("fecha_registro", limiteArchivo()).not("etapa", "in", lista());
      if (q) consulta = consulta.or(["nombre", "cedula", "telefono", "correo", "zona", "direccion"].map((c) => `${c}.ilike.*${q}*`).join(","));
      const desde = opciones.pagina * PAGINA_ARCHIVO;
      const { data, error, count } = await consulta.order("fecha_registro", { ascending: false }).order("id").range(desde, desde + PAGINA_ARCHIVO - 1);
      if (error) throw error;
      return { filas: data as unknown as Candidato[], total: count ?? 0, paginas: Math.max(1, Math.ceil((count ?? 0) / PAGINA_ARCHIVO)) };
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
  if (msg.includes("candidatos_etapa_check")) return "Etapa no válida.";
  return msg || "No se pudo guardar. Revisa los datos e intenta de nuevo.";
}
