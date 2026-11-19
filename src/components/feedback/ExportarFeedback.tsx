import { useState } from "react";
import { toast } from "sonner";
import { FileDown } from "lucide-react";
import {
  COLUMNAS_EXPORT, reales, cargarMetas, cargarPedidosFeedback, descargarCsv, estandarVigente, filaExport, formatDia, lunesDe,
  metasPorChopper, periodoAnterior, useEstandares,
} from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Un solo CSV para armar el reporte semanal: una fila por pedido del período (y del anterior, para comparar),
// con las etapas ya calculadas, los estándares vigentes y las metas que cada chopper tenía para esa semana.
export function ExportarFeedback({ desde, hasta, onDesde, onHasta }: { desde: string; hasta: string; onDesde: (v: string) => void; onHasta: (v: string) => void }) {
  const [anterior, setAnterior] = useState(true);
  const [cargando, setCargando] = useState(false);
  const { data: estandares } = useEstandares();
  const previo = periodoAnterior(desde, hasta);

  async function exportar() {
    if (!desde || !hasta || desde > hasta) { toast.error("Elige un rango de fechas válido."); return; }
    setCargando(true);
    try {
      const previo2 = periodoAnterior(previo.desde, previo.hasta);
      // El reporte no lleva pedidos de prueba.
      const [actuales, anteriores, metas] = await Promise.all([
        cargarPedidosFeedback(desde, hasta).then(reales),
        anterior ? cargarPedidosFeedback(previo.desde, previo.hasta).then(reales) : Promise.resolve([]),
        cargarMetas(lunesDe(anterior ? previo2.desde : previo.desde), previo.hasta),
      ]);
      // Mismos estándares en todas las filas: los vigentes al cierre del período actual.
      const estandar = estandarVigente(estandares, hasta);
      const metasActual = metasPorChopper(metas, lunesDe(previo.desde), previo.hasta);
      const metasAnterior = metasPorChopper(metas, lunesDe(previo2.desde), previo2.hasta);
      const filas = [
        ...actuales.map((p) => filaExport(p, "actual", estandar, metasActual(p.chopper_id))),
        ...anteriores.map((p) => filaExport(p, "anterior", estandar, metasAnterior(p.chopper_id))),
      ];
      if (!filas.length) { toast.error("No hay pedidos en ese rango."); return; }
      descargarCsv(`feedback_${desde}_${hasta}.csv`, COLUMNAS_EXPORT, filas);
      const revisar = filas.filter((f) => f.revisar).length;
      toast.success(`${actuales.length} pedidos del período${anterior ? ` y ${anteriores.length} del anterior` : ""}${revisar ? ` · ${revisar} para revisar` : ""}.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card shadow-card p-4">
      <div>
        <h3 className="font-bold">Exportar para feedback</h3>
        <p className="text-sm text-muted-foreground">CSV para el reporte general: pedidos entregados en el rango (hora de Caracas; los cancelados, por fecha de creación), con tiempos por etapa, estándares, metas y calidad de datos.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="exp-desde">Desde</Label><Input id="exp-desde" type="date" value={desde} onChange={(e) => onDesde(e.target.value)} /></div>
        <div><Label htmlFor="exp-hasta">Hasta</Label><Input id="exp-hasta" type="date" value={hasta} onChange={(e) => onHasta(e.target.value)} /></div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={anterior} onCheckedChange={(v) => setAnterior(v === true)} />
        Incluir semana anterior para comparar
        {anterior && desde <= hasta && <span className="text-muted-foreground">({formatDia(previo.desde)} – {formatDia(previo.hasta)})</span>}
      </label>
      <Button onClick={exportar} disabled={cargando || !desde || !hasta || desde > hasta}><FileDown />{cargando ? "Preparando…" : "Exportar para feedback"}</Button>
    </section>
  );
}
