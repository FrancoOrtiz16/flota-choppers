import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Límites de puntualidad de los programados: entregado − hora pedida por el cliente (minutos).
export function PuntualidadConfig() {
  const { esAdmin } = useAuth();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["ajustes_puntualidad"],
    queryFn: async () => {
      const { data, error } = await supabase.from("ajustes_puntualidad").select("*").maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const [aTiempo, setATiempo] = useState("0");
  const [leve, setLeve] = useState("15");
  useEffect(() => { if (data) { setATiempo(String(data.a_tiempo_max_min)); setLeve(String(data.tarde_leve_max_min)); } }, [data]);
  const guardar = useMutation({
    mutationFn: async () => {
      const a = Number(aTiempo), l = Number(leve);
      if (!Number.isFinite(a) || a < 0) throw new Error("«A tiempo» debe ser 0 o más minutos.");
      if (!Number.isFinite(l) || l <= a) throw new Error("«Tarde leve» debe ser mayor que «A tiempo».");
      const { error } = await supabase.from("ajustes_puntualidad").update({ a_tiempo_max_min: a, tarde_leve_max_min: l }).eq("id", true);
      if (error) throw new Error(error.message.includes("row-level security") ? "Solo Administración puede cambiar los límites." : "No se pudieron guardar los límites.");
    },
    onSuccess: () => { for (const k of ["ajustes_puntualidad", "pedidos_feedback", "orders", "reunion"]) qc.invalidateQueries({ queryKey: [k] }); toast.success("Límites guardados"); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <section className="rounded-xl border bg-card shadow-card p-5">
      <h3 className="text-lg font-bold">Puntualidad de programados</h3>
      <p className="text-sm text-muted-foreground">Minutos entre la hora de entrega que pidió el cliente y la entrega real. Se ve en la tabla de pedidos, el perfil del chopper y la Reunión semanal.</p>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
        <label className="text-sm">A tiempo: hasta<Input aria-label="Minutos máximos para «a tiempo»" className="mt-1 w-28" type="number" step="1" min="0" value={aTiempo} disabled={!esAdmin} onChange={(e) => setATiempo(e.target.value)} /></label>
        <label className="text-sm">Tarde leve: hasta<Input aria-label="Minutos máximos para «tarde leve»" className="mt-1 w-28" type="number" step="1" min="1" value={leve} disabled={!esAdmin} onChange={(e) => setLeve(e.target.value)} /></label>
        <p className="pb-2 text-sm text-muted-foreground">min después de la hora pedida. Más que eso: tarde.</p>
        {esAdmin && <Button type="submit" variant="outline" disabled={guardar.isPending}>Guardar</Button>}
      </form>
    </section>
  );
}
