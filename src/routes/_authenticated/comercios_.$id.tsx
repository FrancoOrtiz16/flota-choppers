import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Save, Store } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { PedidoForm } from "@/components/pedidos/PedidoForm";
import { ProductosNoEncontrados } from "@/components/comercios/ProductosNoEncontrados";
import { supabase } from "@/integrations/supabase/client";
import { colorMeta, estandarVigente, fmt, sumarDias, useEstandares } from "@/lib/feedback";
import { formatFechaHora } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { isoToday } from "@/lib/operaciones";
import { ZONAS_COMERCIO, pctJustificadasComercio, useMetricasComercios, type Comercio } from "@/lib/comercios";
import { useAjustesOperacion } from "@/lib/cobertura";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/comercios_/$id")({
  head: () => ({
    meta: [
      { title: "Ficha del comercio — Choppi Flota" },
      { name: "description", content: "Datos operativos, notas y pedidos recientes de un comercio." },
      { property: "og:title", content: "Ficha del comercio — Choppi Flota" },
      { property: "og:description", content: "Datos operativos, notas y pedidos recientes de un comercio." },
    ],
  }),
  component: FichaComercio,
});

const SIN_ZONA = "__sin";
type Datos = Pick<Comercio, "direccion" | "horario" | "zona" | "contacto" | "notas">;

function FichaComercio() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const [pedido, setPedido] = useState<string | null>(null);
  const { data: comercio, isLoading } = useQuery({
    queryKey: ["comercios", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("comercios").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  // Métricas de las últimas 4 semanas, con los estándares vigentes hoy.
  const hasta = isoToday();
  const desde = sumarDias(hasta, -27);
  const { data: metricas } = useMetricasComercios(desde, hasta);
  const m = metricas?.find((x) => x.comercio_id === id);
  const { data: estandares } = useEstandares();
  const estandar = estandarVigente(estandares, hasta);
  const { data: ajustes } = useAjustesOperacion();
  const { data: pedidos } = useQuery({
    queryKey: ["orders", "comercio", comercio?.nombre],
    enabled: !!comercio,
    queryFn: async () => {
      const { data, error } = await supabase.from("orders_tiempos")
        .select("id, codigo_pedido, creado_at, entregado_at, chopper_nombre, cancelado, llegada_comercio, seleccion_productos, caja_pago, fill_rate, min_por_producto")
        .eq("comercio", comercio!.nombre).eq("es_prueba", false).order("creado_at", { ascending: false, nullsFirst: false }).limit(30);
      if (error) throw error;
      return data;
    },
  });

  const [datos, setDatos] = useState<Datos>({ direccion: "", horario: "", zona: null, contacto: "", notas: "" });
  useEffect(() => { if (comercio) setDatos({ direccion: comercio.direccion, horario: comercio.horario, zona: comercio.zona, contacto: comercio.contacto, notas: comercio.notas }); }, [comercio]);
  const cambiado = !!comercio && (["direccion", "horario", "zona", "contacto", "notas"] as const).some((k) => (datos[k] ?? "") !== (comercio[k] ?? ""));
  const guardar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("comercios").update({ ...datos, direccion: datos.direccion.trim(), horario: datos.horario.trim(), contacto: datos.contacto.trim() }).eq("id", id);
      if (error) throw new Error(error.message.includes("row-level security") ? "No tienes permiso para editar comercios." : "No se pudo guardar la ficha.");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["comercios"] }); qc.invalidateQueries({ queryKey: ["demanda"] }); toast.success("Ficha guardada"); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <AppLayout titulo="Comercio" breadcrumbs={["Inicio", "Comercios"]}><p className="text-sm text-muted-foreground">Cargando…</p></AppLayout>;
  if (!comercio) return <AppLayout titulo="Comercio" breadcrumbs={["Inicio", "Comercios"]}><EstadoVacio icono={Store} titulo="Comercio no encontrado" /></AppLayout>;
  const pct = m ? pctJustificadasComercio(m) : null;
  const dato = (titulo: string, valor: string, color = "") => <Card className="p-3"><p className="text-xs text-muted-foreground">{titulo}</p><p className={`metric-value text-xl ${color}`}>{valor}</p></Card>;

  return (
    <AppLayout titulo={comercio.nombre} breadcrumbs={["Inicio", "Comercios", comercio.nombre]}
      acciones={<Button variant="outline" asChild><Link to="/comercios"><ArrowLeft className="mr-1 h-4 w-4" />Comercios</Link></Button>}>
      <div className="space-y-6">
        {/* Datos que vienen del sistema de pedidos (Importar fichas). */}
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
          <div><p className="text-xs text-muted-foreground">Marca</p><p className="font-semibold">{comercio.marca || "—"}</p></div>
          <div><p className="text-xs text-muted-foreground">Último pedido</p><p className="font-semibold">{comercio.ultimo_pedido ? formatFechaHora(comercio.ultimo_pedido) : "—"}</p></div>
          <div><p className="text-xs text-muted-foreground">Pedidos totales (sistema)</p><p className="font-semibold tabular-nums">{comercio.pedidos_totales ?? "—"}</p></div>
          {comercio.latitud != null && comercio.longitud != null && (
            <div><p className="text-xs text-muted-foreground">Ubicación</p>
              <a className="font-semibold text-primary hover:underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${comercio.latitud}&mlon=${comercio.longitud}#map=18/${comercio.latitud}/${comercio.longitud}`}>
                {Number(comercio.latitud).toFixed(5)}, {Number(comercio.longitud).toFixed(5)}
              </a>
            </div>
          )}
          {comercio.id_sistema && <Badge variant="outline" className="ml-auto" title="ID en el sistema de pedidos: las importaciones cruzan por él">ID sistema {comercio.id_sistema}</Badge>}
        </Card>

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Últimas 4 semanas</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {dato("Pedidos", String(m?.pedidos ?? 0))}
            {dato("Llegada", m?.llegada == null ? "—" : `${fmt(m.llegada)} min`, colorMeta(m?.llegada, estandar?.meta_llegada_min, estandar?.max_llegada_min))}
            {dato("Selección por producto", m?.min_por_producto == null ? "—" : `${fmt(m.min_por_producto, 2)} min`, colorMeta(m?.min_por_producto, estandar?.meta_min_por_producto, estandar?.max_min_por_producto))}
            {dato("Caja", m?.caja == null ? "—" : `${fmt(m.caja)} min`, colorMeta(m?.caja, estandar?.meta_caja_min, estandar?.max_caja_min))}
            {dato("Fill rate", m?.fill_rate == null ? "—" : `${fmt(m.fill_rate)} %`, m?.fill_rate == null ? "" : m.fill_rate < (ajustes?.fill_rate_minimo ?? 90) ? "text-state-error" : "text-state-activo")}
            {dato("Eliminados / reemplazos", m ? `${m.productos_eliminados ?? 0} / ${m.reemplazos_ofrecidos ?? 0}` : "—")}
            {dato("Tardanzas por cola o stock", pct == null ? "—" : `${fmt(pct, 0)} %`)}
          </div>
        </section>

        <Card className="space-y-4 p-5">
          <h2 className="text-lg font-bold">Ficha</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="c-dir">Dirección</Label><Input id="c-dir" maxLength={300} value={datos.direccion} onChange={(e) => setDatos({ ...datos, direccion: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="c-hor">Horario</Label><Input id="c-hor" maxLength={200} placeholder="Lun–Sáb 8 am – 9 pm" value={datos.horario} onChange={(e) => setDatos({ ...datos, horario: e.target.value })} /></div>
            <div className="space-y-1"><Label>Zona</Label>
              <Select value={datos.zona ?? SIN_ZONA} onValueChange={(v) => setDatos({ ...datos, zona: v === SIN_ZONA ? null : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value={SIN_ZONA}>Sin definir (se usa la flota del chopper)</SelectItem>{ZONAS_COMERCIO.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label htmlFor="c-con">Contacto</Label><Input id="c-con" maxLength={300} placeholder="Nombre y teléfono del encargado" value={datos.contacto} onChange={(e) => setDatos({ ...datos, contacto: e.target.value })} /></div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="c-not">Notas operativas</Label><Textarea id="c-not" rows={5} maxLength={4000} placeholder="Dónde estacionar, cómo funciona la caja, problemas frecuentes…" value={datos.notas} onChange={(e) => setDatos({ ...datos, notas: e.target.value })} /><p className="text-xs text-muted-foreground">Se ven también al abrir cualquier pedido de este comercio.</p></div>
          </div>
          <Button disabled={!cambiado || guardar.isPending} onClick={() => guardar.mutate()}><Save className="mr-1 h-4 w-4" />{guardar.isPending ? "Guardando…" : "Guardar ficha"}</Button>
        </Card>

        <ProductosNoEncontrados comercio={comercio.nombre} />

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Pedidos recientes</h2>
          {!pedidos?.length ? <p className="text-sm text-muted-foreground">Sin pedidos.</p> : (
            <Card className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Pedido</TableHead><TableHead>Creado</TableHead><TableHead>Chopper</TableHead><TableHead className="text-right">Llegada</TableHead><TableHead className="text-right">Selección</TableHead><TableHead className="text-right">Caja</TableHead><TableHead className="text-right">Fill rate</TableHead></TableRow></TableHeader>
                <TableBody>
                  {pedidos.map((o) => (
                    <TableRow key={o.id} className="cursor-pointer" onClick={() => o.id && setPedido(o.id)}>
                      <TableCell className="font-mono font-semibold">{o.codigo_pedido}{o.cancelado && <span className="block font-sans text-xs font-normal text-destructive">Cancelado</span>}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(o.creado_at)}</TableCell>
                      <TableCell className="text-sm">{o.chopper_nombre ?? "Sin chopper"}</TableCell>
                      <TableCell className={`text-right tabular-nums ${colorMeta(o.llegada_comercio, estandar?.meta_llegada_min, estandar?.max_llegada_min)}`}>{o.llegada_comercio ?? "—"}</TableCell>
                      <TableCell className={`text-right tabular-nums ${colorMeta(o.min_por_producto, estandar?.meta_min_por_producto, estandar?.max_min_por_producto)}`}>{o.seleccion_productos ?? "—"}</TableCell>
                      <TableCell className={`text-right tabular-nums ${colorMeta(o.caja_pago, estandar?.meta_caja_min, estandar?.max_caja_min)}`}>{o.caja_pago ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{o.fill_rate == null ? "—" : `${o.fill_rate} %`}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </section>
      </div>
      <PedidoForm abierto={!!pedido} pedidoId={pedido} onCerrar={() => { setPedido(null); qc.invalidateQueries({ queryKey: ["orders", "comercio"] }); }} />
    </AppLayout>
  );
}
