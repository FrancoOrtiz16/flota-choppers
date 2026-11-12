import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { formatHora12 } from "@/lib/format";

export type Turno = Database["public"]["Tables"]["turnos"]["Row"];
export type Chopper = Database["public"]["Views"]["choppers_resumen"]["Row"];
export type ChopperInsert = Database["public"]["Tables"]["choppers"]["Insert"];

export const FLOTAS = [
  { codigo: "CC", nombre: "Carros Caracas", clase: "bg-fleet-cc", texto: "text-fleet-cc", borde: "border-fleet-cc" },
  { codigo: "MC", nombre: "Motos Caracas", clase: "bg-fleet-mc", texto: "text-fleet-mc", borde: "border-fleet-mc" },
  { codigo: "CG", nombre: "Carros Guarenas-Guatire", clase: "bg-fleet-cg", texto: "text-fleet-cg", borde: "border-fleet-cg" },
  { codigo: "MG", nombre: "Motos Guarenas-Guatire", clase: "bg-fleet-mg", texto: "text-fleet-mg", borde: "border-fleet-mg" },
] as const;
export type FlotaCodigo = (typeof FLOTAS)[number]["codigo"];
// Flota provisional de los choppers «Por completar» que crea la importación de pedidos.
export const FLOTA_PENDIENTE = { codigo: "PC", nombre: "Flota por completar", clase: "bg-muted", texto: "text-muted-foreground", borde: "border-muted" } as const;
export const flotaInfo = (c: string | null | undefined) => (c === FLOTA_PENDIENTE.codigo ? FLOTA_PENDIENTE : FLOTAS.find((f) => f.codigo === c) ?? FLOTAS[0]);

// Zona operativa de cada flota: al enviar la lista de activos se separan Caracas y Guarenas-Guatire.
export const ZONAS = [
  { codigo: "caracas", nombre: "Caracas", flotas: ["CC", "MC"] },
  { codigo: "guarenas", nombre: "Guarenas-Guatire", flotas: ["CG", "MG"] },
] as const;
export type ZonaCodigo = (typeof ZONAS)[number]["codigo"];
export const zonaDeFlota = (c: string | null | undefined) =>
  ZONAS.find((z) => (z.flotas as readonly string[]).includes(c ?? "")) ?? ZONAS[0];
export const flotasDeZona = (z: (typeof ZONAS)[number]) =>
  FLOTAS.filter((f) => (z.flotas as readonly string[]).includes(f.codigo));


export const DIAS = [
  { campo: "lun", corto: "Lun", largo: "Lunes" },
  { campo: "mar", corto: "Mar", largo: "Martes" },
  { campo: "mie", corto: "Mié", largo: "Miércoles" },
  { campo: "jue", corto: "Jue", largo: "Jueves" },
  { campo: "vie", corto: "Vie", largo: "Viernes" },
  { campo: "sab", corto: "Sáb", largo: "Sábado" },
  { campo: "dom", corto: "Dom", largo: "Domingo" },
] as const;
export type DiaCampo = (typeof DIAS)[number]["campo"];

// Turno real de un día de la semana en curso (rotativo y cambios por fecha incluidos), calculado por la base en
// choppers_resumen.semana. lun…dom son solo el horario semanal base que se edita en el formulario.
export const turnoDeSemana = (c: Pick<Chopper, "semana">, dia: DiaCampo): string | null =>
  c.semana?.[DIAS.findIndex((d) => d.campo === dia)] ?? null;

// Fecha (yyyy-mm-dd) de un día de la semana en curso a partir de semana_desde (lunes).
export const fechaDeSemana = (desde: string, indice: number) => {
  const d = new Date(`${desde}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + indice);
  return d.toISOString().slice(0, 10);
};

export const ROTATIVO_CADA = [2, 3, 4, 5, 6, 7] as const;
export const rotativoTexto = (c: Pick<Chopper, "rotativo_turno" | "rotativo_cada">) =>
  !c.rotativo_turno ? null : c.rotativo_cada === 2 ? `${c.rotativo_turno} día por medio` : `${c.rotativo_turno} cada ${c.rotativo_cada} días`;

// Cambios de horario por fecha (excepciones) de un chopper desde una fecha.
export function useExcepcionesHorario(chopperId: string, desde: string) {
  return useQuery({
    queryKey: ["choppers", chopperId, "excepciones", desde],
    queryFn: async () => {
      const { data, error } = await supabase.from("turnos_excepciones").select("*").eq("chopper_id", chopperId).gte("fecha", desde).order("fecha");
      if (error) throw error;
      return data;
    },
  });
}

export function turnoTexto(codigo: string | null | undefined, turnos: Turno[] | undefined): string {
  if (!codigo) return "Sin asignar";
  if (codigo === "LIB") return "Libre";
  if (codigo === "NC") return "Por confirmar";
  const t = turnos?.find((x) => x.codigo === codigo);
  if (!t || !t.hora_inicio) return t?.nombre ?? codigo;
  const brk = t.break_inicio ? ` (break ${formatHora12(t.break_inicio)})` : "";
  return `${codigo} · ${formatHora12(t.hora_inicio)}–${formatHora12(t.hora_fin)}${brk}`;
}

export function useTurnos() {
  return useQuery({
    queryKey: ["turnos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("turnos").select("*").order("hora_inicio", { ascending: true, nullsFirst: false }).order("codigo");
      if (error) throw error;
      return data;
    },
  });
}

export function traducirErrorDb(msg: string): string {
  if (msg.includes("choppers_cedula_key")) return "Ya existe un chopper con esa cédula.";
  if (msg.includes("choppers_id_sistema_key")) return "Ese ID del sistema de pedidos ya está asignado a otro chopper.";
  if (msg.includes("turnos_codigo_key")) return "Ya existe un turno con ese código.";
  if (msg.includes("foreign key") || msg.includes("violates foreign key")) return "Ese turno está asignado a choppers y no se puede borrar.";
  if (msg.includes("turno_break_ok")) return "El break debe quedar dentro del horario del turno.";
  if (msg.includes("turno_horas_ok")) return "La hora de fin debe ser mayor que la de inicio.";
  if (msg.includes("choppers_rotativo_ok")) return "El horario rotativo necesita turno, cada cuántos días (2 a 14) y la fecha de referencia.";
  if (msg.includes("turnos_excepciones_unico")) return "Ese día ya tiene un cambio de horario. Bórralo y vuelve a cargarlo.";
  if (msg.includes("row-level security")) return "No tienes permiso para esta acción.";
  if (msg.includes("No se puede borrar") || msg.includes("No se puede retirar")) return msg;
  return "No se pudo guardar. Revisa los datos e intenta de nuevo.";
}

export const estadoClase: Record<string, string> = {
  Activo: "bg-state-activo/15 text-state-activo border-state-activo/30",
  Inactivo: "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  Retirado: "bg-state-retirado/15 text-state-retirado border-state-retirado/30",
  "Por completar": "bg-state-error/10 text-state-error border-state-error/30 border-dashed",
};
