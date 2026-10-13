import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Target } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { METRICAS, OPERADORES, formatDia } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SIN = "__sin";
type Fila = { texto: string; metrica: string; operador: string; valor: string };
const vacia = (): Fila => ({ texto: "", metrica: SIN, operador: "<=", valor: "" });

// Hasta 4 metas por chopper para la semana que empieza el lunes «semana». El export de la semana siguiente
// las incluye en «metas_semana_anterior». Con métrica, operador y valor, el generador dice si se cumplió.
export function MetasChopper({ chopperId, semana }: { chopperId: string; semana: string }) {
  const qc = useQueryClient();
  const { data: metas } = useQuery({
    queryKey: ["metas_chopper", chopperId, semana],
    queryFn: async () => {
      const { data, error } = await supabase.from("metas_chopper").select("*").eq("chopper_id", chopperId).eq("semana", semana).order("orden");
      if (error) throw error;
      return data;
    },
  });
  const [filas, setFilas] = useState<Fila[]>([vacia(), vacia(), vacia(), vacia()]);
  useEffect(() => {
    setFilas([1, 2, 3, 4].map((orden) => {
      const m = metas?.find((x) => x.orden === orden);
      return m ? { texto: m.texto, metrica: m.metrica ?? SIN, operador: m.operador ?? "<=", valor: m.valor?.toString() ?? "" } : vacia();
    }));
  }, [metas]);
  const cambiar = (i: number, cambio: Partial<Fila>) => setFilas((f) => f.map((x, j) => (j === i ? { ...x, ...cambio } : x)));

  const guardar = useMutation({
    mutationFn: async () => {
      const conTexto = filas.map((f, i) => ({ ...f, orden: i + 1 })).filter((f) => f.texto.trim());
      for (const f of conTexto) {
        if (f.metrica !== SIN && (f.valor.trim() === "" || !Number.isFinite(Number(f.valor)))) throw new Error(`Meta ${f.orden}: indica el valor de la métrica o quítala.`);
      }
      const vacias = filas.map((f, i) => (f.texto.trim() ? null : i + 1)).filter((x): x is number => x != null);
      if (vacias.length) {
        const { error } = await supabase.from("metas_chopper").delete().eq("chopper_id", chopperId).eq("semana", semana).in("orden", vacias);
        if (error) throw error;
      }
      if (conTexto.length) {
        const { error } = await supabase.from("metas_chopper").upsert(conTexto.map((f) => ({
          chopper_id: chopperId, semana, orden: f.orden, texto: f.texto.trim(),
          metrica: f.metrica === SIN ? null : f.metrica,
          operador: f.metrica === SIN ? null : f.operador,
          valor: f.metrica === SIN ? null : Number(f.valor),
        })), { onConflict: "chopper_id,semana,orden" });
        if (error) throw error;
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["metas_chopper"] }); toast.success("Metas guardadas"); },
    onError: (e: Error) => toast.error(e.message.includes("row-level security") ? "No tienes permiso para guardar metas." : e.message),
  });

  return (
    <section className="space-y-3 border-t pt-5">
      <div>
        <h3 className="flex items-center gap-2 font-bold"><Target className="size-4" />Metas para la próxima semana</h3>
        <p className="text-sm text-muted-foreground">Semana evaluada desde el {formatDia(semana)}. Hasta 4 metas; la métrica es opcional (p. ej. «llegada_comercio &lt;= 20») y sirve para decir en el próximo feedback si se cumplió.</p>
      </div>
      {filas.map((f, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_170px_70px_80px]">
          <Input aria-label={`Meta ${i + 1}`} placeholder={`Meta ${i + 1}`} value={f.texto} onChange={(e) => cambiar(i, { texto: e.target.value })} />
          <Select value={f.metrica} onValueChange={(v) => cambiar(i, { metrica: v })}>
            <SelectTrigger aria-label={`Métrica de la meta ${i + 1}`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={SIN}>Sin métrica</SelectItem>
              {METRICAS.map((m) => <SelectItem key={m.key} value={m.key}>{m.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={f.operador} onValueChange={(v) => cambiar(i, { operador: v })} disabled={f.metrica === SIN}>
            <SelectTrigger aria-label={`Operador de la meta ${i + 1}`}><SelectValue /></SelectTrigger>
            <SelectContent>{OPERADORES.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
          </Select>
          <Input aria-label={`Valor de la meta ${i + 1}`} type="number" step="0.01" placeholder="Valor" value={f.valor} disabled={f.metrica === SIN} onChange={(e) => cambiar(i, { valor: e.target.value })} />
        </div>
      ))}
      <Button variant="outline" onClick={() => guardar.mutate()} disabled={guardar.isPending}>Guardar metas</Button>
    </section>
  );
}
