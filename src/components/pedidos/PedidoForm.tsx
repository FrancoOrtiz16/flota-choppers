import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Clock, Info, PackageMinus, Shuffle, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useChoppers } from "@/lib/operaciones";
import { useProductos } from "@/lib/stock";
import { ahoraInputLocal, formatFechaHora, inputLocalAIso, isoAInputLocal } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TardanzasPedido } from "@/components/pedidos/TardanzasPedido";
import { useComercioPorNombre } from "@/lib/comercios";
import { useMotivosPedido, useTemasAutomaticos, useTemasComentario } from "@/lib/calidad";

// Marcas de tiempo del pedido en orden; cada etapa se mide entre una marca y la siguiente (vista orders_tiempos).
export const MARCAS = [
  { campo: "creado_at", nombre: "Creado" },
  { campo: "asignado_at", nombre: "Asignado al chopper" },
  { campo: "picking_at", nombre: "Llegó al comercio" },
  { campo: "inicio_picking_at", nombre: "Inició el picking (1.er producto)" },
  { campo: "ultimo_producto_at", nombre: "Último producto confirmado" },
  { campo: "checkout_at", nombre: "En caja" },
  { campo: "en_camino_at", nombre: "En camino" },
  { campo: "entregado_at", nombre: "Entregado" },
] as const;
type MarcaCampo = (typeof MARCAS)[number]["campo"];

const SIN = "__sin";
const numero = z.string().trim().refine((v) => v === "" || Number.isFinite(Number(v)), "Debe ser un número");
const esquema = z.object({
  codigo_pedido: z.string().trim().min(1, "Escribe el código del pedido"),
  chopper_id: z.string(),
  comercio: z.string().trim().min(2, "Escribe el comercio"),
  tipo_programacion: z.enum(["asap", "programmed"]),
  programado_para: z.string(),
  es_prueba: z.boolean(),
  creado_at: z.string(), asignado_at: z.string(), picking_at: z.string(), inicio_picking_at: z.string(), ultimo_producto_at: z.string(), checkout_at: z.string(), en_camino_at: z.string(), entregado_at: z.string(),
  cantidad_productos_pedidos: numero,
  cantidad_productos_surtidos: numero,
  distancia_km: numero,
  calificacion_cliente: z.string(),
  comentario_cliente: z.string(),
  cancelado: z.boolean(),
  motivo_cancelacion: z.string(),
  motivo_cancelacion_catalogo: z.string(),
  motivo_reasignacion: z.string(),
  // Pedido que pasó por otro chopper: el anterior pudo llegar al comercio antes de la última asignación.
  reasignado: z.boolean(),
}).superRefine((v, ctx) => {
  let previa: { nombre: string; valor: string } | null = null;
  for (const m of MARCAS) {
    if (v.reasignado && m.campo === "asignado_at") continue;
    // Puede venir después del checkout (es una alerta en «Revisar»): no bloquea el guardado.
    if (m.campo === "ultimo_producto_at") continue;
    const valor = v[m.campo];
    if (!valor) continue;
    if (previa && valor < previa.valor) ctx.addIssue({ code: "custom", path: [m.campo], message: `No puede ser antes de "${previa.nombre}"` });
    previa = { nombre: m.nombre, valor };
  }
  if (v.cancelado && !v.motivo_cancelacion.trim()) ctx.addIssue({ code: "custom", path: ["motivo_cancelacion"], message: "Indica el motivo de la cancelación" });
});
type Valores = z.infer<typeof esquema>;

const vacio = (chopperId?: string): Valores => ({
  codigo_pedido: "", chopper_id: chopperId ?? SIN, comercio: "", tipo_programacion: "asap", programado_para: "", es_prueba: false,
  creado_at: ahoraInputLocal(), asignado_at: "", picking_at: "", inicio_picking_at: "", ultimo_producto_at: "", checkout_at: "", en_camino_at: "", entregado_at: "",
  cantidad_productos_pedidos: "", cantidad_productos_surtidos: "", distancia_km: "", calificacion_cliente: SIN, comentario_cliente: "",
  cancelado: false, motivo_cancelacion: "", motivo_cancelacion_catalogo: SIN, motivo_reasignacion: SIN, reasignado: false,
});
type CambioChopper = "reasignacion" | "correccion";

const minutos = (a: string, b: string) => (a && b && b >= a ? Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000) : null);
const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

// etapaFoco: al abrir desde un chip de tardanza, la sección «Tardanzas» se desplaza a esa etapa.
export function PedidoForm({ abierto, onCerrar, pedidoId, chopperId, etapaFoco }: { abierto: boolean; onCerrar: () => void; pedidoId?: string | null; chopperId?: string; etapaFoco?: string | null | undefined }) {
  const qc = useQueryClient();
  const { data: choppers } = useChoppers();
  const { data: productos } = useProductos();
  const [cantidades, setCantidades] = useState<Record<string, string>>({});
  const [cambio, setCambio] = useState<CambioChopper>("reasignacion");
  // Temas del comentario corregidos a mano; null = automáticos por palabras clave.
  const [temasManual, setTemasManual] = useState<string[] | null>(null);
  const { data: motivosPedido } = useMotivosPedido();
  const { data: temasCatalogo } = useTemasComentario();
  const { register, handleSubmit, control, reset, watch, setValue, formState: { errors } } = useForm<Valores>({ resolver: zodResolver(esquema), defaultValues: vacio(chopperId) });

  const { data: existente } = useQuery({
    queryKey: ["orders", pedidoId, "edicion"],
    enabled: abierto && !!pedidoId,
    queryFn: async () => {
      const [{ data: o, error }, { data: items, error: e2 }] = await Promise.all([
        supabase.from("orders").select("*").eq("id", pedidoId!).single(),
        supabase.from("pedido_productos").select("producto_id,cantidad").eq("order_id", pedidoId!),
      ]);
      if (error) throw error;
      if (e2) throw e2;
      return { o, items };
    },
  });
  const { data: historial } = useQuery({
    queryKey: ["orders", pedidoId, "asignaciones"],
    enabled: abierto && !!pedidoId,
    queryFn: async () => {
      const { data, error } = await supabase.from("pedido_asignaciones").select("id,chopper_id,desde,hasta,actual,origen").eq("order_id", pedidoId!).order("actual").order("desde", { nullsFirst: true }).order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const activos = (productos ?? []).filter((p) => p.activo);

  useEffect(() => {
    if (!abierto) return;
    if (pedidoId) {
      if (!existente) return;
      const { o, items } = existente;
      reset({
        codigo_pedido: o.codigo_pedido, chopper_id: o.chopper_id ?? SIN, comercio: o.comercio, tipo_programacion: o.tipo_programacion as Valores["tipo_programacion"],
        programado_para: isoAInputLocal(o.programado_para), es_prueba: o.es_prueba,
        ...Object.fromEntries(MARCAS.map((m) => [m.campo, isoAInputLocal(o[m.campo])])) as Record<MarcaCampo, string>,
        cantidad_productos_pedidos: o.cantidad_productos_pedidos?.toString() ?? "", cantidad_productos_surtidos: o.cantidad_productos_surtidos?.toString() ?? "",
        distancia_km: o.distancia_km?.toString() ?? "", calificacion_cliente: o.calificacion_cliente?.toString() ?? SIN, comentario_cliente: o.comentario_cliente ?? "",
        cancelado: o.cancelado, motivo_cancelacion: o.motivo_cancelacion ?? "",
        motivo_cancelacion_catalogo: o.motivo_cancelacion_catalogo ?? SIN, motivo_reasignacion: o.motivo_reasignacion ?? SIN,
        reasignado: o.reasignaciones > 0 || !!(o.primera_asignacion_at && o.asignado_at && o.primera_asignacion_at < o.asignado_at),
      });
      setCambio("reasignacion");
      setTemasManual(o.temas_comentario);
      setCantidades(Object.fromEntries(items.map((i) => [i.producto_id, String(i.cantidad)])));
    } else {
      reset(vacio(chopperId));
      setTemasManual(null);
      setCantidades(Object.fromEntries(activos.map((p) => [p.id, String(p.consumo_por_pedido)])));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, pedidoId, existente, chopperId, productos, reset]);

  const guardar = useMutation({
    mutationFn: async (v: Valores) => {
      const fila = {
        codigo_pedido: v.codigo_pedido, chopper_id: v.chopper_id === SIN ? null : v.chopper_id, comercio: v.comercio, tipo_programacion: v.tipo_programacion,
        programado_para: v.tipo_programacion === "programmed" ? inputLocalAIso(v.programado_para) : null, es_prueba: v.es_prueba,
        ...Object.fromEntries(MARCAS.map((m) => [m.campo, inputLocalAIso(v[m.campo])])) as Record<MarcaCampo, string | null>,
        cantidad_productos_pedidos: numOrNull(v.cantidad_productos_pedidos), cantidad_productos_surtidos: numOrNull(v.cantidad_productos_surtidos),
        distancia_km: numOrNull(v.distancia_km), calificacion_cliente: v.calificacion_cliente === SIN ? null : Number(v.calificacion_cliente),
        comentario_cliente: v.comentario_cliente.trim() || null, cancelado: v.cancelado, motivo_cancelacion: v.cancelado ? v.motivo_cancelacion.trim() : null,
        motivo_cancelacion_catalogo: v.cancelado && v.motivo_cancelacion_catalogo !== SIN ? v.motivo_cancelacion_catalogo : null,
        motivo_reasignacion: v.reasignado && v.motivo_reasignacion !== SIN ? v.motivo_reasignacion : null,
        temas_comentario: temasManual,
      };
      // Una corrección cambia el chopper sin contarlo como reasignación; luego se guarda el resto igual que siempre.
      if (pedidoId && cambiaChopper && cambio === "correccion") {
        const { error: e0 } = await supabase.rpc("corregir_chopper_pedido", { _order_id: pedidoId, _chopper_id: fila.chopper_id! });
        if (e0) throw new Error(e0.message.includes("permiso") ? "No tienes permiso para esta acción." : "No se pudo corregir el chopper.");
      }
      const { data, error } = pedidoId
        ? await supabase.from("orders").update(fila).eq("id", pedidoId).select("id").single()
        : await supabase.from("orders").insert(fila).select("id").single();
      if (error) throw new Error(error.message.includes("orders_codigo_pedido_key") ? "Ya existe un pedido con ese código." : error.message.includes("row-level security") ? "No tienes permiso para esta acción." : "No se pudo guardar el pedido.");
      const items = Object.entries(cantidades).filter(([, c]) => c.trim() !== "").map(([producto_id, c]) => ({ order_id: data.id, producto_id, cantidad: Math.max(0, Math.trunc(Number(c) || 0)) }));
      if (items.length) {
        const { error: e2 } = await supabase.from("pedido_productos").upsert(items, { onConflict: "order_id,producto_id" });
        if (e2) throw new Error("El pedido se guardó, pero no se pudieron registrar los productos usados.");
      }
    },
    onSuccess: () => {
      toast.success(pedidoId ? "Pedido actualizado" : "Pedido registrado");
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["pedidos_feedback"] });
      qc.invalidateQueries({ queryKey: ["tardanzas"] });
      qc.invalidateQueries({ queryKey: ["stock"] });
      onCerrar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const marcas = watch(MARCAS.map((m) => m.campo));
  const cancelado = watch("cancelado");
  const tipoProgramacion = watch("tipo_programacion");
  const reasignado = watch("reasignado");
  const comentario = [watch("comentario_cliente"), existente?.o.comentarios_predefinidos].filter(Boolean).join(" · ");
  const { data: temasAuto } = useTemasAutomaticos(comentario);
  const temas = temasManual ?? temasAuto ?? [];
  const opcionesTemas = [...(temasCatalogo ?? []).map((t) => t.tema), "Otro"];
  const motivos = (tipo: "reasignacion" | "cancelacion", actual: string) => (motivosPedido ?? []).filter((m) => m.tipo === tipo && (m.activo || m.nombre === actual));
  // Ficha del comercio (Comercios): sus notas operativas se muestran aquí.
  const { data: fichaComercio } = useComercioPorNombre(watch("comercio") ?? "");
  const infoComercio = fichaComercio && [fichaComercio.direccion, fichaComercio.horario, fichaComercio.contacto, fichaComercio.notas].some((x) => x.trim());
  const seleccionado = watch("chopper_id");
  const anterior = existente?.o.chopper_id ?? null;
  // Pasar de un chopper a otro (no de «sin asignar» a un chopper) puede ser una reasignación o una corrección.
  const cambiaChopper = !!pedidoId && !!anterior && seleccionado !== SIN && seleccionado !== anterior;
  const nombreChopper = (id: string | null) => { const c = choppers?.find((x) => x.id === id); return c ? `${c.nombre} · ${c.codigo}` : "Chopper"; };
  const elegirCambio = (c: CambioChopper) => {
    setCambio(c);
    setValue("reasignado", c === "reasignacion" || (existente?.o.reasignaciones ?? 0) > 0, { shouldValidate: true });
  };
  useEffect(() => {
    if (cambiaChopper) setValue("reasignado", cambio === "reasignacion" || (existente?.o.reasignaciones ?? 0) > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cambiaChopper]);
  const err = (k: keyof Valores) => errors[k] && <p className="text-xs text-destructive">{errors[k]?.message as string}</p>;
  // Solo muestra productos inactivos si el pedido ya los tenía registrados.
  const listaProductos = (productos ?? []).filter((p) => p.activo || cantidades[p.id] !== undefined);

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{pedidoId ? `Editar pedido ${existente?.o.codigo_pedido ?? ""}` : "Cargar pedido"}</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit((v) => guardar.mutate(v))} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label>Código del pedido</Label><Input {...register("codigo_pedido")} disabled={!!pedidoId} />{err("codigo_pedido")}</div>
            <div className="space-y-1"><Label>Comercio</Label><Input {...register("comercio")} />{err("comercio")}</div>
            <div className="space-y-1"><Label>Chopper</Label>
              <Controller control={control} name="chopper_id" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SIN}>Sin asignar</SelectItem>
                    {choppers?.filter((c) => c.estado === "Activo" || c.id === field.value).map((c) => <SelectItem key={c.id} value={c.id ?? ""}>{c.nombre} · {c.codigo}</SelectItem>)}
                  </SelectContent>
                </Select>
              )} />
            </div>
            <div className="space-y-1"><Label>Tipo</Label>
              <Controller control={control} name="tipo_programacion" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="asap">Inmediato (asap)</SelectItem><SelectItem value="programmed">Programado</SelectItem></SelectContent>
                </Select>
              )} />
            </div>
          </div>

          {infoComercio && fichaComercio && (
            <Alert>
              <Store className="h-4 w-4" />
              <AlertDescription className="space-y-1 text-sm">
                <p className="font-medium text-foreground">{fichaComercio.nombre}{fichaComercio.zona && <span className="font-normal text-muted-foreground"> · {fichaComercio.zona}</span>}</p>
                {[fichaComercio.direccion, fichaComercio.horario, fichaComercio.contacto].some((x) => x.trim()) && <p className="text-muted-foreground">{[fichaComercio.direccion, fichaComercio.horario, fichaComercio.contacto].filter((x) => x.trim()).join(" · ")}</p>}
                {fichaComercio.notas.trim() && <p className="whitespace-pre-line text-foreground">{fichaComercio.notas}</p>}
              </AlertDescription>
            </Alert>
          )}

          {tipoProgramacion === "programmed" && (
            <div className="space-y-1 sm:max-w-sm">
              <Label>Hora de entrega pedida por el cliente</Label>
              <Input type="datetime-local" {...register("programado_para")} />
              <p className="text-xs text-muted-foreground">Con ella se mide la puntualidad: entregado menos esta hora.</p>
            </div>
          )}

          {cambiaChopper && (
            <Alert>
              <Shuffle className="h-4 w-4" />
              <AlertDescription className="space-y-2">
                <p className="font-medium text-foreground">¿Por qué cambia el chopper?</p>
                <RadioGroup value={cambio} onValueChange={(v) => elegirCambio(v as CambioChopper)} className="gap-2">
                  <div className="flex items-start gap-2"><RadioGroupItem value="reasignacion" id="cambio-reasignacion" className="mt-0.5" /><Label htmlFor="cambio-reasignacion" className="font-normal">Reasignación: el pedido pasó de un chopper a otro. Pon en «Asignado al chopper» la hora en que lo recibió el nuevo; las etapas anteriores a esa hora no cuentan para ninguno.</Label></div>
                  <div className="flex items-start gap-2"><RadioGroupItem value="correccion" id="cambio-correccion" className="mt-0.5" /><Label htmlFor="cambio-correccion" className="font-normal">Corrección: estaba cargado al chopper equivocado. Todos los tiempos pasan al nuevo, sin contar una reasignación.</Label></div>
                </RadioGroup>
              </AlertDescription>
            </Alert>
          )}

          {historial && historial.length > 1 && (
            <div className="space-y-1 text-sm">
              <h3 className="flex items-center gap-2 font-semibold"><Shuffle className="h-4 w-4" />Reasignado {existente?.o.reasignaciones ? `${existente.o.reasignaciones} ${existente.o.reasignaciones === 1 ? "vez" : "veces"}` : ""}</h3>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                {historial.map((h, i) => (
                  <span key={h.id} className="flex items-center gap-2">
                    {i > 0 && <ArrowRight className="h-3.5 w-3.5" />}
                    <span className={h.actual ? "font-medium text-foreground" : ""}>{nombreChopper(h.chopper_id)}</span>
                    <span className="text-xs">{h.desde ? `desde ${formatFechaHora(h.desde)}` : "hora desconocida"}</span>
                  </span>
                ))}
              </p>
              {existente?.o.primera_asignacion_at && <p className="text-xs text-muted-foreground">Primera asignación: {formatFechaHora(existente.o.primera_asignacion_at)}. La espera de asignación se mide hasta esa hora; la llegada al comercio, desde «Asignado al chopper».</p>}
            </div>
          )}

          {(reasignado || (historial?.length ?? 0) > 1) && (
            <div className="space-y-1 sm:max-w-sm">
              <Label>Motivo de la reasignación</Label>
              <Controller control={control} name="motivo_reasignacion" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={SIN}>Sin motivo</SelectItem>{motivos("reasignacion", field.value).map((m) => <SelectItem key={m.id} value={m.nombre}>{m.nombre}</SelectItem>)}</SelectContent>
                </Select>
              )} />
            </div>
          )}

          <div className="space-y-3">
            <div>
              <h3 className="font-semibold">Tiempos del pedido</h3>
              <p className="text-sm text-muted-foreground">Hora de Caracas. Usa "Ahora" para marcar cada etapa en el momento en que ocurre.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {MARCAS.map((m, i) => {
                const etapa = i > 0 ? minutos(marcas[i - 1] ?? "", marcas[i] ?? "") : null;
                return (
                  <div key={m.campo} className="space-y-1">
                    <Label className="flex items-center justify-between">
                      <span>{m.nombre}</span>
                      {etapa !== null && <span className="text-xs font-normal text-muted-foreground">+{etapa} min</span>}
                    </Label>
                    <div className="flex gap-2">
                      <Input type="datetime-local" {...register(m.campo)} />
                      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setValue(m.campo, ahoraInputLocal(), { shouldValidate: true })}><Clock className="mr-1 h-4 w-4" />Ahora</Button>
                    </div>
                    {err(m.campo)}
                  </div>
                );
              })}
            </div>
          </div>

          {pedidoId && existente && <TardanzasPedido pedidoId={pedidoId} etapaFoco={etapaFoco} />}

          <div className="space-y-3">
            <div>
              <h3 className="flex items-center gap-2 font-semibold"><PackageMinus className="h-4 w-4" />Productos del chopper usados en este pedido</h3>
              <p className="text-sm text-muted-foreground">Se descuentan automáticamente del stock del chopper asignado. Si el pedido se cancela o cambia de chopper, el stock se corrige solo.</p>
            </div>
            {!listaProductos.length ? (
              <Alert><Info className="h-4 w-4" /><AlertDescription>No hay productos en el catálogo. Administración puede crearlos en Stock.</AlertDescription></Alert>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {listaProductos.map((p) => (
                  <div key={p.id} className="space-y-1">
                    <Label className="text-xs">{p.nombre} <span className="text-muted-foreground">({p.unidad})</span></Label>
                    <Input type="number" min="0" step="1" value={cantidades[p.id] ?? ""} placeholder="0" onChange={(e) => setCantidades((c) => ({ ...c, [p.id]: e.target.value }))} />
                  </div>
                ))}
              </div>
            )}
            {seleccionado === SIN && listaProductos.length > 0 && <p className="text-xs text-muted-foreground">Sin chopper asignado no se descuenta stock.</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1"><Label className="text-xs">Productos pedidos</Label><Input type="number" min="0" {...register("cantidad_productos_pedidos")} />{err("cantidad_productos_pedidos")}</div>
            <div className="space-y-1"><Label className="text-xs">Productos surtidos</Label><Input type="number" min="0" {...register("cantidad_productos_surtidos")} />{err("cantidad_productos_surtidos")}</div>
            <div className="space-y-1"><Label className="text-xs">Distancia comercio → cliente (km)</Label><Input type="number" min="0" step="0.1" {...register("distancia_km")} />{err("distancia_km")}</div>
            <div className="space-y-1"><Label className="text-xs">Calificación</Label>
              <Controller control={control} name="calificacion_cliente" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={SIN}>Sin calificar</SelectItem>{[5, 4, 3, 2, 1].map((n) => <SelectItem key={n} value={String(n)}>{n} ★</SelectItem>)}</SelectContent>
                </Select>
              )} />
            </div>
            <div className="space-y-1 sm:col-span-4"><Label className="text-xs">Comentario del cliente</Label><Textarea rows={2} {...register("comentario_cliente")} /></div>
            {comentario.trim() && (
              <div className="space-y-1 sm:col-span-4">
                <Label className="text-xs">Temas del comentario {temasManual ? "(corregidos a mano)" : "(automáticos)"}</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {opcionesTemas.map((t) => {
                    const activo = temas.includes(t);
                    return <button key={t} type="button" aria-pressed={activo} onClick={() => setTemasManual(activo ? temas.filter((x) => x !== t) : [...temas, t])}
                      className={`rounded-full border px-2.5 py-0.5 text-xs ${activo ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"}`}>{t}</button>;
                  })}
                  {temasManual && <Button type="button" size="sm" variant="ghost" onClick={() => setTemasManual(null)}>Usar automáticos</Button>}
                </div>
              </div>
            )}
            <Controller control={control} name="cancelado" render={({ field }) => (
              <div className="flex items-center gap-2 sm:col-span-4"><Switch checked={field.value} onCheckedChange={field.onChange} /><Label>Pedido cancelado</Label></div>
            )} />
            {cancelado && <div className="space-y-1 sm:col-span-2"><Label className="text-xs">Motivo de cancelación (del sistema)</Label><Input {...register("motivo_cancelacion")} />{err("motivo_cancelacion")}</div>}
            {cancelado && <div className="space-y-1 sm:col-span-2"><Label className="text-xs">Motivo (catálogo propio)</Label>
              <Controller control={control} name="motivo_cancelacion_catalogo" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={SIN}>Sin clasificar</SelectItem>{motivos("cancelacion", field.value).map((m) => <SelectItem key={m.id} value={m.nombre}>{m.nombre}</SelectItem>)}</SelectContent>
                </Select>
              )} />
            </div>}
            <Controller control={control} name="es_prueba" render={({ field }) => (
              <div className="flex items-start gap-2 sm:col-span-4">
                <Checkbox id="pedido-prueba" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} className="mt-0.5" />
                <Label htmlFor="pedido-prueba" className="font-normal"><span className="font-medium">Pedido de prueba</span><span className="block text-xs text-muted-foreground">No entra en ningún cálculo (resumen, score, feedback, reunión ni stock); en Feedback se ve tachado.</span></Label>
              </div>
            )} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar}>Cancelar</Button>
            <Button type="submit" disabled={guardar.isPending || (!!pedidoId && !existente)}>{guardar.isPending ? "Guardando…" : "Guardar pedido"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
