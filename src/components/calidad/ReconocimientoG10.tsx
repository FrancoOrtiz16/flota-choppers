import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Award, Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFecha, nombreMes } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import { reconocimientoSugerido } from "@/lib/calidad";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Para entrar al ranking hace falta Score en al menos 2 semanas del mes; «En observación» no recibe reconocimiento.
const MIN_SEMANAS = 2;
const NIVEL_COLOR: Record<string, string> = { "Élite": "bg-primary text-primary-foreground", Destacado: "bg-[var(--state-activo)]/20", Regular: "bg-muted", "En observación": "bg-destructive/15 text-destructive" };
const mesAnterior = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 8) + "01"; };

export function ReconocimientoG10() {
  const qc = useQueryClient();
  const { data: choppers } = useChoppers();
  const { data: ranking } = useQuery({
    queryKey: ["ranking_mensual_score"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ranking_mensual_score").select("*").order("mes", { ascending: false }).order("score", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const { data: historial } = useQuery({
    queryKey: ["reconocimientos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("reconocimientos").select("*").order("mes", { ascending: false }).order("posicion");
      if (error) throw error;
      return data;
    },
  });
  const meses = [...new Set((ranking ?? []).map((r) => r.mes!))];
  const [mes, setMes] = useState<string>("");
  const elegido = mes || (meses.includes(mesAnterior()) ? mesAnterior() : meses[0] ?? "");
  // Puesto entre los que cumplen el mínimo de semanas.
  const top = useMemo(() => (ranking ?? []).filter((r) => r.mes === elegido && (r.semanas ?? 0) >= MIN_SEMANAS)
    .map((r, i) => ({ ...r, puesto: i + 1, sugerido: reconocimientoSugerido(i + 1, r.nivel) })).slice(0, 10), [ranking, elegido]);
  const yaReconocido = (chopperId: string | null) => (historial ?? []).some((h) => h.mes === elegido && h.chopper_id === chopperId);
  const nombre = (id: string) => choppers?.find((c) => c.id === id);

  const reconocer = useMutation({
    mutationFn: async (filas: typeof top) => {
      const { error } = await supabase.from("reconocimientos").insert(filas.filter((f) => f.sugerido && !yaReconocido(f.chopper_id)).map((f) => ({
        mes: elegido, chopper_id: f.chopper_id!, posicion: f.puesto, score: Number(f.score), nivel: f.nivel ?? "", reconocimiento: f.sugerido!,
      })));
      if (error) throw new Error(error.message.includes("row-level security") ? "No tienes permiso para registrar reconocimientos." : "No se pudo registrar el reconocimiento.");
    },
    onSuccess: () => { toast.success("Reconocimiento registrado"); qc.invalidateQueries({ queryKey: ["reconocimientos"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const pendientes = top.filter((f) => f.sugerido && !yaReconocido(f.chopper_id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">Ranking del mes con el promedio del Chopper Score de sus semanas (mínimo {MIN_SEMANAS}). Los 10 primeros forman el G10; el reconocimiento sugerido depende del puesto, y «En observación» no recibe reconocimiento.</p>
        <div className="flex flex-wrap gap-2">
          <Select value={elegido} onValueChange={setMes}><SelectTrigger className="w-48" aria-label="Mes"><SelectValue placeholder="Mes" /></SelectTrigger><SelectContent>{meses.map((m) => <SelectItem key={m} value={m}>{nombreMes(m.slice(0, 7))}</SelectItem>)}</SelectContent></Select>
          <Button disabled={!pendientes.length || reconocer.isPending} onClick={() => reconocer.mutate(pendientes)}><Award className="mr-1 h-4 w-4" />Registrar {pendientes.length || ""} reconocimientos</Button>
        </div>
      </div>
      {!top.length ? <EstadoVacio icono={Trophy} titulo="Sin ranking para este mes" descripcion={`Hace falta Chopper Score en al menos ${MIN_SEMANAS} semanas del mes.`} /> : (
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Chopper</TableHead><TableHead className="text-right">Score</TableHead><TableHead>Nivel</TableHead><TableHead className="text-right">Semanas</TableHead><TableHead>Reconocimiento sugerido</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {top.map((f) => (
                <TableRow key={f.chopper_id}>
                  <TableCell className="font-bold tabular-nums">{f.puesto}</TableCell>
                  <TableCell className="font-medium">{f.nombre}<span className="block text-xs text-muted-foreground">{f.codigo}{f.flota ? ` · ${f.flota}` : ""}</span></TableCell>
                  <TableCell className="text-right text-base font-bold tabular-nums">{Number(f.score).toLocaleString("es-VE", { maximumFractionDigits: 1 })}</TableCell>
                  <TableCell><span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${NIVEL_COLOR[f.nivel ?? ""] ?? "bg-muted"}`}>{f.nivel}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{f.semanas}</TableCell>
                  <TableCell className="text-sm">{f.sugerido ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="text-right">{yaReconocido(f.chopper_id) ? <span className="text-xs text-state-activo">Reconocido</span> : f.sugerido && <Button size="sm" variant="outline" disabled={reconocer.isPending} onClick={() => reconocer.mutate([f])}>Reconocer</Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <section className="space-y-2">
        <h3 className="text-lg font-bold">Historial de reconocidos</h3>
        {!historial?.length ? <p className="text-sm text-muted-foreground">Todavía no hay reconocimientos registrados.</p> : (
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Mes</TableHead><TableHead>#</TableHead><TableHead>Chopper</TableHead><TableHead className="text-right">Score</TableHead><TableHead>Reconocimiento</TableHead><TableHead>Registrado</TableHead></TableRow></TableHeader>
              <TableBody>
                {historial.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="whitespace-nowrap">{nombreMes(h.mes.slice(0, 7))}</TableCell>
                    <TableCell className="tabular-nums">{h.posicion}</TableCell>
                    <TableCell>{nombre(h.chopper_id)?.nombre ?? "—"}<span className="block text-xs text-muted-foreground">{nombre(h.chopper_id)?.codigo}</span></TableCell>
                    <TableCell className="text-right tabular-nums">{Number(h.score).toLocaleString("es-VE", { maximumFractionDigits: 1 })}</TableCell>
                    <TableCell className="text-sm">{h.reconocimiento}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{formatFecha(h.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </section>
    </div>
  );
}
