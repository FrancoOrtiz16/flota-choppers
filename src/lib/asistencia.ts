import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { diaCaracas } from "@/lib/format";

// Asistencia de choppers fijos (solo administración). Los estados y totales los calculan las funciones SQL
// asistencia_chopper y asistencia_fijos; aquí solo se leen y se registran las excepciones (falta, justificada, compensación).
export type DiaAsistencia =
  Database["public"]["Functions"]["asistencia_chopper"]["Returns"][number];
export type ResumenAsistencia =
  Database["public"]["Functions"]["asistencia_fijos"]["Returns"][number];

export const estadoAsistenciaClase: Record<string, string> = {
  Trabajado: "bg-state-activo/15 text-state-activo border-state-activo/30",
  Compensación: "bg-primary/15 text-primary border-primary/30",
  Falta: "bg-state-error/15 text-state-error border-state-error/40",
  "Falta compensada": "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Justificada: "bg-state-retirado/15 text-state-retirado border-state-retirado/30",
  "Por confirmar": "bg-state-inactivo/10 text-state-inactivo border-dashed",
  Programado: "border-dashed text-muted-foreground",
};

// Rango de un mes («AAAA-MM-01»): del día 1 al último día.
export const rangoMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  const fin = new Date(Date.UTC(a!, m!, 0)).toISOString().slice(0, 10);
  return { desde: mes, hasta: fin };
};
export const mesActualAsistencia = () => `${diaCaracas(new Date().toISOString()).slice(0, 7)}-01`;
export const moverMes = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a!, m! - 1 + n, 1)).toISOString().slice(0, 10);
};

export function useAsistenciaChopper(chopperId: string, mes: string) {
  return useQuery({
    queryKey: ["asistencias", chopperId, mes],
    queryFn: async () => {
      const { desde, hasta } = rangoMes(mes);
      const { data, error } = await supabase.rpc("asistencia_chopper", {
        _chopper: chopperId,
        _desde: desde,
        _hasta: hasta,
      });
      if (error) throw error;
      return data;
    },
  });
}

export function useAsistenciaFijos(mes: string) {
  return useQuery({
    queryKey: ["asistencias", "fijos", mes],
    queryFn: async () => {
      const { desde, hasta } = rangoMes(mes);
      const { data, error } = await supabase.rpc("asistencia_fijos", {
        _desde: desde,
        _hasta: hasta,
      });
      if (error) throw error;
      return data;
    },
  });
}

// Faltas sin compensar de un chopper (en cualquier fecha), para elegir cuál paga una compensación.
export function useFaltasPendientes(chopperId: string) {
  return useQuery({
    queryKey: ["asistencias", chopperId, "pendientes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("asistencias")
        .select("id, fecha, tipo, nota, compensa_falta_id")
        .eq("chopper_id", chopperId)
        .in("tipo", ["Falta", "Compensación"])
        .order("fecha");
      if (error) throw error;
      const pagadas = new Set(data.map((a) => a.compensa_falta_id).filter(Boolean));
      return data.filter((a) => a.tipo === "Falta" && !pagadas.has(a.id));
    },
  });
}

export function traducirErrorAsistencia(msg: string): string {
  if (msg.includes("asistencias_compensa_falta_id_fkey"))
    return "Esa falta ya fue compensada: borra primero el día de compensación.";
  if (msg.includes("asistencias_chopper_id_fecha_key")) return "Ese día ya tiene un registro.";
  if (msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  // Los mensajes del guard ya vienen en español.
  return msg.replace(/^.*?ERROR:\s*/, "");
}
