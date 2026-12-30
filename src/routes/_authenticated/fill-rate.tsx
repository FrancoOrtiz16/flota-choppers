import { useAuth } from "@/lib/auth";
import { FillChoppers } from "@/components/flota/FillChoppers";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Download, Gauge, PackageX, Search, ShoppingBasket, Store, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/layout/AppLayout";
import { BarList, ChartCard, KpiCard, SeccionPanel, Tendencia } from "@/components/panel/Panel";
import { descargarCsv } from "@/lib/feedback";
import { diaCaracas, formatFecha, formatFechaHora, nombreMes } from "@/lib/format";
import { MIN_PEDIDOS_FILL, ZONAS_COMERCIO } from "@/lib/comercios";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/fill-rate")({
  head: () => ({
    meta: [
      { title: "Fill rate — Choppi Operations" },
      { name: "description", content: "Fill rate de los comercios: evolución, comercios bajo el mínimo y productos no encontrados." },
    ],
  }),
  component: FillRate,
});

// Todo sale de las funciones fill_rate_* de la base (las únicas que ve el rol fill_rate), con la regla de Comercios:
// promedio del fill rate de los pedidos, sin pruebas ni cancelados.
const SEMANAS = 12;
const TODAS = "todas";
const pct = (n: number) => `${n.toLocaleString("es-VE", { maximumFractionDigits: 1 })} %`;
const num = (n: number) => n.toLocaleString("es-VE");
type Faltante = { producto: string; sku: string; cantidad_pedida: number | null };
type Reemplazo = { producto: string; reemplazo: string };

// Primer y último día del mes AAAA-MM, y el primer día del mes anterior.
function limitesMes(mes: string) {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { desde: iso(new Date(Date.UTC(a, m - 1, 1))), hasta: iso(new Date(Date.UTC(a, m, 0))), desdeAnterior: iso(new Date(Date.UTC(a, m - 2, 1))) };
}
const restarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

function Variacion({ actual, anterior }: { actual: number | null; anterior: number | null }) {
  if (actual == null || anterior == null) return <span className="text-muted-foreground">—</span>;
  const d = Math.round((actual - anterior) * 10) / 10;
  if (d === 0) return <span className="text-muted-foreground">0 pts</span>;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-semibold tabular-nums", d > 0 ? "text-state-activo" : "text-state-error")}>
      {d > 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}{d > 0 ? "+" : ""}{d.toLocaleString("es-VE")} pts
    </span>
  );
}

function FillRate() {
  const { esPersonal } = useAuth();
  const [vista, setVista] = useState("comercios");
  const porChopper = esPersonal && vista === "choppers";
  const hoy = diaCaracas(new Date().toISOString());
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [zona, setZona] = useState(TODAS);
  const [busca, setBusca] = useState("");
  const [comercio, setComercio] = useState<string | null>(null);
  const detalleRef = useRef<HTMLDivElement>(null);
  const { desde, hasta, desdeAnterior } = limitesMes(mes);
  const enCurso = hoy >= desde && hoy <= hasta;
  const finTendencia = enCurso ? hoy : hasta;

  const { data: minimo = 90 } = useQuery({
    queryKey: ["fill-rate", "minimo"],
    queryFn: async () => { const { data, error } = await supabase.rpc("fill_rate_minimo"); if (error) throw error; return Number(data); },
  });
  const comercios = useQuery({
    queryKey: ["fill-rate", "comercios", desde, hasta],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fill_rate_comercios", { _desde: desde, _hasta: hasta, _desde_anterior: desdeAnterior });
      if (error) throw error;
      return data;
    },
  });
  const tendencia = useQuery({
    queryKey: ["fill-rate", "tendencia", finTendencia, comercio],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fill_rate_tendencia", { _desde: restarDias(finTendencia, 7 * SEMANAS), _hasta: finTendencia, ...(comercio ? { _comercio: comercio } : {}) });
      if (error) throw error;
      return data;
    },
  });
  const faltantes = useQuery({
    queryKey: ["fill-rate", "faltantes", desde, hasta, comercio],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fill_rate_faltantes", { _desde: desde, _hasta: hasta, ...(comercio ? { _comercio: comercio } : {}) });
      if (error) throw error;
      return data;
    },
  });
  const pedidos = useQuery({
    queryKey: ["fill-rate", "pedidos", desde, hasta, comercio],
    enabled: !!comercio,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fill_rate_pedidos", { _desde: desde, _hasta: hasta, _comercio: comercio! });
      if (error) throw error;
      return data;
    },
  });

  const todas = comercios.data ?? [];
  const filas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return todas
      .filter((c) => (zona === TODAS || c.zona === zona) && (!t || c.comercio.toLowerCase().includes(t)))
      .sort((a, b) => (a.fill_rate == null ? 1 : 0) - (b.fill_rate == null ? 1 : 0) || Number(a.fill_rate) - Number(b.fill_rate) || b.pedidos - a.pedidos);
  }, [todas, zona, busca]);

  // Totales de la selección (zona y búsqueda): promedio por pedido = suma de fill × pedidos / pedidos.
  const totales = useMemo(() => {
    const prom = (k: "fill_rate" | "fill_rate_anterior", n: "pedidos" | "pedidos_anterior") => {
      const conDato = filas.filter((f) => f[k] != null && f[n] > 0);
      const peso = conDato.reduce((a, f) => a + f[n], 0);
      return peso ? conDato.reduce((a, f) => a + Number(f[k]) * f[n], 0) / peso : null;
    };
    return {
      fill: prom("fill_rate", "pedidos"), anterior: prom("fill_rate_anterior", "pedidos_anterior"),
      pedidos: filas.reduce((a, f) => a + f.pedidos, 0),
      conFaltantes: filas.reduce((a, f) => a + f.pedidos_con_faltantes, 0),
      noEncontrados: filas.reduce((a, f) => a + f.no_encontrados, 0),
      bajo: filas.filter((f) => f.pedidos >= MIN_PEDIDOS_FILL && f.fill_rate != null && Number(f.fill_rate) < minimo).length,
    };
  }, [filas, minimo]);
  const peores = filas.filter((f) => f.pedidos >= MIN_PEDIDOS_FILL && f.fill_rate != null).slice(0, 8);
  const actual = comercio ? todas.find((c) => c.comercio === comercio) : undefined;

  // Productos: con un comercio elegido, los suyos; si no, sumados entre los comercios de la selección.
  const nombresFiltro = useMemo(() => new Set(filas.map((f) => f.comercio)), [filas]);
  const productos = useMemo(() => {
    const m = new Map<string, { clave: string; producto: string; sku: string; pedidos: number; comercios: Set<string>; ultima: string; alerta: boolean }>();
    for (const f of faltantes.data ?? []) {
      if (!comercio && !nombresFiltro.has(f.comercio)) continue;
      const x = m.get(f.producto_clave) ?? { clave: f.producto_clave, producto: f.producto, sku: f.sku, pedidos: 0, comercios: new Set<string>(), ultima: "", alerta: false };
      x.pedidos += f.pedidos; x.comercios.add(f.comercio); x.alerta ||= f.en_alerta;
      if ((f.ultima ?? "") > x.ultima) x.ultima = f.ultima ?? "";
      m.set(f.producto_clave, x);
    }
    return [...m.values()].sort((a, b) => b.pedidos - a.pedidos || b.ultima.localeCompare(a.ultima));
  }, [faltantes.data, comercio, nombresFiltro]);

  const elegir = (nombre: string) => {
    setComercio(nombre);
    setTimeout(() => detalleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const exportar = () => descargarCsv(`fill_rate_${mes}.csv`,
    ["comercio", "zona", "pedidos", "fill_rate", "pedidos_anterior", "fill_rate_anterior", "pedidos_con_faltantes", "no_encontrados", "productos_pedidos", "productos_surtidos"],
    filas as unknown as Record<string, unknown>[]);
  const nombreDelMes = nombreMes(mes).toLowerCase();
  const mesAnterior = nombreMes(desdeAnterior.slice(0, 7)).toLowerCase();
  const error = comercios.error || tendencia.error || faltantes.error;

  return (
    <AppLayout titulo={esPersonal ? "Fill rate" : "Fill rate de comercios"} breadcrumbs={["Fill rate"]}
      acciones={!porChopper && <Button variant="outline" disabled={!filas.length} onClick={exportar}><Download className="mr-1 size-4" />CSV</Button>}>
      <div className="space-y-8">
        {esPersonal && (
          <Tabs value={vista} onValueChange={setVista}>
            <TabsList aria-label="Agrupar fill rate">
              <TabsTrigger value="comercios">Por comercio</TabsTrigger>
              <TabsTrigger value="choppers">Por chopper</TabsTrigger>
            </TabsList>
          </Tabs>
        )}
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <div><Label htmlFor="fr-mes">Mes</Label><Input id="fr-mes" type="month" value={mes} max={hoy.slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)} className="w-44" /></div>
          <div>
            <Label htmlFor="fr-zona">Zona</Label>
            <Select value={zona} onValueChange={setZona}>
              <SelectTrigger id="fr-zona" className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={TODAS}>Todas las zonas</SelectItem>{ZONAS_COMERCIO.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {!porChopper && <div className="relative min-w-48 flex-1">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
            <Input className="pl-9" placeholder="Buscar comercio…" aria-label="Buscar comercio" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>}
          <p className="basis-full text-xs text-muted-foreground">
            Promedio del fill rate de los pedidos de cada {porChopper ? "chopper" : "comercio"} (sin cancelados ni pruebas), comparado con {mesAnterior}{enCurso ? ". El mes está en curso." : "."} Mínimo: {minimo} %.
          </p>
        </Card>

        {porChopper ? (
          <FillChoppers mes={mes} zona={zona === TODAS ? null : zona} minimo={minimo} />
        ) : <>
        {error && <p role="alert" className="text-sm text-destructive">No se pudieron cargar los datos de fill rate. {(error as Error).message}</p>}

        <SeccionPanel titulo="Indicadores del mes" descripcion={comercios.isLoading ? "Cargando…" : `${nombreMes(mes)}${zona !== TODAS ? ` · ${zona}` : ""}${busca.trim() ? ` · «${busca.trim()}»` : ""}`}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard titulo="Fill rate" icono={<Gauge />} valor={totales.fill == null ? "—" : pct(totales.fill)}
              tono={totales.fill != null && totales.fill < minimo ? "atencion" : "normal"}
              variacion={{ actual: totales.fill, anterior: totales.anterior, mejorSi: "sube", enPuntos: true, texto: `vs. ${mesAnterior}` }}
              detalle={`${num(totales.pedidos)} pedidos con fill rate · mínimo ${minimo} %`} />
            <KpiCard titulo="Comercios bajo el mínimo" icono={<Store />} valor={totales.bajo} tono={totales.bajo ? "atencion" : "normal"}
              detalle={`De ${filas.filter((f) => f.pedidos >= MIN_PEDIDOS_FILL).length} con al menos ${MIN_PEDIDOS_FILL} pedidos`} />
            <KpiCard titulo="Pedidos con faltantes" icono={<ShoppingBasket />} valor={num(totales.conFaltantes)}
              detalle={totales.pedidos ? `${pct((totales.conFaltantes / totales.pedidos) * 100)} de los pedidos` : "Pedidos con algún producto «No encontrado»"} />
            <KpiCard titulo="Productos no encontrados" icono={<PackageX />} valor={num(totales.noEncontrados)}
              detalle={`Líneas «No encontrado» · ${num(productos.length)} productos distintos`} />
          </div>
        </SeccionPanel>

        <div className="grid gap-4 lg:grid-cols-3">
          <ChartCard titulo={comercio ? `Fill rate semanal · ${comercio}` : "Fill rate semanal"} descripcion={`Últimas ${SEMANAS} semanas hasta ${formatFecha(finTendencia)}`}
            acciones={comercio && <Button size="sm" variant="ghost" onClick={() => setComercio(null)}><X className="mr-1 size-3.5" />Todos</Button>}>
            <Tendencia maximo={100} tipo="linea" nombre="Fill rate" formato={pct}
              datos={(tendencia.data ?? []).map((s) => ({ etiqueta: formatFecha(s.semana).slice(0, 5), valor: s.fill_rate == null ? null : Number(s.fill_rate) }))} />
          </ChartCard>
          <ChartCard titulo="Fill rate más bajo" descripcion={`${nombreMes(mes)}, con al menos ${MIN_PEDIDOS_FILL} pedidos`}>
            <BarList tono="critico" formato={pct} vacio="Sin comercios con pedidos suficientes."
              filas={peores.map((f) => ({ clave: f.comercio, etiqueta: <button type="button" className="truncate text-left hover:underline" onClick={() => elegir(f.comercio)}>{f.comercio}</button>, valor: Number(f.fill_rate), detalle: `${num(f.pedidos)} pedidos · ${num(f.pedidos_con_faltantes)} con faltantes` }))} />
          </ChartCard>
          <ChartCard titulo={comercio ? `Más no encontrados · ${comercio}` : "Productos más no encontrados"} descripcion="Pedidos del mes donde salió «No encontrado»">
            <BarList tono="critico" vacio="Sin productos no encontrados."
              filas={productos.slice(0, 8).map((p) => ({ clave: p.clave, etiqueta: <>{p.producto}{p.sku && <span className="ml-1 text-xs text-muted-foreground">{p.sku}</span>}</>, valor: p.pedidos, detalle: comercio ? undefined : `${p.comercios.size} ${p.comercios.size === 1 ? "comercio" : "comercios"}` }))} />
          </ChartCard>
        </div>

        <SeccionPanel titulo="Comercios" descripcion="Del fill rate más bajo al más alto. Toca un comercio para ver sus productos y pedidos con faltantes.">
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Comercio</TableHead>
                  <TableHead className="text-right">Pedidos</TableHead>
                  <TableHead className="text-right">Fill rate</TableHead>
                  <TableHead className="text-right capitalize">{mesAnterior}</TableHead>
                  <TableHead className="text-right">Variación</TableHead>
                  <TableHead className="text-right">Con faltantes</TableHead>
                  <TableHead className="text-right">No encontrados</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {comercios.isLoading ? <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Cargando…</TableCell></TableRow>
                  : !filas.length ? <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Sin pedidos con fill rate en {nombreDelMes}.</TableCell></TableRow>
                  : filas.map((f) => {
                    const bajo = f.fill_rate != null && Number(f.fill_rate) < minimo;
                    return (
                      <TableRow key={f.comercio} className={cn("cursor-pointer", comercio === f.comercio && "bg-primary/5")} onClick={() => elegir(f.comercio)}>
                        <TableCell className="font-medium">
                          <button type="button" className="text-left hover:underline" onClick={(e) => { e.stopPropagation(); elegir(f.comercio); }}>{f.comercio}</button>
                          {f.zona && <span className="block text-xs font-normal text-muted-foreground">{f.zona}</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{num(f.pedidos)}</TableCell>
                        <TableCell className={cn("text-right font-semibold tabular-nums", bajo ? "text-state-error" : f.fill_rate != null && "text-state-activo")}>
                          {f.fill_rate == null ? "—" : pct(Number(f.fill_rate))}{bajo && <span className="sr-only"> (bajo el mínimo)</span>}
                          {f.pedidos > 0 && f.pedidos < MIN_PEDIDOS_FILL && <span className="block text-[11px] font-normal text-muted-foreground">pocos pedidos</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{f.fill_rate_anterior == null ? "—" : pct(Number(f.fill_rate_anterior))}</TableCell>
                        <TableCell className="text-right text-sm"><Variacion actual={f.fill_rate == null ? null : Number(f.fill_rate)} anterior={f.fill_rate_anterior == null ? null : Number(f.fill_rate_anterior)} /></TableCell>
                        <TableCell className="text-right tabular-nums">{num(f.pedidos_con_faltantes)}</TableCell>
                        <TableCell className={cn("text-right tabular-nums", f.no_encontrados > 0 && "font-semibold text-state-error")}>{num(f.no_encontrados)}</TableCell>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
          </Card>
        </SeccionPanel>

        <div ref={detalleRef} className="scroll-mt-20">
          {!comercio ? (
            <Card className="p-6 text-center text-sm text-muted-foreground">Elige un comercio en la tabla para ver sus productos no encontrados y los pedidos con faltantes.</Card>
          ) : (
            <SeccionPanel titulo={comercio} descripcion={actual ? `${nombreMes(mes)}: ${actual.fill_rate == null ? "sin fill rate" : pct(Number(actual.fill_rate))} en ${num(actual.pedidos)} pedidos · ${mesAnterior}: ${actual.fill_rate_anterior == null ? "sin datos" : pct(Number(actual.fill_rate_anterior))}` : `Sin pedidos en ${nombreDelMes}`}
              acciones={<Button size="sm" variant="outline" onClick={() => setComercio(null)}><X className="mr-1 size-3.5" />Cerrar</Button>}>
              <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <ChartCard titulo="Productos no encontrados" descripcion={`Pedidos de ${nombreDelMes} donde salió «No encontrado»`}>
                  {faltantes.isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p> : !productos.length ? <p className="py-6 text-center text-sm text-muted-foreground">Ningún producto no encontrado este mes. (Solo cuentan los pedidos cargados con su lista de productos.)</p> : (
                    <Table>
                      <TableHeader><TableRow><TableHead>Producto</TableHead><TableHead className="text-right">Pedidos</TableHead><TableHead>Último</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {productos.map((p) => (
                          <TableRow key={p.clave}>
                            <TableCell className="font-medium">{p.producto}{p.sku && <span className="block text-xs font-normal text-muted-foreground">{p.sku}</span>}
                              {p.alerta && <Badge variant="outline" className="mt-1 border-state-error text-state-error">Repetido: en aviso</Badge>}</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">{p.pedidos}</TableCell>
                            <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(p.ultima)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </ChartCard>
                <ChartCard titulo="Pedidos con faltantes" descripcion={`Fill rate bajo 100 % o con productos no encontrados en ${nombreDelMes}`}>
                  {pedidos.isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p> : pedidos.error ? <p className="text-sm text-destructive">No se pudieron cargar los pedidos.</p> : !pedidos.data?.length ? <p className="py-6 text-center text-sm text-muted-foreground">Todos los pedidos de este mes se surtieron completos.</p> : (
                    <div className="max-h-[32rem] overflow-y-auto">
                      <Table>
                        <TableHeader><TableRow><TableHead>Pedido</TableHead><TableHead className="text-right">Fill rate</TableHead><TableHead>Faltantes y reemplazos</TableHead></TableRow></TableHeader>
                        <TableBody>
                          {pedidos.data.map((p) => {
                            const f = (p.faltantes ?? []) as Faltante[];
                            const r = (p.reemplazos ?? []) as Reemplazo[];
                            return (
                              <TableRow key={p.codigo_pedido}>
                                <TableCell className="align-top"><span className="font-mono text-xs">{p.codigo_pedido}</span><span className="block whitespace-nowrap text-xs text-muted-foreground">{formatFechaHora(p.creado_at)}</span></TableCell>
                                <TableCell className={cn("text-right align-top font-semibold tabular-nums", p.fill_rate != null && Number(p.fill_rate) < minimo && "text-state-error")}>
                                  {p.fill_rate == null ? "—" : pct(Number(p.fill_rate))}
                                  <span className="block text-xs font-normal text-muted-foreground">{p.productos_surtidos ?? "—"} de {p.productos_pedidos ?? "—"}</span>
                                </TableCell>
                                <TableCell className="align-top text-sm">
                                  {f.length ? <ul className="list-disc pl-4">{f.map((x, i) => <li key={i}>{x.producto}{x.cantidad_pedida != null && <span className="text-muted-foreground"> · pedido {Number(x.cantidad_pedida).toLocaleString("es-VE")}</span>}</li>)}</ul>
                                    : <span className="text-muted-foreground">Sin detalle de productos</span>}
                                  {r.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Reemplazos: {r.map((x) => `${x.producto} → ${x.reemplazo}`).join("; ")}</p>}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </ChartCard>
              </div>
            </SeccionPanel>
          )}
        </div>
        </>}
      </div>
    </AppLayout>
  );
}
