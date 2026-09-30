import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { FLOTAS } from "@/lib/flota";
import type { Documento } from "@/lib/reclutamiento-excel";

export { ETAPAS, ZONAS, documentosFaltantes, type Etapa, type Documento } from "@/lib/reclutamiento-excel";

export type Candidato = Omit<Database["public"]["Tables"]["candidatos"]["Row"], "documentos" | "datos_extra"> & {
  documentos: Documento[];
  datos_extra: Record<string, string>;
};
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

// La hoja se revisa sola cada minuto mientras la pantalla está abierta.
export const REFRESCO_MS = 60_000;

const PAGINA = 1000;

export function useCandidatos() {
  return useQuery({
    queryKey: ["reclutamiento", "candidatos"],
    refetchInterval: REFRESCO_MS,
    queryFn: async () => {
      // Supabase entrega como máximo 1000 filas por consulta: se piden por páginas hasta traerlas todas.
      const todas: Candidato[] = [];
      for (let desde = 0; ; desde += PAGINA) {
        const { data, error } = await supabase.from("candidatos").select("*")
          .order("fecha_registro", { ascending: false }).order("id").range(desde, desde + PAGINA - 1);
        if (error) throw error;
        todas.push(...(data as Candidato[]));
        if (data.length < PAGINA) return todas;
      }
    },
  });
}

export function useFuenteReclutamiento() {
  return useQuery({
    queryKey: ["reclutamiento", "fuente"],
    refetchInterval: REFRESCO_MS,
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
