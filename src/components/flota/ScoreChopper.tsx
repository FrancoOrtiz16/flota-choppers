import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { formatFecha } from "@/lib/format";
import { semanaReunionActual, sumarDiasReunion } from "@/lib/reunion";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const NIVEL_COLOR: Record<string, string> = {
  "Élite": "bg-primary text-primary-foreground",
  Destacado: "bg-[var(--state-activo)]/20",
  Regular: "bg-muted",
  "En observación": "bg-destructive/15 text-destructive",
};

const num = (v: number | null) => (v ?? 0).toLocaleString("es-VE", { maximumFractionDigits: 1 });
const pctDe = (v: number | null, max: number) => (v == null ? null : Math.round((v / max) * 1000) / 10);
// Orden fijo de colores (tokens --serie-n): cada componente conserva su color.
const COMPONENTES = [
  { clave: "servicio", nombre: "Servicio", max: 35, color: "var(--serie-1)" },
  { clave: "tiempos", nombre: "Tiempos", max: 25, color: "var(--serie-2)" },
  { clave: "efectividad", nombre: "Efectividad", max: 20, color: "var(--serie-3)" },
  { clave: "compromiso", nombre: "Compromiso", max: 20, color: "var(--serie-4)" },
] as const;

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
        .limit(12);
      if (error) throw error;
      return (data ?? []) as FilaScore[];
    },
  });

  // Meta personal de Score (choppers.meta_score), editable aquí.
  const qc = useQueryClient();
  const { data: meta } = useQuery({
    queryKey: ["choppers", chopperId, "meta_score"],
    queryFn: async () => {
      const { data, error } = await supabase.from("choppers").select("meta_score").eq("id", chopperId).maybeSingle();
      if (error) throw error;
      return data?.meta_score == null ? null : Number(data.meta_score);
    },
  });
  const [metaTexto, setMetaTexto] = useState("");
  useEffect(() => setMetaTexto(meta == null ? "" : String(meta)), [meta]);
  const guardarMeta = useMutation({
    mutationFn: async () => {
      const v = metaTexto.trim() === "" ? null : Number(metaTexto);
      if (v != null && (!Number.isFinite(v) || v < 0 || v > 100)) throw new Error("La meta va de 0 a 100.");
      const { error } = await supabase.from("choppers").update({ meta_score: v }).eq("id", chopperId);
      if (error) throw new Error(error.message.includes("row-level security") ? "No tienes permiso para editar la meta." : "No se pudo guardar la meta.");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["choppers", chopperId, "meta_score"] }); toast.success("Meta guardada"); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-48" />;
  if (!filas?.length) return <EstadoVacio titulo="Sin Chopper Score todavía" descripcion="El score aparece cuando el chopper tiene pedidos asignados en la semana." />;

  const actual = filas.find((f) => f.semana === semanaReunionActual()) ?? filas[0];
  if (!actual) return <EstadoVacio titulo="Sin Chopper Score todavía" />;
  const historial = filas.filter((f) => f !== actual);
  // Tendencia: de la semana más antigua a la más reciente. Los componentes van en % de su máximo para compararlos en una escala.
  const tendencia = [...filas].reverse().map((f) => ({
    semana: f.semana ? formatFecha(f.semana).slice(0, 5) : "—",
    score: f.score, servicio: pctDe(f.servicio, 35), tiempos: pctDe(f.tiempos, 25), efectividad: pctDe(f.efectividad, 20), compromiso: pctDe(f.compromiso, 20),
  }));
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

      <Card className="space-y-3 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-semibold">Score de las últimas {filas.length} semanas</h3>
            <p className="text-xs text-muted-foreground">{meta != null ? `Meta personal: ${num(meta)} (línea punteada).` : "Sin meta personal."}</p>
          </div>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); guardarMeta.mutate(); }}>
            <label className="text-xs text-muted-foreground">Meta personal<Input aria-label="Meta personal de Score" className="mt-1 w-24" type="number" min="0" max="100" step="1" placeholder="—" value={metaTexto} onChange={(e) => setMetaTexto(e.target.value)} /></label>
            <Button size="sm" variant="outline" type="submit" disabled={guardarMeta.isPending || metaTexto === (meta == null ? "" : String(meta))}>Guardar</Button>
          </form>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={tendencia} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="semana" stroke="var(--muted-foreground)" fontSize={12} tickLine={false} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} stroke="var(--muted-foreground)" fontSize={12} width={32} tickLine={false} />
              <Tooltip contentStyle={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }} formatter={(v) => [num(v as number), "Score"]} />
              {meta != null && <ReferenceLine y={meta} stroke="var(--muted-foreground)" strokeDasharray="4 4" label={{ value: `Meta ${num(meta)}`, position: "insideTopRight", fill: "var(--muted-foreground)", fontSize: 12 }} />}
              <Line type="monotone" dataKey="score" name="Score" stroke="var(--serie-1)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "var(--card)", fill: "var(--serie-1)" }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <h3 className="pt-2 font-semibold">Componentes (% de su máximo)</h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={tendencia} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="semana" stroke="var(--muted-foreground)" fontSize={12} tickLine={false} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit=" %" stroke="var(--muted-foreground)" fontSize={12} width={44} tickLine={false} />
              <Tooltip contentStyle={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }} formatter={(v, n) => [`${num(v as number)} %`, n]} />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: "var(--foreground)" }} />
              {COMPONENTES.map((c) => <Line key={c.clave} type="monotone" dataKey={c.clave} name={`${c.nombre} /${c.max}`} stroke={c.color} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "var(--card)", fill: c.color }} activeDot={{ r: 5 }} />)}
            </LineChart>
          </ResponsiveContainer>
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
