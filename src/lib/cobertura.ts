// Cobertura por hora según el horario de la semana en curso de la flota (Flota + Turnos, con rotativos y cambios por fecha) y demanda de pedidos por hora.
// Mapas, la pestaña «Demanda vs cobertura» de Turnos y la alerta de breaks del Resumen usan las mismas reglas.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DIAS, ZONAS, turnoDeSemana, type Chopper, type Turno } from "@/lib/flota";

export const HORAS = Array.from({ length: 15 }, (_, i) => i + 7); // 7 am a 9 pm
export type ZonaNombre = (typeof ZONAS)[number]["nombre"];
export type DiaCampo = (typeof DIAS)[number]["campo"];
// Bajo este promedio de pedidos por hora la franja se considera sin demanda (no pide chopper).
export const DEMANDA_MINIMA = 0.5;

const aMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const zonaDeChopper = (flota: string | null | undefined): ZonaNombre | null =>
  ZONAS.find((z) => (z.flotas as readonly string[]).includes(flota ?? ""))?.nombre ?? null;

// Choppers activos en turno al inicio de la hora (sin contar los que están en break), como en Mapas.
export function enTurno(activos: Chopper[], turnos: Turno[] | undefined, zona: string | null, dia: DiaCampo, hora: number) {
  const conectados: string[] = [];
  const enBreak: string[] = [];
  const minuto = hora * 60;
  for (const c of activos) {
    if (zona && zonaDeChopper(c.flota) !== zona) continue;
    const t = turnos?.find((x) => x.codigo === turnoDeSemana(c, dia));
    if (!t?.cuenta_cobertura || !t.hora_inicio || !t.hora_fin) continue;
    if (minuto < aMin(t.hora_inicio) || minuto >= aMin(t.hora_fin)) continue;
    if (t.break_inicio && t.break_fin && minuto >= aMin(t.break_inicio) && minuto < aMin(t.break_fin)) enBreak.push(c.nombre ?? "Sin nombre");
    else conectados.push(c.nombre ?? "Sin nombre");
  }
  return { conectados, enBreak };
}

// Horas semanales de turno que cuentan para la cobertura, por zona.
export function horasSemanales(activos: Chopper[], turnos: Turno[] | undefined, zona: string) {
  return activos.filter((c) => zonaDeChopper(c.flota) === zona).reduce((total, c) =>
    total + DIAS.reduce((h, d) => {
      const t = turnos?.find((x) => x.codigo === turnoDeSemana(c, d.campo));
      return h + (t?.cuenta_cobertura ? Number(t.horas_efectivas ?? 0) : 0);
    }, 0), 0);
}

// Pedidos creados promedio por zona, día (1 = lunes) y hora en las 4 semanas anteriores a «semana» (lunes).
export type Demanda = { zona: string; dia: number; hora: number; promedio: number };
export const useDemanda = (semana: string) => useQuery({
  queryKey: ["demanda", semana],
  staleTime: 5 * 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("demanda_por_hora", { _semana: semana });
    if (error) throw error;
    return (data ?? []).map((d) => ({ ...d, promedio: Number(d.promedio) })) as Demanda[];
  },
});
// Demanda de una franja: una zona o, sin zona, todas (incluye pedidos sin zona conocida).
export const demandaDe = (demanda: Demanda[] | undefined, zona: string | null, dia: number, hora: number) =>
  (demanda ?? []).filter((d) => d.dia === dia && d.hora === hora && (!zona || d.zona === zona)).reduce((a, d) => a + d.promedio, 0);

export const useAjustesOperacion = () => useQuery({
  queryKey: ["ajustes_operacion"],
  queryFn: async () => {
    const { data, error } = await supabase.from("ajustes_operacion").select("*").maybeSingle();
    if (error) throw error;
    return { fill_rate_minimo: Number(data?.fill_rate_minimo ?? 90), capacidad_pedidos_hora: Number(data?.capacidad_pedidos_hora ?? 1), reconocimiento_min_fuera_turno: Number(data?.reconocimiento_min_fuera_turno ?? 10), justificar_desde: data?.justificar_desde ?? null, faltante_umbral: Number(data?.faltante_umbral ?? 3), faltante_dias: Number(data?.faltante_dias ?? 7) };
  },
});

// Choppers necesarios en una franja: promedio de pedidos ÷ capacidad por chopper, hacia arriba (0 sin demanda).
export const necesarios = (promedio: number, capacidad: number) => (promedio < DEMANDA_MINIMA ? 0 : Math.ceil(promedio / capacidad));

// Breaks de choppers fijos que caen en una de las 3 horas con más demanda de ese día en su zona.
export type ChoqueBreak = { chopper: Chopper; dia: (typeof DIAS)[number]; zona: string; breakInicio: string; breakFin: string; horasPico: number[]; choca: number[] };
export function choquesDeBreak(activos: Chopper[], turnos: Turno[] | undefined, demanda: Demanda[] | undefined): ChoqueBreak[] {
  const choques: ChoqueBreak[] = [];
  DIAS.forEach((d, i) => {
    for (const zona of ZONAS.map((z) => z.nombre)) {
      const pico = Array.from({ length: 24 }, (_, h) => ({ h, v: demandaDe(demanda, zona, i + 1, h) }))
        .filter((x) => x.v >= DEMANDA_MINIMA).sort((a, b) => b.v - a.v).slice(0, 3).map((x) => x.h);
      if (!pico.length) continue;
      for (const c of activos.filter((c) => c.tipo === "Fijo" && zonaDeChopper(c.flota) === zona)) {
        const t = turnos?.find((x) => x.codigo === turnoDeSemana(c, d.campo));
        if (!t?.cuenta_cobertura || !t.break_inicio || !t.break_fin) continue;
        const bi = aMin(t.break_inicio), bf = aMin(t.break_fin);
        const choca = pico.filter((h) => bi < (h + 1) * 60 && bf > h * 60);
        if (choca.length) choques.push({ chopper: c, dia: d, zona, breakInicio: t.break_inicio, breakFin: t.break_fin, horasPico: [...pico].sort((a, b) => a - b), choca });
      }
    }
  });
  return choques;
}
