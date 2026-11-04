import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatFecha } from "@/lib/format";
import { semanaReunionActual, sumarDiasReunion } from "@/lib/reunion";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EstadoVacio } from "@/components/EstadoVacio";

const NIVEL_COLOR: Record<string, string> = {
  "Élite": "bg-primary text-primary-foreground",
  Destacado: "bg-[var(--state-activo)]/20",
  Regular: "bg-muted",
  "En observación": "bg-destructive/15 text-destructive",
};

const num = (v: number | null) => (v ?? 0).toLocaleString("es-VE", { maximumFractionDigits: 1 });

type FilaScore = {
  semana: string | null;
  score: number | null;
  nivel: string | null;
  servicio: number | null;
  tiempos: number | null;
  efectividad: number | null;
  compromiso: number | null;
  entregados: number | null;
  asignados: number | null;
  sin_confirmar: number | null;
  calificacion: number | null;
};

export function ScoreChopper({ chopperId }: { chopperId: string }) {
  const { data: filas, isLoading } = useQuery({
    queryKey: ["choppers", chopperId, "score"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chopper_score_semanal")
        .select("semana, score, nivel, servicio, tiempos, efectividad, compromiso, entregados, asignados, sin_confirmar, calificacion")
        .eq("chopper_id", chopperId)
        .order("semana", { ascending: false })
        .limit(8);
      if (error) throw error;
      return (data ?? []) as FilaScore[];
    },
  });

  if (isLoading) return <Skeleton className="h-48" />;
  if (!filas?.length) return <EstadoVacio titulo="Sin Chopper Score todavía" descripcion="El score aparece cuando el chopper tiene pedidos asignados en la semana." />;

  const actual = filas.find((f) => f.semana === semanaReunionActual()) ?? filas[0];
  if (!actual) return <EstadoVacio titulo="Sin Chopper Score todavía" />;
  const historial = filas.filter((f) => f !== actual);
  const partes: [string, number | null, number][] = [
    ["Servicio al cliente", actual.servicio, 35],
    ["Tiempos", actual.tiempos, 25],
    ["Efectividad", actual.efectividad, 20],
    ["Compromiso y volumen", actual.compromiso, 20],
  ];

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-xs text-muted-foreground">
              Semana del {actual.semana ? formatFecha(actual.semana) : "—"} al {actual.semana ? formatFecha(sumarDiasReunion(actual.semana, 6)) : "—"}
            </p>
            <p className="metric-value text-4xl">{num(actual.score)}<span className="text-base font-normal text-muted-foreground"> / 100</span></p>
          </div>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${NIVEL_COLOR[actual.nivel ?? ""] ?? "bg-muted"}`}>{actual.nivel ?? "—"}</span>
          <div className="ml-auto text-right text-sm text-muted-foreground">
            <p>Entregados: <span className="font-medium text-foreground">{actual.entregados ?? 0} / {actual.asignados ?? 0}</span></p>
            <p>Calificación: <span className="font-medium text-foreground">{actual.calificacion != null ? num(actual.calificacion) : "Sin calificaciones (se toma 4,5)"}</span></p>
            <p>Días por confirmar: <span className="font-medium text-foreground">{actual.sin_confirmar ?? 0}</span></p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {partes.map(([nombre, valor, max]) => (
            <div key={nombre} className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">{nombre}</p>
              <p className="text-lg font-bold tabular-nums">{num(valor)} <span className="text-xs font-normal text-muted-foreground">/ {max}</span></p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, ((valor ?? 0) / max) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      {historial.length > 0 && (
        <Card className="overflow-hidden">
          <p className="border-b p-3 text-sm font-semibold">Semanas anteriores</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-muted">
                <tr>{["Semana", "Score", "Nivel", "Servicio /35", "Tiempos /25", "Efectividad /20", "Compromiso /20", "Entregados"].map((c) => <th key={c} className="whitespace-nowrap p-3 font-semibold">{c}</th>)}</tr>
              </thead>
              <tbody>
                {historial.map((f) => (
                  <tr key={f.semana} className="border-t">
                    <td className="p-3">{f.semana ? formatFecha(f.semana) : "—"}</td>
                    <td className="p-3 font-bold tabular-nums">{num(f.score)}</td>
                    <td className="p-3"><span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${NIVEL_COLOR[f.nivel ?? ""] ?? "bg-muted"}`}>{f.nivel ?? "—"}</span></td>
                    <td className="p-3 tabular-nums">{num(f.servicio)}</td>
                    <td className="p-3 tabular-nums">{num(f.tiempos)}</td>
                    <td className="p-3 tabular-nums">{num(f.efectividad)}</td>
                    <td className="p-3 tabular-nums">{num(f.compromiso)}</td>
                    <td className="p-3 tabular-nums">{f.entregados ?? 0} / {f.asignados ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
