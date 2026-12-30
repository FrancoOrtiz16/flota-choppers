import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Backpack, Ban, Download, Mail, MessageCircle, Pencil, Phone, Plus, Shirt, SlidersHorizontal, Trash2, Truck } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EntregarKitDialog } from "@/components/uniformes/EntregarKitDialog";
import { HistorialKits } from "@/components/uniformes/HistorialKits";
import { EstadoVacio } from "@/components/EstadoVacio";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFecha, formatFechaHora, formatUSD } from "@/lib/format";
import { downloadCsv } from "@/lib/operaciones";
import {
  MEDIOS_CONTACTO, PRENDAS, PRODUCTOS_PROVEEDOR, TALLAS, TIPOS_MOVIMIENTO_UNIFORME, estadoUniformeClase, pluralPrenda, tallaTexto, tallasDe, traducirErrorUniformes,
  useChoppersActivos, useContactosProveedor, useProveedores, useUniformesMovimientos, useUniformesStock,
  type MovimientoUniforme, type Prenda, type ProductoProveedor, type Proveedor, type Talla, type TipoMovimientoUniforme,
} from "@/lib/uniformes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/uniformes")({
  head: () => ({
    meta: [
      { title: "Uniformes — Choppi Operations" },
      { name: "description", content: "Camisas y chaquetas disponibles en sede por talla, y proveedores." },
      { property: "og:title", content: "Uniformes — Choppi Operations" },
      { property: "og:description", content: "Camisas y chaquetas disponibles en sede por talla, y proveedores." },
    ],
  }),
  component: Uniformes,
});

const SIN = "ninguno";
// Una entrega va a un chopper o a una persona del personal administrativo (nombre escrito a mano).
type FormMovimiento = { prenda: Prenda; tipo: TipoMovimientoUniforme; cantidades: Record<Talla, string>; proveedor_id: string; costo_unitario: string; destinatario: "chopper" | "personal"; chopper_id: string; personal: string; nota: string };
const cantidadesVacias = () => Object.fromEntries(TALLAS.map((t) => [t, ""])) as Record<Talla, string>;
const movimientoVacio = (prenda: Prenda = "Camisa", tipo: TipoMovimientoUniforme = "Ingreso", talla?: Talla): FormMovimiento => ({
  prenda, tipo, cantidades: { ...cantidadesVacias(), ...(talla ? { [talla]: "1" } : {}) }, proveedor_id: SIN, costo_unitario: "", destinatario: "chopper", chopper_id: SIN, personal: "", nota: "",
});

type FormProveedor = { id?: string; nombre: string; contacto_nombre: string; telefono: string; email: string; direccion: string; productos: ProductoProveedor[]; precio_camisa: string; precio_chaqueta: string; precio_bolso: string; pedido_minimo: string; notas: string; activo: boolean };
const proveedorVacio: FormProveedor = { nombre: "", contacto_nombre: "", telefono: "", email: "", direccion: "", productos: ["Camisa", "Chaqueta"], precio_camisa: "", precio_chaqueta: "", precio_bolso: "", pedido_minimo: "", notas: "", activo: true };
const numeroONulo = (v: string) => (v.trim() === "" ? null : Number(v));
const precioDe = (p: Proveedor | undefined, prenda: Prenda) => (prenda === "Camisa" ? p?.precio_camisa : prenda === "Bolso" ? p?.precio_bolso : p?.precio_chaqueta);
const FILTROS_DESTINO = [["todos", "Cualquier destino"], ["chopper", "Entregas a choppers"], ["personal", "Entregas al personal"]] as const;

function Uniformes() {
  const qc = useQueryClient();
  const { esAdmin, cargando } = useAuth();
  const { data: stock, isLoading } = useUniformesStock();
  const { data: movimientos } = useUniformesMovimientos();
  const { data: proveedores } = useProveedores();
  const { data: choppers } = useChoppersActivos();
  const [entregarKit, setEntregarKit] = useState(false);
  const [mov, setMov] = useState<FormMovimiento | null>(null);
  const [anular, setAnular] = useState<{ mov: MovimientoUniforme; motivo: string } | null>(null);
  const [formProv, setFormProv] = useState<FormProveedor | null>(null);
  const [verProv, setVerProv] = useState<Proveedor | null>(null);
  const [filtroPrenda, setFiltroPrenda] = useState("todas");
  const [filtroProducto, setFiltroProducto] = useState("todos");
  const [minimos, setMinimos] = useState<{ prenda: Prenda; valores: Record<Talla, string> } | null>(null);

  const refrescar = () => qc.invalidateQueries({ queryKey: ["uniformes"] });

  const registrar = useMutation({
    mutationFn: async (f: FormMovimiento) => {
      const filas = tallasDe(f.prenda).map((talla) => ({ talla, cantidad: Math.trunc(Number(f.cantidades[talla]) || 0) })).filter((x) => x.cantidad !== 0);
      if (!filas.length) throw new Error("Indica la cantidad de al menos una talla.");
      if (f.tipo !== "Ajuste" && filas.some((x) => x.cantidad < 0)) throw new Error("Las cantidades deben ser positivas.");
      const aChopper = f.tipo === "Entrega" && f.destinatario === "chopper";
      const aPersonal = f.tipo === "Entrega" && f.destinatario === "personal";
      if (aChopper && f.chopper_id === SIN) throw new Error("Elige el chopper que la recibe.");
      if (aPersonal && !f.personal.trim()) throw new Error("Escribe el nombre de la persona del personal que la recibe.");
      const costo = numeroONulo(f.costo_unitario);
      const { error } = await supabase.from("uniforme_movimientos").insert(filas.map((x) => ({
        prenda: f.prenda, talla: x.talla, tipo: f.tipo, cantidad: x.cantidad, nota: f.nota.trim(),
        proveedor_id: f.tipo === "Ingreso" && f.proveedor_id !== SIN ? f.proveedor_id : null,
        costo_unitario: f.tipo === "Ingreso" ? costo : null,
        chopper_id: aChopper ? f.chopper_id : null,
        entregado_a_personal: aPersonal ? f.personal.trim() : null,
      })));
      if (error) throw new Error(traducirErrorUniformes(error.message));
    },
    onSuccess: () => { toast.success("Movimiento registrado"); setMov(null); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const anulacion = useMutation({
    mutationFn: async (a: { id: string; motivo: string }) => {
      const { error } = await supabase.from("uniforme_movimientos").update({ anulado: true, motivo_anulacion: a.motivo.trim() }).eq("id", a.id);
      if (error) throw new Error(traducirErrorUniformes(error.message));
    },
    onSuccess: () => { toast.success("Movimiento anulado"); setAnular(null); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const guardarProveedor = useMutation({
    mutationFn: async (f: FormProveedor) => {
      if (!f.productos.length) throw new Error("Marca al menos un producto que fabrique.");
      const precio = (producto: ProductoProveedor, valor: string) => (f.productos.includes(producto) ? numeroONulo(valor) : null);
      const fila = {
        nombre: f.nombre.trim(), contacto_nombre: f.contacto_nombre.trim(), telefono: f.telefono.trim(), email: f.email.trim(), direccion: f.direccion.trim(),
        productos: f.productos, precio_camisa: precio("Camisa", f.precio_camisa), precio_chaqueta: precio("Chaqueta", f.precio_chaqueta), precio_bolso: precio("Bolso", f.precio_bolso),
        pedido_minimo: f.pedido_minimo.trim() ? Math.trunc(Number(f.pedido_minimo)) : null, notas: f.notas.trim(), activo: f.activo,
      };
      const { error } = f.id ? await supabase.from("proveedores_uniformes").update(fila).eq("id", f.id) : await supabase.from("proveedores_uniformes").insert(fila);
      if (error) throw new Error(traducirErrorUniformes(error.message));
    },
    onSuccess: () => { toast.success("Proveedor guardado"); setFormProv(null); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const guardarMinimos = useMutation({
    mutationFn: async (m: { prenda: Prenda; valores: Record<Talla, string> }) => {
      const filas = tallasDe(m.prenda).map((talla) => ({ prenda: m.prenda, talla, minimo: Math.trunc(Number(m.valores[talla]) || 0) }));
      if (filas.some((f) => f.minimo < 0)) throw new Error("El mínimo no puede ser negativo.");
      const { error } = await supabase.from("uniforme_minimos").upsert(filas, { onConflict: "prenda,talla" });
      if (error) throw new Error(traducirErrorUniformes(error.message));
    },
    onSuccess: () => { toast.success("Mínimos guardados"); setMinimos(null); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const provFiltrados = (proveedores ?? []).filter((p) => filtroProducto === "todos" || p.productos.includes(filtroProducto));
  const [filtroDestino, setFiltroDestino] = useState("todos");
  const movsFiltrados = useMemo(() => (movimientos ?? []).filter((m) => (filtroPrenda === "todas" || m.prenda === filtroPrenda)
    && (filtroDestino === "todos" || (m.tipo === "Entrega" && (filtroDestino === "chopper" ? !!m.chopper_id : !!m.entregado_a_personal)))), [movimientos, filtroPrenda, filtroDestino]);

  if (!cargando && !esAdmin) return <Navigate to="/" />;

  const total = (prenda: string) => (stock ?? []).filter((s) => s.prenda === prenda).reduce((a, s) => a + Number(s.disponible ?? 0), 0);
  const cuenta = (estado: string) => (stock ?? []).filter((s) => s.estado_stock === estado).length;
  const abrirMinimos = (prenda: Prenda) => setMinimos({ prenda, valores: Object.fromEntries(tallasDe(prenda).map((t) => [t, String(stock?.find((s) => s.prenda === prenda && s.talla === t)?.minimo ?? 5)])) as Record<Talla, string> });
  const editarProveedor = (p: Proveedor) => setFormProv({
    id: p.id, nombre: p.nombre, contacto_nombre: p.contacto_nombre, telefono: p.telefono, email: p.email, direccion: p.direccion,
    productos: p.productos as ProductoProveedor[], precio_camisa: p.precio_camisa?.toString() ?? "", precio_chaqueta: p.precio_chaqueta?.toString() ?? "", precio_bolso: p.precio_bolso?.toString() ?? "", pedido_minimo: p.pedido_minimo?.toString() ?? "", notas: p.notas, activo: p.activo,
  });
  const cambiarProveedor = (id: string) => {
    if (!mov) return;
    const precio = precioDe(proveedores?.find((p) => p.id === id), mov.prenda);
    setMov({ ...mov, proveedor_id: id, costo_unitario: mov.costo_unitario || (precio != null ? String(precio) : "") });
  };

  return (
    <AppLayout titulo="Uniformes" breadcrumbs={["Inicio", "Uniformes"]}
      acciones={<div className="flex flex-wrap gap-2"><Button onClick={() => setEntregarKit(true)}>Entregar kit</Button><Button variant="outline" onClick={() => downloadCsv("uniformes-sede.csv", (stock ?? []).map((s) => ({ prenda: s.prenda, talla: tallaTexto(s.talla), ingresado: s.ingresado, entregado: s.entregado, ajustes: s.ajustes, disponible: s.disponible })))}><Download className="mr-1 h-4 w-4" />CSV</Button></div>}>
      {entregarKit && <EntregarKitDialog onCerrar={() => setEntregarKit(false)} />}
      <Tabs defaultValue="sede" className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start"><TabsTrigger value="sede">Stock en sede</TabsTrigger><TabsTrigger value="movimientos">Movimientos</TabsTrigger><TabsTrigger value="kits">Kits entregados</TabsTrigger><TabsTrigger value="proveedores">Proveedores</TabsTrigger></TabsList>

        <TabsContent value="sede" className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {PRENDAS.map((p) => <Card key={p} className="p-5"><p className="text-sm text-muted-foreground">{pluralPrenda[p]} en sede</p><p className="metric-value">{total(p)}</p></Card>)}
            <Card className="p-5"><p className="text-sm text-muted-foreground">Tallas con stock bajo</p><p className={`metric-value ${cuenta("Bajo") ? "text-state-inactivo" : ""}`}>{cuenta("Bajo")}</p></Card>
            <Card className="p-5"><p className="text-sm text-muted-foreground">Tallas agotadas</p><p className={`metric-value ${cuenta("Agotado") ? "text-state-error" : ""}`}>{cuenta("Agotado")}</p></Card>
          </div>
          {isLoading ? <div className="space-y-2">{[1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div> : PRENDAS.map((prenda) => (
            <Card key={prenda} className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-semibold">{prenda === "Bolso" ? <Backpack className="h-4 w-4 text-primary" /> : <Shirt className="h-4 w-4 text-primary" />}{pluralPrenda[prenda]}</h2>
                <div className="flex flex-wrap gap-2">
                  <Button variant="ghost" onClick={() => abrirMinimos(prenda)}><SlidersHorizontal className="mr-1 h-4 w-4" />Mínimos</Button>
                  <Button variant="outline" onClick={() => setMov(movimientoVacio(prenda, "Entrega"))}>Entregar</Button>
                  <Button onClick={() => setMov(movimientoVacio(prenda, "Ingreso"))}><Plus className="mr-1 h-4 w-4" />Ingreso</Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
                {(stock ?? []).filter((s) => s.prenda === prenda).map((s) => (
                  <div key={s.talla} className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">{tallaTexto(s.talla)}</p>
                      <EtiquetaBadge valor={s.estado_stock} clases={estadoUniformeClase} />
                    </div>
                    <p className={`metric-value text-3xl ${s.estado_stock === "Agotado" ? "text-state-error" : s.estado_stock === "Bajo" ? "text-state-inactivo" : ""}`}>{s.disponible}</p>
                    <p className="text-xs text-muted-foreground">Ingresado {s.ingresado} · Entregado {s.entregado}{s.ajustes ? ` · Ajustes ${s.ajustes}` : ""} · Mínimo {s.minimo}</p>
                    <Button size="sm" variant="outline" className="w-full" disabled={!s.disponible} onClick={() => setMov(movimientoVacio(prenda, "Entrega", s.talla as Talla))}>Entregar 1</Button>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="movimientos" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Select value={filtroPrenda} onValueChange={setFiltroPrenda}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todas">Todas las prendas</SelectItem>{PRENDAS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select>
            <div className="flex flex-wrap gap-2">
              <Select value={filtroDestino} onValueChange={setFiltroDestino}>
                <SelectTrigger className="w-52" aria-label="Destino de la entrega"><SelectValue /></SelectTrigger>
                <SelectContent>{FILTROS_DESTINO.map(([v, t]) => <SelectItem key={v} value={v}>{t}</SelectItem>)}</SelectContent>
              </Select>
              <Button variant="outline" onClick={() => setMov(movimientoVacio("Camisa", "Ajuste"))}>Ajuste por conteo</Button>
            </div>
          </div>
          <Card className="overflow-x-auto">
            {!movsFiltrados.length ? <EstadoVacio icono={Shirt} titulo="Sin movimientos" descripcion="Registra el primer ingreso de camisas, chaquetas o bolsos a la sede." accion="Registrar ingreso" onAccion={() => setMov(movimientoVacio())} /> : (
              <Table>
                <TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Prenda</TableHead><TableHead>Talla</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Cantidad</TableHead><TableHead>Entregado a</TableHead><TableHead>Detalle</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {movsFiltrados.map((m) => (
                    <TableRow key={m.id} className={m.anulado ? "opacity-50" : ""}>
                      <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(m.fecha)}</TableCell>
                      <TableCell>{m.prenda}</TableCell>
                      <TableCell>{tallaTexto(m.talla)}</TableCell>
                      <TableCell>{m.tipo}{m.anulado && <span className="block text-xs text-destructive">{m.motivo_anulacion ?? "Anulado"}</span>}</TableCell>
                      <TableCell className={`text-right font-semibold tabular-nums ${m.cantidad < 0 ? "text-state-error" : "text-state-activo"} ${m.anulado ? "line-through" : ""}`}>{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</TableCell>
                      <TableCell className="text-sm">
                        {m.chopper ? <>{m.chopper.nombre}<span className="block text-xs text-muted-foreground">Chopper · {m.chopper.codigo}</span></>
                          : m.entregado_a_personal ? <>{m.entregado_a_personal}<span className="block text-xs text-muted-foreground">Personal administrativo</span></>
                          : m.tipo === "Entrega" ? <span className="text-muted-foreground">Sin especificar</span> : "—"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {[m.proveedor?.nombre, m.costo_unitario != null ? `${formatUSD(Number(m.costo_unitario))} c/u` : null, m.nota || null].filter(Boolean).join(" · ")}
                      </TableCell>
                      <TableCell>{!m.anulado && !m.kit_id && <Button size="icon" variant="ghost" aria-label="Anular" title="Anular" onClick={() => setAnular({ mov: m, motivo: "" })}><Ban className="h-4 w-4 text-destructive" /></Button>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="kits"><HistorialKits /></TabsContent>

        <TabsContent value="proveedores" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-sm text-muted-foreground">Precios al mayor por unidad. Abre un proveedor para ver y registrar los contactos que le has hecho.</p>
            <div className="flex flex-wrap gap-2">
            <Select value={filtroProducto} onValueChange={setFiltroProducto}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Todo lo que fabrican</SelectItem>{PRODUCTOS_PROVEEDOR.map((x) => <SelectItem key={x.valor} value={x.valor}>{x.plural}</SelectItem>)}</SelectContent>
            </Select>
            <Button onClick={() => setFormProv(proveedorVacio)}><Plus className="mr-1 h-4 w-4" />Nuevo proveedor</Button>
            </div>
          </div>
          <Card className="overflow-x-auto">
            {!proveedores?.length ? <EstadoVacio icono={Truck} titulo="Sin proveedores" descripcion="Agrega los proveedores de camisas, chaquetas y bolsos con sus precios al mayor." accion="Agregar el primero" onAccion={() => setFormProv(proveedorVacio)} /> : (
              <Table>
                <TableHeader><TableRow><TableHead>Proveedor</TableHead><TableHead>Fabrica</TableHead><TableHead>Contacto</TableHead><TableHead className="text-right">Camisa (mayor)</TableHead><TableHead className="text-right">Chaqueta (mayor)</TableHead><TableHead className="text-right">Bolso (mayor)</TableHead><TableHead className="text-right">Pedido mínimo</TableHead><TableHead>Estado</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {!provFiltrados.length && <TableRow><TableCell colSpan={9} className="p-6 text-center text-sm text-muted-foreground">Ningún proveedor fabrica eso todavía.</TableCell></TableRow>}
                  {provFiltrados.map((p) => (
                    <TableRow key={p.id} className="cursor-pointer" onClick={() => setVerProv(p)}>
                      <TableCell className="font-medium">{p.nombre}</TableCell>
                      <TableCell><div className="flex flex-wrap gap-1">{p.productos.map((x) => <Badge key={x} variant="secondary">{x}</Badge>)}</div></TableCell>
                      <TableCell className="text-sm">{p.contacto_nombre || "—"}{p.telefono && <p className="text-xs text-muted-foreground">{p.telefono}</p>}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatUSD(p.precio_camisa)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatUSD(p.precio_chaqueta)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatUSD(p.precio_bolso)}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.pedido_minimo ?? "—"}</TableCell>
                      <TableCell>{p.activo ? "Activo" : <span className="text-muted-foreground">Inactivo</span>}</TableCell>
                      <TableCell><Button size="icon" variant="ghost" aria-label="Editar" onClick={(e) => { e.stopPropagation(); editarProveedor(p); }}><Pencil className="h-4 w-4" /></Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!mov} onOpenChange={(o) => !o && setMov(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Movimiento de uniformes</DialogTitle></DialogHeader>
          {mov && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); registrar.mutate(mov); }}>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1"><Label>Prenda</Label>
                  <Select value={mov.prenda} onValueChange={(v) => setMov({ ...mov, prenda: v as Prenda, proveedor_id: proveedores?.find((p) => p.id === mov.proveedor_id)?.productos.includes(v) ? mov.proveedor_id : SIN })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{PRENDAS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>Tipo</Label>
                  <Select value={mov.tipo} onValueChange={(v) => setMov({ ...mov, tipo: v as TipoMovimientoUniforme })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{TIPOS_MOVIMIENTO_UNIFORME.map((t) => <SelectItem key={t.valor} value={t.valor}>{t.valor}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <p className="col-span-2 text-xs text-muted-foreground">{TIPOS_MOVIMIENTO_UNIFORME.find((t) => t.valor === mov.tipo)?.ayuda}</p>
              </div>
              <div className="space-y-1"><Label>Cantidad por talla</Label>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {tallasDe(mov.prenda).map((t) => {
                    const disponible = stock?.find((s) => s.prenda === mov.prenda && s.talla === t)?.disponible ?? 0;
                    return (
                      <div key={t} className="space-y-1">
                        <p className="text-center text-xs font-medium">{tallaTexto(t)}</p>
                        <Input type="number" step="1" min={mov.tipo === "Ajuste" ? undefined : 0} max={mov.tipo === "Entrega" ? disponible : undefined} className="text-center" value={mov.cantidades[t]} onChange={(e) => setMov({ ...mov, cantidades: { ...mov.cantidades, [t]: e.target.value } })} />
                        <p className="text-center text-[11px] text-muted-foreground">Hay {disponible}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
              {mov.tipo === "Ingreso" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1"><Label>Proveedor</Label>
                    <Select value={mov.proveedor_id} onValueChange={cambiarProveedor}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value={SIN}>Sin proveedor</SelectItem>{proveedores?.filter((p) => p.activo && p.productos.includes(mov.prenda)).map((p) => <SelectItem key={p.id} value={p.id}>{p.nombre}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1"><Label>Costo por unidad (USD)</Label><Input type="number" min="0" step="0.01" value={mov.costo_unitario} onChange={(e) => setMov({ ...mov, costo_unitario: e.target.value })} /></div>
                </div>
              )}
              {mov.tipo === "Entrega" && (
                <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-end">
                  <div className="space-y-1"><Label>¿Quién la recibe?</Label>
                    <Select value={mov.destinatario} onValueChange={(v) => setMov({ ...mov, destinatario: v as FormMovimiento["destinatario"] })}>
                      <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="chopper">Un chopper</SelectItem><SelectItem value="personal">Personal administrativo</SelectItem></SelectContent>
                    </Select>
                  </div>
                  {mov.destinatario === "chopper" ? (
                    <div className="space-y-1"><Label>Chopper</Label>
                      <Select value={mov.chopper_id} onValueChange={(v) => setMov({ ...mov, chopper_id: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value={SIN}>Elige el chopper</SelectItem>{choppers?.map((c) => <SelectItem key={c.id} value={c.id}>{c.nombre} · {c.codigo}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <div className="space-y-1"><Label htmlFor="entrega-personal">Nombre de quien la tiene</Label>
                      <Input id="entrega-personal" maxLength={120} placeholder="Ej.: Ana López (Soporte)" value={mov.personal} onChange={(e) => setMov({ ...mov, personal: e.target.value })} />
                    </div>
                  )}
                </div>
              )}
              <div className="space-y-1"><Label>Nota{mov.tipo === "Ajuste" && " (obligatoria)"}</Label><Textarea rows={2} required={mov.tipo === "Ajuste"} value={mov.nota} onChange={(e) => setMov({ ...mov, nota: e.target.value })} /></div>
              <DialogFooter><Button type="submit" disabled={registrar.isPending}>{registrar.isPending ? "Guardando…" : "Registrar"}</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!anular} onOpenChange={(o) => !o && setAnular(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Anular movimiento</DialogTitle></DialogHeader>
          {anular && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); anulacion.mutate({ id: anular.mov.id, motivo: anular.motivo }); }}>
              <p className="text-sm text-muted-foreground">{anular.mov.tipo} de {Math.abs(anular.mov.cantidad)} · {anular.mov.prenda} {tallaTexto(anular.mov.talla)}. La anulación no se puede deshacer.</p>
              <div className="space-y-1"><Label>Motivo</Label><Input required value={anular.motivo} onChange={(e) => setAnular({ ...anular, motivo: e.target.value })} /></div>
              <DialogFooter><Button type="submit" variant="destructive" disabled={anulacion.isPending}>Anular</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!formProv} onOpenChange={(o) => !o && setFormProv(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{formProv?.id ? "Editar proveedor" : "Nuevo proveedor"}</DialogTitle></DialogHeader>
          {formProv && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); guardarProveedor.mutate(formProv); }}>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1"><Label>Nombre o empresa</Label><Input required minLength={2} value={formProv.nombre} onChange={(e) => setFormProv({ ...formProv, nombre: e.target.value })} /></div>
                <div className="space-y-1"><Label>Persona de contacto</Label><Input value={formProv.contacto_nombre} onChange={(e) => setFormProv({ ...formProv, contacto_nombre: e.target.value })} /></div>
                <div className="space-y-1"><Label>Teléfono</Label><Input type="tel" value={formProv.telefono} onChange={(e) => setFormProv({ ...formProv, telefono: e.target.value })} placeholder="04141234567" /></div>
                <div className="space-y-1"><Label>Correo</Label><Input type="email" value={formProv.email} onChange={(e) => setFormProv({ ...formProv, email: e.target.value })} /></div>
                <div className="space-y-1"><Label>Dirección</Label><Input value={formProv.direccion} onChange={(e) => setFormProv({ ...formProv, direccion: e.target.value })} /></div>
                <div className="col-span-2 space-y-2"><Label>Qué fabrica</Label>
                  <div className="flex flex-wrap gap-4">
                    {PRODUCTOS_PROVEEDOR.map((x) => (
                      <label key={x.valor} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={formProv.productos.includes(x.valor)} onCheckedChange={(v) => setFormProv({ ...formProv, productos: v ? [...formProv.productos, x.valor] : formProv.productos.filter((y) => y !== x.valor) })} />
                        {x.plural}
                      </label>
                    ))}
                  </div>
                </div>
                {PRODUCTOS_PROVEEDOR.filter((x) => formProv.productos.includes(x.valor)).map((x) => (
                  <div key={x.valor} className="space-y-1"><Label>Precio {x.valor.toLowerCase()} al mayor (USD)</Label><Input type="number" min="0" step="0.01" value={formProv[x.campo]} onChange={(e) => setFormProv({ ...formProv, [x.campo]: e.target.value })} /></div>
                ))}
                <div className="space-y-1"><Label>Pedido mínimo (unidades)</Label><Input type="number" min="1" step="1" value={formProv.pedido_minimo} onChange={(e) => setFormProv({ ...formProv, pedido_minimo: e.target.value })} /></div>
                <div className="flex items-end gap-2 pb-2"><Switch checked={formProv.activo} onCheckedChange={(v) => setFormProv({ ...formProv, activo: v })} /><Label>Activo</Label></div>
                <div className="col-span-2 space-y-1"><Label>Notas</Label><Textarea rows={2} value={formProv.notas} onChange={(e) => setFormProv({ ...formProv, notas: e.target.value })} placeholder="Tiempos de entrega, telas, condiciones de pago…" /></div>
              </div>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setFormProv(null)}>Cancelar</Button><Button type="submit" disabled={guardarProveedor.isPending}>Guardar</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!minimos} onOpenChange={(o) => !o && setMinimos(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Mínimos de {minimos ? pluralPrenda[minimos.prenda].toLowerCase() : ""}</DialogTitle></DialogHeader>
          {minimos && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); guardarMinimos.mutate(minimos); }}>
              <p className="text-sm text-muted-foreground">Cuando lo disponible en una talla llegue a su mínimo o menos, se marca como <b>Bajo</b>.</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {tallasDe(minimos.prenda).map((t) => (
                  <div key={t} className="space-y-1">
                    <p className="text-center text-xs font-medium">{tallaTexto(t)}</p>
                    <Input type="number" min="0" step="1" required className="text-center" value={minimos.valores[t]} onChange={(e) => setMinimos({ ...minimos, valores: { ...minimos.valores, [t]: e.target.value } })} />
                  </div>
                ))}
              </div>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setMinimos(null)}>Cancelar</Button><Button type="submit" disabled={guardarMinimos.isPending}>Guardar</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <DetalleProveedor proveedor={verProv} onClose={() => setVerProv(null)} onEditar={(p) => { setVerProv(null); editarProveedor(p); }} />
    </AppLayout>
  );
}

function DetalleProveedor({ proveedor: p, onClose, onEditar }: { proveedor: Proveedor | null; onClose: () => void; onEditar: (p: Proveedor) => void }) {
  const qc = useQueryClient();
  const { data: contactos } = useContactosProveedor(p?.id ?? null);
  const enviarWhatsApp = useEnviarWhatsApp();
  const [form, setForm] = useState({ medio: "WhatsApp", resumen: "" });

  const refrescar = () => qc.invalidateQueries({ queryKey: ["uniformes", "contactos", p?.id] });
  const registrar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("proveedor_contactos").insert({ proveedor_id: p!.id, medio: form.medio, resumen: form.resumen.trim() });
      if (error) throw new Error(traducirErrorUniformes(error.message));
    },
    onSuccess: () => { toast.success("Contacto registrado"); setForm({ ...form, resumen: "" }); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const borrar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("proveedor_contactos").delete().eq("id", id);
      if (error) throw new Error(traducirErrorUniformes(error.message));
    },
    onSuccess: () => { toast.success("Contacto eliminado"); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={!!p} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{p?.nombre}</DialogTitle></DialogHeader>
        {p && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-1"><span className="text-sm text-muted-foreground">Fabrica:</span>{p.productos.map((x) => <Badge key={x} variant="secondary">{x}</Badge>)}</div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PRODUCTOS_PROVEEDOR.filter((x) => p.productos.includes(x.valor)).map((x) => (
                <Card key={x.valor} className="p-4"><p className="text-xs text-muted-foreground">{x.valor} al mayor</p><p className="text-xl font-semibold tabular-nums">{formatUSD(p[x.campo])}</p></Card>
              ))}
              <Card className="p-4"><p className="text-xs text-muted-foreground">Pedido mínimo</p><p className="text-xl font-semibold tabular-nums">{p.pedido_minimo ?? "—"}</p></Card>
            </div>
            <div className="space-y-1 text-sm">
              {p.contacto_nombre && <p><span className="text-muted-foreground">Contacto:</span> {p.contacto_nombre}</p>}
              {p.direccion && <p><span className="text-muted-foreground">Dirección:</span> {p.direccion}</p>}
              {p.notas && <p className="whitespace-pre-wrap text-muted-foreground">{p.notas}</p>}
              <div className="flex flex-wrap gap-2 pt-2">
                {p.telefono && <Button size="sm" variant="outline" onClick={() => enviarWhatsApp({ telefono: p.telefono, destinatario: p.contacto_nombre || p.nombre, plantilla: "contacto_proveedor", variables: { contacto: p.contacto_nombre || p.nombre, proveedor: p.nombre } })}><MessageCircle className="mr-1 h-4 w-4" />WhatsApp</Button>}
                {p.telefono && <Button asChild size="sm" variant="outline"><a href={`tel:${p.telefono}`}><Phone className="mr-1 h-4 w-4" />Llamar</a></Button>}
                {p.email && <Button asChild size="sm" variant="outline"><a href={`mailto:${p.email}`}><Mail className="mr-1 h-4 w-4" />{p.email}</a></Button>}
                <Button size="sm" variant="ghost" onClick={() => onEditar(p)}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-semibold">Contactos realizados</h3>
              <form className="grid gap-2 sm:grid-cols-[9rem_1fr_auto]" onSubmit={(e) => { e.preventDefault(); registrar.mutate(); }}>
                <Select value={form.medio} onValueChange={(v) => setForm({ ...form, medio: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{MEDIOS_CONTACTO.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
                <Input required minLength={3} value={form.resumen} onChange={(e) => setForm({ ...form, resumen: e.target.value })} placeholder="Qué se habló: cotización, disponibilidad, acuerdo…" />
                <Button type="submit" disabled={registrar.isPending}>Registrar</Button>
              </form>
              {!contactos?.length ? <p className="py-4 text-center text-sm text-muted-foreground">Todavía no hay contactos registrados.</p> : (
                <ul className="divide-y rounded-lg border">
                  {contactos.map((c) => (
                    <li key={c.id} className="flex items-start justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">{formatFecha(c.fecha)} · {c.medio}</p>
                        <p className="whitespace-pre-wrap text-sm">{c.resumen}</p>
                      </div>
                      <Button size="icon" variant="ghost" aria-label="Eliminar contacto" title="Eliminar" disabled={borrar.isPending} onClick={() => borrar.mutate(c.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
