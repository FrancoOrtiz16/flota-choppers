import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useAjustesOperacion } from "@/lib/cobertura";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Umbral de fill rate de los comercios (alerta del Resumen), capacidad por chopper (sugerencia de turnos) y
// pedidos fuera de turno que necesita un fijo para ser candidato a reconocimiento.
export function AjustesOperacion() {
  const { esAdmin } = useAuth();
  const qc = useQueryClient();
  const { data } = useAjustesOperacion();
  const [fill, setFill] = useState("90");
  const [capacidad, setCapacidad] = useState("1");
  const [fueraTurno, setFueraTurno] = useState("10");
  const [umbral, setUmbral] = useState("3");
  const [dias, setDias] = useState("7");
  useEffect(() => { if (data) { setFill(String(data.fill_rate_minimo)); setCapacidad(String(data.capacidad_pedidos_hora)); setFueraTurno(String(data.reconocimiento_min_fuera_turno)); setUmbral(String(data.faltante_umbral)); setDias(String(data.faltante_dias)); } }, [data]);
  const guardar = useMutation({
    mutationFn: async () => {
      const f = Number(fill), c = Number(capacidad), r = Number(fueraTurno), u = Number(umbral), d = Number(dias);
      if (!Number.isInteger(u) || u < 2 || u > 100) throw new Error("Las veces para avisar de un producto no encontrado van de 2 a 100.");
      if (!Number.isInteger(d) || d < 1 || d > 90) throw new Error("La ventana de productos no encontrados va de 1 a 90 días.");
      if (!Number.isInteger(r) || r < 1) throw new Error("Los pedidos fuera de turno para el reconocimiento deben ser un número entero mayor que 0.");
      if (!Number.isFinite(f) || f < 0 || f > 100) throw new Error("El fill rate mínimo va de 0 a 100 %.");
      if (!Number.isFinite(c) || c <= 0) throw new Error("La capacidad debe ser mayor que 0.");
      const { error } = await supabase.from("ajustes_operacion").update({ fill_rate_minimo: f, capacidad_pedidos_hora: c, reconocimiento_min_fuera_turno: r, faltante_umbral: u, faltante_dias: d }).eq("id", true);
      if (error) throw new Error(error.message.includes("row-level security") ? "Solo Administración puede cambiar estos ajustes." : "No se pudieron guardar los ajustes.");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ajustes_operacion"] }); toast.success("Ajustes guardados"); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <section className="rounded-xl border bg-card shadow-card p-5">
      <h3 className="text-lg font-bold">Comercios, capacidad y reconocimiento</h3>
      <p className="text-sm text-muted-foreground">Fill rate mínimo semanal de un comercio antes de alertar en el Resumen; cuántos pedidos atiende un chopper por hora para la sugerencia de turnos (Turnos → Demanda vs cobertura), y cuántos pedidos fuera de turno a tiempo hacen falta en el mes para que un chopper fijo sea candidato a reconocimiento.</p>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
        <label className="text-sm">Fill rate mínimo (%)<Input aria-label="Fill rate mínimo" className="mt-1 w-28" type="number" min="0" max="100" step="1" value={fill} disabled={!esAdmin} onChange={(e) => setFill(e.target.value)} /></label>
        <label className="text-sm">Pedidos por chopper por hora<Input aria-label="Pedidos por chopper por hora" className="mt-1 w-28" type="number" min="0.1" step="0.1" value={capacidad} disabled={!esAdmin} onChange={(e) => setCapacidad(e.target.value)} /></label>
        <label className="text-sm">Pedidos fuera de turno (reconocimiento)<Input aria-label="Pedidos fuera de turno para reconocimiento" className="mt-1 w-28" type="number" min="1" step="1" value={fueraTurno} disabled={!esAdmin} onChange={(e) => setFueraTurno(e.target.value)} /></label>
        <label className="text-sm" title="El mismo producto marcado «No encontrado» en el mismo comercio: al llegar a estas veces se avisa por Slack (canal del secreto SLACK_WEBHOOK_FALTANTES)">Producto no encontrado: avisar a las<Input aria-label="Veces para avisar de un producto no encontrado" className="mt-1 w-28" type="number" min="2" max="100" step="1" value={umbral} disabled={!esAdmin} onChange={(e) => setUmbral(e.target.value)} /></label>
        <label className="text-sm">… veces en (días)<Input aria-label="Días de la ventana de productos no encontrados" className="mt-1 w-28" type="number" min="1" max="90" step="1" value={dias} disabled={!esAdmin} onChange={(e) => setDias(e.target.value)} /></label>
        {esAdmin && <Button type="submit" variant="outline" disabled={guardar.isPending}>Guardar</Button>}
      </form>
    </section>
  );
}
