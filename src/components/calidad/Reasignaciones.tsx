import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Shuffle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatDia, semanaPasada } from "@/lib/feedback";
import { formatFechaHora } from "@/lib/format";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Pedidos que cada chopper soltó (pasaron a otro), con el motivo de reasignación cargado en el pedido.
export function Reasignaciones() {
  const [rango, setRango] = useState(semanaPasada);
  const [chopper, setChopper] = useState<string | null>(null);
  const { data: filas } = useQuery({
    queryKey: ["reasignaciones", rango.desde, rango.hasta],
    enabled: rango.desde <= rango.hasta,
    queryFn: async () => {
      const { data, error } = await supabase.from("reasignaciones_soltadas").select("*").gte("dia", rango.desde).lte("dia", rango.hasta).order("soltado_at", { ascending: false }).limit(2000);
      if (error) throw error;
      return data;
    },
  });
  const motivos = [...new Set((filas ?? []).map((f) => f.motivo ?? "Sin motivo"))].sort((a, b) => (a === "Sin motivo" ? 1 : b === "Sin motivo" ? -1 : a.localeCompare(b, "es")));
  const porChopper = [...(filas ?? []).reduce((m, f) => m.set(f.chopper_id!, [...(m.get(f.chopper_id!) ?? []), f]), new Map<string, NonNullable<typeof filas>>())]
    .sort((a, b) => b[1].length - a[1].length);
  const detalle = (filas ?? []).filter((f) => f.chopper_id === chopper);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div><Label htmlFor="r-desde">Desde</Label><Input id="r-desde" type="date" value={rango.desde} max={rango.hasta} onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))} /></div>
        <div><Label htmlFor="r-hasta">Hasta</Label><Input id="r-hasta" type="date" value={rango.hasta} min={rango.desde} onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))} /></div>
        <p className="pb-2 text-sm text-muted-foreground">Pedidos creados del {formatDia(rango.desde)} al {formatDia(rango.hasta)}. El motivo se carga en «Editar pedido».</p>
      </div>
      {!porChopper.length ? <EstadoVacio icono={Shuffle} titulo="Sin reasignaciones en el rango" /> : (
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Chopper que soltó el pedido</TableHead><TableHead className="text-right">Pedidos</TableHead>{motivos.map((m) => <TableHead key={m} className="text-right">{m}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {porChopper.map(([id, lista]) => (
                <TableRow key={id} className={`cursor-pointer ${chopper === id ? "bg-muted" : ""}`} onClick={() => setChopper(chopper === id ? null : id)}>
                  <TableCell className="font-medium">{lista[0]!.chopper_nombre}<span className="block text-xs text-muted-foreground">{lista[0]!.chopper_codigo}</span></TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{lista.length}</TableCell>
                  {motivos.map((m) => <TableCell key={m} className="text-right tabular-nums">{lista.filter((f) => (f.motivo ?? "Sin motivo") === m).length || "—"}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {chopper && (
        <Card className="divide-y">
          {detalle.map((f) => (
            <div key={`${f.order_id}-${f.soltado_at}`} className="flex flex-wrap justify-between gap-2 p-3 text-sm">
              <span><span className="font-mono font-semibold">{f.codigo_pedido}</span> · {f.comercio} · {f.motivo}</span>
              <span className="text-muted-foreground">{f.soltado_at ? formatFechaHora(f.soltado_at) : "hora desconocida"} → {f.nuevo_chopper_nombre ?? "sin chopper"}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
