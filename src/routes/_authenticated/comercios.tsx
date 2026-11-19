import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, PackageX, Search, Store } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { colorMeta, descargarCsv, estandarVigente, fmt, semanaPasada, useEstandares } from "@/lib/feedback";
import { MIN_PEDIDOS_FILL, ZONAS_COMERCIO, pctJustificadasComercio, useComercios, useMetricasComercios, type MetricaComercio } from "@/lib/comercios";
import { useAjustesOperacion } from "@/lib/cobertura";
import { AgregarComercios } from "@/components/comercios/AgregarComercios";
import { ImportarFichas } from "@/components/comercios/ImportarFichas";
import { CalidadPanel } from "@/components/comercios/CalidadPanel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/comercios")({
  head: () => ({
    meta: [
      { title: "Comercios — Choppi Flota" },
      { name: "description", content: "Tiempos, fill rate y faltantes por comercio, con su ficha operativa." },
      { property: "og:title", content: "Comercios — Choppi Flota" },
      { property: "og:description", content: "Tiempos, fill rate y faltantes por comercio, con su ficha operativa." },
    ],
  }),
  component: Comercios,
});

const TODAS = "todas";
type Fila = MetricaComercio & { id: string | null };
// Ficha sin pedidos en el rango: ceros y tiempos vacíos.
const vacia = (id: string, nombre: string, zona: string | null) => ({
  id, comercio_id: id, comercio: nombre, zona: zona ?? "", pedidos: 0, entregados: 0, cancelados: 0, llegada: null, seleccion: null,
  min_por_producto: null, caja: null, fill_rate: null, con_fill_rate: 0, productos_pedidos: 0, productos_surtidos: 0,
  productos_eliminados: 0, reemplazos_ofrecidos: 0, reemplazos_aceptados: 0, reemplazos_rechazados: 0, tardanzas: 0, justificadas_cola: 0, justificadas_stock: 0, calificados: 0,
}) as unknown as Fila;

function Comercios() {
  const [rango, setRango] = useState(semanaPasada);
  const [zona, setZona] = useState(TODAS);
  const [busca, setBusca] = useState("");
  const [todos, setTodos] = useState(true);
  const { data: comercios } = useComercios();
  const { data: metricas, isLoading, error } = useMetricasComercios(rango.desde, rango.hasta);
  const { data: estandares } = useEstandares();
  const { data: ajustes } = useAjustesOperacion();
  const estandar = estandarVigente(estandares, rango.hasta);
  const minimo = ajustes?.fill_rate_minimo ?? 90;
  const marcaDe = useMemo(() => new Map((comercios ?? []).map((c) => [c.id, c.marca])), [comercios]);

  // Comercios con pedidos en el rango; con «todos», también las fichas sin pedidos.
  const filas = useMemo(() => {
    const conDatos: Fila[] = (metricas ?? []).map((m) => ({ ...m, id: m.comercio_id }));
    const sinDatos = todos ? (comercios ?? []).filter((c) => !conDatos.some((m) => m.id === c.id)).map((c) => vacia(c.id, c.nombre, c.zona)) : [];
    const t = busca.trim().toLowerCase();
    return [...conDatos, ...sinDatos]
      .filter((f) => (zona === TODAS || f.zona === zona) && (!t || f.comercio.toLowerCase().includes(t)))
      .sort((a, b) => b.pedidos - a.pedidos || a.comercio.localeCompare(b.comercio, "es"));
  }, [metricas, comercios, todos, zona, busca]);
  const ranking = filas.filter((f) => f.con_fill_rate >= MIN_PEDIDOS_FILL && f.fill_rate != null).sort((a, b) => Number(a.fill_rate) - Number(b.fill_rate)).slice(0, 10);
  const colorFill = (v: number | null) => (v == null ? "" : v < minimo ? "font-bold text-state-error" : "text-state-activo");

  const exportar = () => descargarCsv(`comercios_${rango.desde}_${rango.hasta}.csv`,
    ["comercio", "zona", "pedidos", "entregados", "cancelados", "llegada", "seleccion", "min_por_producto", "caja", "fill_rate", "productos_eliminados", "reemplazos_ofrecidos", "reemplazos_aceptados", "reemplazos_rechazados", "tardanzas", "justificadas_cola", "justificadas_stock", "calificados"],
    filas as unknown as Record<string, unknown>[]);

  return (
    <AppLayout titulo="Comercios" breadcrumbs={["Inicio", "Comercios"]} acciones={<div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!filas.length} onClick={exportar}><Download className="mr-1 h-4 w-4" />CSV</Button><ImportarFichas /><AgregarComercios existentes={comercios ?? []} /></div>}>
      <div className="space-y-6">
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <div><Label htmlFor="c-desde">Desde</Label><Input id="c-desde" type="date" value={rango.desde} max={rango.hasta} onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))} /></div>
          <div><Label htmlFor="c-hasta">Hasta</Label><Input id="c-hasta" type="date" value={rango.hasta} min={rango.desde} onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))} /></div>
          <Select value={zona} onValueChange={setZona}>
            <SelectTrigger className="w-52" aria-label="Zona"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={TODAS}>Todas las zonas</SelectItem>{ZONAS_COMERCIO.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectContent>
          </Select>
          <div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar comercio…" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          <label className="flex items-center gap-2 pb-2 text-sm"><Checkbox checked={todos} onCheckedChange={(v) => setTodos(v === true)} />Incluir comercios sin pedidos en el rango</label>
        </Card>

        <CalidadPanel desde={rango.desde} hasta={rango.hasta} metricas={metricas} minimo={minimo} />

        {ranking.length > 0 && (
          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-xl font-bold"><PackageX className="h-5 w-5 text-state-error" />Fill rate más bajo</h2>
            <p className="text-sm text-muted-foreground">Comercios con al menos {MIN_PEDIDOS_FILL} pedidos con productos en el rango. Bajo {minimo} % (Configuración) se marca en rojo y sale en las alertas del Resumen.</p>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              {ranking.map((f, i) => (
                <Link key={f.comercio} to="/comercios/$id" params={{ id: f.id ?? "" }} disabled={!f.id} className="rounded-xl border bg-card shadow-card p-3 hover:bg-muted">
                  <p className="text-xs text-muted-foreground">#{i + 1} · {f.zona || "Sin zona"}</p>
                  <p className="truncate font-medium" title={f.comercio}>{f.comercio}</p>
                  <p className={`metric-value text-xl ${colorFill(f.fill_rate)}`}>{fmt(f.fill_rate)} %</p>
                  <p className="text-xs text-muted-foreground">{f.productos_surtidos ?? 0} de {f.productos_pedidos ?? 0} productos{f.productos_eliminados ? ` · ${f.productos_eliminados} eliminados` : ""}</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {error && <p role="alert" className="text-destructive">No se pudieron cargar los comercios.</p>}
        {isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p> : !filas.length ? (
          <EstadoVacio icono={Store} titulo={todos ? "Sin comercios" : "Sin comercios en este rango"} descripcion="Agrégalos con «Agregar comercios»; los que lleguen en los pedidos también aparecen solos." />
        ) : (
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Comercio</TableHead><TableHead className="text-right">Pedidos</TableHead><TableHead className="text-right">Llegada</TableHead>
                <TableHead className="text-right">Selección por producto</TableHead><TableHead className="text-right">Caja</TableHead><TableHead className="text-right">Fill rate</TableHead>
                <TableHead className="text-right">Eliminados</TableHead><TableHead className="text-right">Reemplazos</TableHead>
                <TableHead className="text-right" title="Tardanzas justificadas con «Cola en caja» o «Falta de stock», sobre todas sus tardanzas">Tardanzas por cola o stock</TableHead>
                <TableHead className="text-right" title="Pedidos entregados que el cliente calificó">Calificados</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {filas.map((f) => {
                  const pct = pctJustificadasComercio(f);
                  return (
                    <TableRow key={f.comercio}>
                      <TableCell>{f.id ? <Link to="/comercios/$id" params={{ id: f.id }} className="font-medium text-primary hover:underline">{f.comercio}</Link> : <span className="font-medium">{f.comercio}</span>}<span className="block text-xs text-muted-foreground">{[marcaDe.get(f.id ?? ""), f.zona || "Sin zona"].filter(Boolean).join(" · ")}</span></TableCell>
                      <TableCell className="text-right tabular-nums">{f.pedidos}{f.cancelados > 0 && <span className="block text-xs text-muted-foreground">{f.cancelados} cancelados</span>}</TableCell>
                      <TableCell className={`text-right tabular-nums ${colorMeta(f.llegada, estandar?.meta_llegada_min, estandar?.max_llegada_min)}`}>{fmt(f.llegada)}</TableCell>
                      <TableCell className={`text-right tabular-nums ${colorMeta(f.min_por_producto, estandar?.meta_min_por_producto, estandar?.max_min_por_producto)}`}>{fmt(f.min_por_producto, 2)}</TableCell>
                      <TableCell className={`text-right tabular-nums ${colorMeta(f.caja, estandar?.meta_caja_min, estandar?.max_caja_min)}`}>{fmt(f.caja)}</TableCell>
                      <TableCell className={`text-right tabular-nums ${colorFill(f.fill_rate)}`}>{f.fill_rate == null ? "—" : `${fmt(f.fill_rate)} %`}</TableCell>
                      <TableCell className="text-right tabular-nums">{f.productos_eliminados || "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{f.reemplazos_ofrecidos ? `${f.reemplazos_aceptados ?? 0}/${f.reemplazos_ofrecidos}` : "—"}{f.reemplazos_rechazados ? <span className="block text-xs text-muted-foreground">{f.reemplazos_rechazados} rechazados</span> : null}</TableCell>
                      <TableCell className="text-right tabular-nums">{pct == null ? "—" : `${fmt(pct, 0)} %`}{f.tardanzas > 0 && <span className="block text-xs text-muted-foreground">{f.justificadas_cola} cola · {f.justificadas_stock} stock · {f.tardanzas} tardanzas</span>}</TableCell>
                      <TableCell className="text-right tabular-nums">{f.entregados ? `${fmt((f.calificados / f.entregados) * 100, 0)} %` : "—"}{f.entregados > 0 && <span className="block text-xs text-muted-foreground">{f.calificados} de {f.entregados}</span>}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
        <p className="text-xs text-muted-foreground">
          Pedidos creados en el rango (días de Caracas), sin pedidos de prueba. Tiempos en minutos, promedio de los no cancelados; colores según los estándares vigentes
          {estandar ? ` (llegada ${estandar.meta_llegada_min}/${estandar.max_llegada_min}, selección ${estandar.meta_min_por_producto}/${estandar.max_min_por_producto} por producto, caja ${estandar.meta_caja_min}/${estandar.max_caja_min} min, meta/máximo)` : ""}.
          Reemplazos: aceptados / ofrecidos.
        </p>
      </div>
    </AppLayout>
  );
}
