import type { Database } from "@/integrations/supabase/types";

// Calendario de cuotas de las deudas. La base genera las cuotas (generar_cuotas_deuda) con la fecha de la 1.ª cuota y
// la frecuencia del plan, y decide cuáles están pagadas o vencidas (debt_cuotas_estado). Aquí solo se muestran, se
// previsualizan con la misma regla y se mueven sus fechas.
export const FRECUENCIAS_CUOTA = [
  { valor: "semanal", nombre: "Semanal", dias: 7 },
  { valor: "quincenal", nombre: "Quincenal (cada 14 días)", dias: 14 },
  { valor: "mensual", nombre: "Mensual", dias: null },
] as const;
export type FrecuenciaCuota = (typeof FRECUENCIAS_CUOTA)[number]["valor"];
export const nombreFrecuencia = (f: string | null | undefined) => FRECUENCIAS_CUOTA.find((x) => x.valor === f)?.nombre ?? "Sin calendario";

export type CuotaEstado = Database["public"]["Views"]["debt_cuotas_estado"]["Row"];
export const ESTADOS_CUOTA = ["Vencida", "Vence hoy", "Por cobrar", "Pagada", "Sin efecto"] as const;
export const estadoCuotaClase: Record<string, string> = {
  Vencida: "bg-state-error/15 text-state-error border-state-error/30",
  "Vence hoy": "bg-state-inactivo/15 text-state-inactivo border-state-inactivo/30",
  "Por cobrar": "bg-muted text-foreground border-border",
  Pagada: "bg-state-activo/15 text-state-activo border-state-activo/30",
  "Sin efecto": "bg-muted text-muted-foreground border-border",
};

// Suma días o meses a una fecha ISO (AAAA-MM-DD) sin pasar por zonas horarias. Como Postgres, el 31 + 1 mes cae en
// el último día del mes siguiente.
function sumar(fecha: string, dias: number | null, meses: number): string {
  const [a, m, d] = fecha.split("-").map(Number) as [number, number, number];
  if (dias != null) {
    const t = new Date(Date.UTC(a, m - 1, d + dias));
    return t.toISOString().slice(0, 10);
  }
  const total = m - 1 + meses;
  const anio = a + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

// Misma regla que generar_cuotas_deuda: monto ÷ cuotas redondeado a centavos; la última absorbe la diferencia.
export function previsualizarCuotas(montoTotal: number, numeroCuotas: number, primera: string, frecuencia: FrecuenciaCuota) {
  if (!(numeroCuotas >= 1) || !primera || !(montoTotal >= 0)) return [];
  const n = Math.min(Math.trunc(numeroCuotas), 200);
  const base = Math.round((montoTotal / n) * 100) / 100;
  const dias = FRECUENCIAS_CUOTA.find((f) => f.valor === frecuencia)?.dias ?? null;
  return Array.from({ length: n }, (_, i) => ({
    numero: i + 1,
    fecha: dias != null ? sumar(primera, dias * i, 0) : sumar(primera, null, i),
    monto: i === n - 1 ? Math.round((montoTotal - base * (n - 1)) * 100) / 100 : base,
  }));
}

// Primera cuota sugerida: una semana después del inicio de la deuda.
export const primeraCuotaSugerida = (fechaInicio: string) => sumar(fechaInicio, 7, 0);
