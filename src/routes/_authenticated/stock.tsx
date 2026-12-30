import { Bolsas } from "@/components/stock/Bolsas";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, MessageCircle, Package, Pencil, Plus, Truck } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { EtiquetaBadge, FlotaBadge } from "@/components/flota/Badges";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { FLOTAS } from "@/lib/flota";
import { downloadCsv, useChoppers } from "@/lib/operaciones";
import { diaCaracas } from "@/lib/format";
import { CIUDADES_STOCK, DIAS_CONTEO, ESTADOS_STOCK, estadoStockClase, traducirErrorStock, useProductos, useStock, type Producto, type StockChopper } from "@/lib/stock";
import { formatUSD } from "@/lib/format";
import { MovimientoStockDialog, type MovimientoInicial } from "@/components/stock/MovimientoStockDialog";
import { SedeStock } from "@/components/stock/SedeStock";
import { MovimientosStock } from "@/components/stock/MovimientosStock";
import { SoporteStock } from "@/components/stock/SoporteStock";
import { ConciliacionStock } from "@/components/stock/ConciliacionStock";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/stock")({
  head: () => ({
    meta: [
      { title: "Stock — Choppi Operations" },
      { name: "description", content: "Inventario de la sede y de cada chopper, movimientos y consumo automático por pedido." },
      { property: "og:title", content: "Stock — Choppi Operations" },
      { property: "og:description", content: "Inventario de la sede y de cada chopper, movimientos y consumo automático por pedido." },
    ],
  }),
  component: Stock,
});

type FormProducto = { id?: string; codigo: string; nombre: string; unidad: string; consumo_por_pedido: string; tope_fijo: string; tope_regular: string; minimo_pct: string; minimo_pct_gg: string; descontar_desde: string; bolsas_json: boolean; activo: boolean; sede_minimo: string; sede_maximo: string; buffer_soporte: string; precio_venta: string };
const productoVacio: FormProducto = { codigo: "", nombre: "", unidad: "unidad", consumo_por_pedido: "0", tope_fijo: "30", tope_regular: "15", minimo_pct: "20", minimo_pct_gg: "20", descontar_desde: diaCaracas(new Date().toISOString()), bolsas_json: false, activo: true, sede_minimo: "90", sede_maximo: "200", buffer_soporte: "30", precio_venta: "0" };
const entero = (v: string, max = Number.MAX_SAFE_INTEGER) => Math.min(max, Math.max(0, Math.trunc(Number(v) || 0)));
// Unidades en las que salta la alerta: el % del tope, redondeado hacia arriba (igual que la vista stock_choppers).
const minimoDe = (tope: string, pct: string) => Math.ceil((entero(tope) * entero(pct, 100)) / 100);

// Bloque del formulario de producto: título, campos en dos columnas y una nota opcional.
function SeccionForm({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</h3>
      <div className="grid grid-cols-2 gap-3">{children}</div>
      {ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
    </section>
  );
}

function Campo({ label, ayuda, ancho, children }: { label: string; ayuda?: string; ancho?: boolean; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-1.5 ${ancho ? "col-span-2" : ""}`}>
      <Label className="truncate" title={label}>{label}</Label>
      {children}
      {ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
    </div>
  );
}

function Stock() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { esAdmin } = useAuth();
  const { data: stock, isLoading } = useStock();
  const { data: productos } = useProductos();
  const { data: choppers } = useChoppers();
  const enviarWhatsApp = useEnviarWhatsApp();
  const [flota, setFlota] = useState("todas");
  const [estado, setEstado] = useState("todos");
  const [ciudad, setCiudad] = useState("todas");
  const [mov, setMov] = useState<MovimientoInicial | null>(null);
  const [producto, setProducto] = useState("todos");
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState<FormProducto | null>(null);
  const [verRetirados, setVerRetirados] = useState(false);

  // Choppers inactivos o retirados que ya devolvieron todo: no se muestran salvo que se pida. Si aún tienen algo en mano (o negativo), siguen a la vista.
  const sinPendiente = (s: StockChopper) => s.chopper_estado !== "Activo" && Number(s.disponible) === 0;
  const ocultos = (stock ?? []).filter(sinPendiente).length;
  const visibles = useMemo(() => (stock ?? []).filter((s) => verRetirados || !sinPendiente(s)), [stock, verRetirados]);
  const filas = useMemo(() => {
    const t = busca.toLowerCase().trim();
    return visibles.filter((s) =>
      (flota === "todas" || s.flota === flota) && (ciudad === "todas" || s.ciudad === ciudad) && (estado === "todos" || s.estado_stock === estado) && (producto === "todos" || s.producto_id === producto) &&
      (!t || [s.chopper_nombre, s.chopper_codigo].some((x) => x?.toLowerCase().includes(t))));
  }, [visibles, flota, ciudad, estado, producto, busca]);

  const guardar = useMutation({
    mutationFn: async (f: FormProducto) => {
      const fila = { codigo: f.codigo.trim().toUpperCase(), nombre: f.nombre.trim(), unidad: f.unidad.trim() || "unidad", consumo_por_pedido: entero(f.consumo_por_pedido), tope_fijo: entero(f.tope_fijo), tope_regular: entero(f.tope_regular), minimo_pct: entero(f.minimo_pct, 100), minimo_pct_gg: entero(f.minimo_pct_gg, 100), descontar_desde: f.descontar_desde, bolsas_json: f.bolsas_json, activo: f.activo, sede_minimo: entero(f.sede_minimo), sede_maximo: entero(f.sede_maximo), buffer_soporte: entero(f.buffer_soporte), precio_venta: Math.max(0, Math.round((Number(f.precio_venta) || 0) * 100) / 100) };
      const { error } = f.id ? await supabase.from("productos").update(fila).eq("id", f.id) : await supabase.from("productos").insert(fila);
      if (error) throw new Error(traducirErrorStock(error.message));
    },
    onSuccess: () => { toast.success("Producto guardado"); setForm(null); qc.invalidateQueries({ queryKey: ["productos"] }); qc.invalidateQueries({ queryKey: ["stock"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const editar = (p: Producto) => setForm({ id: p.id, codigo: p.codigo, nombre: p.nombre, unidad: p.unidad, consumo_por_pedido: String(p.consumo_por_pedido), tope_fijo: String(p.tope_fijo), tope_regular: String(p.tope_regular), minimo_pct: String(p.minimo_pct), minimo_pct_gg: String(p.minimo_pct_gg), descontar_desde: p.descontar_desde, bolsas_json: p.bolsas_json, activo: p.activo, sede_minimo: String(p.sede_minimo), sede_maximo: String(p.sede_maximo), buffer_soporte: String(p.buffer_soporte), precio_venta: String(p.precio_venta) });
  const cuenta = (lista: StockChopper[], e: string) => lista.filter((s) => s.estado_stock === e).length;

  return (
    <AppLayout titulo="Bolsas y stock" breadcrumbs={["Trabajo diario", "Bolsas y stock"]}
      acciones={<Button variant="outline" onClick={() => downloadCsv("stock-choppers.csv", filas.map((s) => ({ chopper: s.chopper_nombre, codigo: s.chopper_codigo, flota: s.flota, ciudad: s.ciudad, producto: s.producto_nombre, saldo_inicial: s.saldo_inicial, entregado: s.cargado, devuelto: s.devuelto, merma: s.merma, ajustes: s.ajustes, usado_en_pedidos: s.consumido, disponible: s.disponible, tope: s.tope, estado: s.estado_stock, dias_sin_conteo: s.dias_sin_conteo ?? "" })))}><Download className="mr-1 h-4 w-4" />CSV de todos los productos</Button>}>
      <Tabs defaultValue="bolsas" className="space-y-4">
        <TabsList className="h-auto flex-wrap"><TabsTrigger value="bolsas">Bolsas por chopper</TabsTrigger><TabsTrigger value="sede">Sede</TabsTrigger><TabsTrigger value="soporte">Soporte</TabsTrigger><TabsTrigger value="choppers">Todos los productos por chopper</TabsTrigger><TabsTrigger value="movimientos">Movimientos</TabsTrigger><TabsTrigger value="conciliacion">Conciliación</TabsTrigger><TabsTrigger value="productos">Productos</TabsTrigger></TabsList>

        <TabsContent value="bolsas"><Bolsas /></TabsContent><TabsContent value="sede"><SedeStock /></TabsContent>
        <TabsContent value="soporte"><SoporteStock /></TabsContent>
        <TabsContent value="movimientos"><MovimientosStock /></TabsContent>
        <TabsContent value="conciliacion"><ConciliacionStock /></TabsContent>

        <TabsContent value="choppers" className="space-y-4">
          <Card className="flex flex-wrap gap-3 p-4">
            <Input placeholder="Buscar chopper…" value={busca} onChange={(e) => setBusca(e.target.value)} className="max-w-xs" />
            <Select value={flota} onValueChange={setFlota}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todas">Todas las flotas</SelectItem>{FLOTAS.map((f) => <SelectItem key={f.codigo} value={f.codigo}>{f.nombre}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={ciudad} onValueChange={setCiudad}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todas">Todas las ciudades</SelectItem>{CIUDADES_STOCK.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={producto} onValueChange={setProducto}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Todos los productos</SelectItem>{productos?.map((p) => <SelectItem key={p.id} value={p.id}>{p.nombre}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={estado} onValueChange={setEstado}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Todos los estados</SelectItem>{ESTADOS_STOCK.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
            </Select>
            {ocultos > 0 && (
              <label className="flex items-center gap-2 text-sm text-muted-foreground"><Switch checked={verRetirados} onCheckedChange={setVerRetirados} />Mostrar {ocultos === 1 ? "1 inactivo o retirado" : `${ocultos} inactivos o retirados`} sin stock</label>
            )}
          </Card>
          {isLoading ? <Card className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</Card>
          : !stock?.length ? <Card><EstadoVacio icono={Package} titulo="Ningún chopper tiene stock" descripcion="Entrega productos desde la pestaña Sede o desde la ficha de cada chopper." /></Card>
          : !filas.length ? <Card><EstadoVacio titulo="Sin resultados" descripcion="Nada coincide con los filtros." /></Card>
          : CIUDADES_STOCK.filter((c) => ciudad === "todas" || ciudad === c).map((c) => {
            // Cada ciudad por separado: sus totales salen de sus choppers y su alerta usa el % de su ciudad.
            const deCiudad = visibles.filter((s) => s.ciudad === c);
            const filasCiudad = filas.filter((s) => s.ciudad === c);
            if (!deCiudad.length) return null;
            return (
              <section key={c} className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold">{c}</h3>
                  {c === "Guarenas-Guatire" && <p className="text-sm text-muted-foreground">Se repone en la sede de Caracas; su alerta de stock bajo es la de Guarenas-Guatire.</p>}
                </div>
                <div className="grid gap-4 sm:grid-cols-4">
                  <Card className="p-5"><p className="text-sm text-muted-foreground">Unidades en mano</p><p className="metric-value">{deCiudad.reduce((a, s) => a + Math.max(0, Number(s.disponible)), 0)}</p></Card>
                  <Card className="p-5"><p className="text-sm text-muted-foreground">Stock bajo</p><p className="metric-value text-state-inactivo">{cuenta(deCiudad, "Bajo")}</p></Card>
                  <Card className="p-5"><p className="text-sm text-muted-foreground">Agotado</p><p className="metric-value text-state-error">{cuenta(deCiudad, "Agotado")}</p></Card>
                  <Card className="p-5"><p className="text-sm text-muted-foreground">Negativo</p><p className="metric-value text-state-error">{cuenta(deCiudad, "Negativo")}</p></Card>
                </div>
                <Card className="overflow-x-auto">
                  {!filasCiudad.length ? <EstadoVacio titulo="Sin resultados" descripcion="Nada coincide con los filtros en esta ciudad." />
                  : (
                    <Table>
                      <TableHeader><TableRow>
                        <TableHead>Chopper</TableHead><TableHead>Flota</TableHead><TableHead>Producto</TableHead>
                        <TableHead className="text-right">Entregado</TableHead><TableHead className="text-right">Devuelto</TableHead><TableHead className="text-right">Merma</TableHead><TableHead className="text-right">Ajustes</TableHead>
                        <TableHead className="text-right">Usado en pedidos</TableHead><TableHead className="text-right">Disponible</TableHead><TableHead className="text-right">Tope</TableHead><TableHead>Estado</TableHead><TableHead>Último conteo</TableHead><TableHead />
                      </TableRow></TableHeader>
                      <TableBody>
                        {filasCiudad.map((s) => (
                          <TableRow key={`${s.chopper_id}-${s.producto_id}`} className="cursor-pointer" onClick={() => navigate({ to: "/flota/$id", params: { id: s.chopper_id! } })}>
                            <TableCell className="font-medium">{s.chopper_nombre}<p className="font-mono text-xs text-muted-foreground">{s.chopper_codigo}</p></TableCell>
                            <TableCell><FlotaBadge flota={s.flota} /></TableCell>
                            <TableCell>{s.producto_nombre}{!s.producto_activo && <span className="block text-xs text-muted-foreground">Inactivo</span>}</TableCell>
                            <TableCell className="text-right tabular-nums" title={s.saldo_inicial ? `Incluye un saldo inicial de ${s.saldo_inicial}` : undefined}>{Number(s.cargado) + Number(s.saldo_inicial)}</TableCell>
                            <TableCell className="text-right tabular-nums">{s.devuelto}</TableCell>
                            <TableCell className="text-right tabular-nums">{s.merma}</TableCell>
                            <TableCell className="text-right tabular-nums">{s.ajustes}</TableCell>
                            <TableCell className="text-right tabular-nums">{s.consumido}</TableCell>
                            <TableCell className={`text-right text-lg font-bold tabular-nums ${Number(s.disponible) < 0 ? "text-state-error" : ""}`}>{s.disponible}{s.porcentaje != null && <span className="block text-xs font-normal text-muted-foreground">{s.porcentaje}%</span>}</TableCell>
                            <TableCell className="text-right tabular-nums" title={`${s.chopper_tipo}: alerta en ${s.minimo} (${s.minimo_pct}% del tope)`}>{s.tope}{!!s.para_tope && <span className="block text-xs text-muted-foreground">faltan {s.para_tope}</span>}</TableCell>
                            <TableCell><EtiquetaBadge valor={s.estado_stock} clases={estadoStockClase} /></TableCell>
                            <TableCell className={`whitespace-nowrap text-sm ${s.estado_stock !== "Congelado" && Number(s.dias_sin_conteo) > DIAS_CONTEO ? "font-medium text-state-error" : "text-muted-foreground"}`}>{s.ultimo_conteo ? `Hace ${s.dias_sin_conteo} d` : "Nunca"}</TableCell>
                            <TableCell>
                              {!!s.para_tope && s.estado_stock !== "Congelado" && s.producto_activo && (
                                <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setMov({ tipo: "Entrega a chopper", producto_id: s.producto_id!, cantidad: s.para_tope!, destino_id: s.ubicacion_id! }); }}>
                                  <Truck className="mr-1 h-4 w-4" />Entregar {s.para_tope}
                                </Button>
                              )}
                              {["Bajo", "Agotado", "Negativo"].includes(s.estado_stock ?? "") && (
                                <Button size="icon" variant="ghost" title="Avisar por WhatsApp" aria-label="Avisar por WhatsApp" onClick={(e) => {
                                  e.stopPropagation();
                                  const ch = choppers?.find((x) => x.id === s.chopper_id);
                                  enviarWhatsApp({ telefono: ch?.whatsapp, destinatario: s.chopper_nombre ?? "Chopper", plantilla: "reponer_stock", variables: { nombre: s.chopper_nombre, codigo: s.chopper_codigo, producto: s.producto_nombre, disponible: s.disponible, tope: s.tope, faltan: s.para_tope } });
                                }}><MessageCircle className="h-4 w-4" /></Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </Card>
              </section>
            );
          })}
        </TabsContent>

        <TabsContent value="productos" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-sm text-muted-foreground">El <b>consumo por pedido</b> se descuenta automáticamente del chopper en cada pedido nuevo (cargado o importado). Se puede ajustar en cada pedido. Los pedidos anteriores a «Descontar pedidos desde» no descuentan.</p>
            {esAdmin && <Button onClick={() => setForm(productoVacio)}><Plus className="mr-1 h-4 w-4" />Nuevo producto</Button>}
          </div>
          <Card className="overflow-x-auto">
            {!productos?.length ? <EstadoVacio icono={Package} titulo="Sin productos" descripcion={esAdmin ? "Crea los productos que los choppers llevan encima (bolsas, termos, stickers…)." : "Administración debe crear el catálogo de productos."} {...(esAdmin ? { accion: "Crear el primero", onAccion: () => setForm(productoVacio) } : {})} />
            : (
              <Table>
                <TableHeader><TableRow><TableHead>Código</TableHead><TableHead>Producto</TableHead><TableHead>Unidad</TableHead><TableHead className="text-right">Consumo por pedido</TableHead><TableHead className="text-right">Tope Fijo</TableHead><TableHead className="text-right">Tope Regular</TableHead><TableHead className="text-right">Alerta</TableHead><TableHead className="text-right">Sede mín. / máx.</TableHead><TableHead className="text-right">Buffer</TableHead><TableHead className="text-right">Precio de venta</TableHead><TableHead>Estado</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {productos.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono font-semibold">{p.codigo}</TableCell>
                      <TableCell>{p.nombre}</TableCell>
                      <TableCell>{p.unidad}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.consumo_por_pedido}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.tope_fijo}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.tope_regular}</TableCell>
                      <TableCell className="text-right tabular-nums" title={`Caracas: Fijo ${minimoDe(String(p.tope_fijo), String(p.minimo_pct))} o menos · Regular ${minimoDe(String(p.tope_regular), String(p.minimo_pct))} o menos\nGuarenas-Guatire: Fijo ${minimoDe(String(p.tope_fijo), String(p.minimo_pct_gg))} o menos · Regular ${minimoDe(String(p.tope_regular), String(p.minimo_pct_gg))} o menos`}>{p.minimo_pct}%<span className="block text-xs text-muted-foreground">G-G {p.minimo_pct_gg}%</span></TableCell>
                      <TableCell className="text-right tabular-nums">{p.sede_minimo} / {p.sede_maximo}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.buffer_soporte}</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(p.precio_venta) > 0 ? formatUSD(Number(p.precio_venta)) : "—"}</TableCell>
                      <TableCell>{p.activo ? "Activo" : <span className="text-muted-foreground">Inactivo</span>}</TableCell>
                      <TableCell>{esAdmin && <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => editar(p)}><Pencil className="h-4 w-4" /></Button>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      <MovimientoStockDialog abierto={!!mov} onCerrar={() => setMov(null)} inicial={mov ?? undefined} tipos={["Entrega a chopper"]} />

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>{form?.id ? "Editar producto" : "Nuevo producto"}</DialogTitle></DialogHeader>
          {form && (
            <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); guardar.mutate(form); }}>
              <SeccionForm titulo="Producto">
                <Campo label="Código"><Input required maxLength={20} pattern="[A-Za-z0-9\-]+" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value.toUpperCase() })} placeholder="BOLSA" /></Campo>
                <Campo label="Unidad"><Input value={form.unidad} onChange={(e) => setForm({ ...form, unidad: e.target.value })} /></Campo>
                <Campo label="Nombre" ancho><Input required minLength={2} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></Campo>
              </SeccionForm>
              <SeccionForm titulo="Lo que lleva cada chopper" ayuda="El tope es lo que debe llevar el chopper; la alerta marca «Bajo» al llegar a ese % del tope o menos.">
                <Campo label="Tope Fijo"><Input type="number" min="0" step="1" value={form.tope_fijo} onChange={(e) => setForm({ ...form, tope_fijo: e.target.value })} /></Campo>
                <Campo label="Tope Regular"><Input type="number" min="0" step="1" value={form.tope_regular} onChange={(e) => setForm({ ...form, tope_regular: e.target.value })} /></Campo>
                <Campo label="Alerta Caracas (%)" ayuda={`Bajo con ${minimoDe(form.tope_fijo, form.minimo_pct)} o menos (Fijo) · ${minimoDe(form.tope_regular, form.minimo_pct)} o menos (Regular)`}><Input type="number" min="0" max="100" step="1" value={form.minimo_pct} onChange={(e) => setForm({ ...form, minimo_pct: e.target.value })} /></Campo>
                <Campo label="Alerta Guarenas-Guatire (%)" ayuda={`Bajo con ${minimoDe(form.tope_fijo, form.minimo_pct_gg)} o menos (Fijo) · ${minimoDe(form.tope_regular, form.minimo_pct_gg)} o menos (Regular)`}><Input type="number" min="0" max="100" step="1" value={form.minimo_pct_gg} onChange={(e) => setForm({ ...form, minimo_pct_gg: e.target.value })} /></Campo>
              </SeccionForm>
              <SeccionForm titulo="Consumo en pedidos" ayuda={`Cada pedido desde esa fecha descuenta ${entero(form.consumo_por_pedido)} ${form.unidad || "unidad"} al chopper, incluidos los que ya estén cargados en Tiempos.`}>
                <Campo label="Consumo por pedido"><Input type="number" min="0" step="1" value={form.consumo_por_pedido} onChange={(e) => setForm({ ...form, consumo_por_pedido: e.target.value })} /></Campo>
                <Campo label="Descontar desde"><Input type="date" required value={form.descontar_desde} onChange={(e) => setForm({ ...form, descontar_desde: e.target.value })} /></Campo>
                <div className="col-span-2 flex items-start gap-3 rounded-md border border-border p-3"><Switch id="bolsas_json" checked={form.bolsas_json} onCheckedChange={(v) => setForm({ ...form, bolsas_json: v })} /><div className="space-y-0.5"><Label htmlFor="bolsas_json">Es la bolsa del JSON de Tiempos</Label><p className="text-xs text-muted-foreground">Si el pedido trae «bolsas_choppi», descuenta esa cantidad en vez del consumo fijo. Solo un producto puede tenerlo.</p></div></div>
              </SeccionForm>
              <SeccionForm titulo="Sede y Soporte" ayuda="Bajo el mínimo, la sede avisa que hay que pedir al proveedor lo que falta hasta el máximo. El precio de venta se usa para cobrar una merma (pérdida o daño) como deuda.">
                <Campo label="Mínimo en sede"><Input type="number" min="0" step="1" value={form.sede_minimo} onChange={(e) => setForm({ ...form, sede_minimo: e.target.value })} /></Campo>
                <Campo label="Máximo en sede"><Input type="number" min="0" step="1" value={form.sede_maximo} onChange={(e) => setForm({ ...form, sede_maximo: e.target.value })} /></Campo>
                <Campo label="Salida de buffer"><Input type="number" min="0" step="1" value={form.buffer_soporte} onChange={(e) => setForm({ ...form, buffer_soporte: e.target.value })} /></Campo>
                <Campo label="Precio de venta (USD)"><Input type="number" min="0" step="0.01" value={form.precio_venta} onChange={(e) => setForm({ ...form, precio_venta: e.target.value })} /></Campo>
              </SeccionForm>
              <div className="flex items-center gap-2"><Switch id="producto_activo" checked={form.activo} onCheckedChange={(v) => setForm({ ...form, activo: v })} /><Label htmlFor="producto_activo">Activo</Label></div>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button type="submit" disabled={guardar.isPending}>Guardar</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
