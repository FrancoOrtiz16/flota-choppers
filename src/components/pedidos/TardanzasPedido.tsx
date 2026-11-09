import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ImageIcon, Paperclip, ShieldAlert, XCircle } from "lucide-react";
import { IncidenciaForm, type InicialIncidencia } from "@/components/incidencias/IncidenciaForm";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora } from "@/lib/format";
import { nombreEstado, nombreEtapa, useMotivos, useTardanzasPedido, type EstadoJustificacion, type FilaTardanza } from "@/lib/tardanzas";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SIN = "__sin";
const MAX_ADJUNTO = 5 * 1024 * 1024;

const claseEstado: Record<string, string> = {
  pendiente: "border-state-error/40 bg-state-error/10 text-state-error",
  justificado: "border-state-error/30 bg-state-activo/10 text-state-error",
  no_justificado: "border-state-error bg-state-error/15 font-semibold text-state-error",
};

// Chip rojo de una etapa sobre el máximo con su estado (tabla de Feedback y bandeja).
export function ChipTardanza({ etapa, estado, minutos, estimado, onClick }: { etapa: string; estado: string; minutos?: number | null; estimado?: boolean; onClick?: () => void }) {
  const Icono = estado === "justificado" ? CheckCircle2 : estado === "no_justificado" ? XCircle : AlertTriangle;
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick?.(); }} title={`${nombreEtapa(etapa)} sobre el máximo: ${nombreEstado(estado).toLowerCase()}. Toca para editar.`}
      className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs", claseEstado[estado] ?? claseEstado["pendiente"])}>
      <Icono className="size-3 shrink-0" />{nombreEtapa(etapa)}{minutos != null && ` ${Number(minutos).toLocaleString("es-VE", { maximumFractionDigits: 1 })} min`}{estimado && " (est.)"} · {nombreEstado(estado)}
    </button>
  );
}

// Sección «Tardanzas» del diálogo Editar pedido: cada etapa sobre el máximo con motivo, detalle, adjunto y estado.
export function TardanzasPedido({ pedidoId, etapaFoco }: { pedidoId: string; etapaFoco?: string | null | undefined }) {
  const { data: tardanzas, isLoading } = useTardanzasPedido(pedidoId);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (etapaFoco && tardanzas?.length) ref.current?.querySelector(`[data-etapa="${etapaFoco}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [etapaFoco, tardanzas]);
  if (isLoading || !tardanzas?.length) return null;
  return (
    <div ref={ref} className="space-y-3">
      <div>
        <h3 className="flex items-center gap-2 font-semibold text-state-error"><AlertTriangle className="h-4 w-4" />Tardanzas</h3>
        <p className="text-sm text-muted-foreground">Etapas que pasaron el máximo vigente en Configuración. «Justificado» cuenta como dentro del máximo en el Chopper Score; «No justificado» queda como tardanza y se marca para incidencias.</p>
      </div>
      {tardanzas.map((t) => <EditorTardanza key={t.etapa} t={t} resaltar={t.etapa === etapaFoco} />)}
    </div>
  );
}

function EditorTardanza({ t, resaltar }: { t: FilaTardanza; resaltar: boolean }) {
  const qc = useQueryClient();
  const { data: motivos } = useMotivos();
  const [motivo, setMotivo] = useState(t.motivo_id ?? SIN);
  const [detalle, setDetalle] = useState(t.detalle ?? "");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [incidencia, setIncidencia] = useState<InicialIncidencia | null>(null);
  // Tardanza «No justificado»: ¿ya tiene su incidencia?
  const { data: yaRegistrada } = useQuery({
    queryKey: ["incidencias", "justificacion", t.justificacion_id],
    enabled: t.estado === "no_justificado" && !!t.justificacion_id,
    queryFn: async () => {
      const { data, error } = await supabase.from("incidencias").select("id, estado, consecuencia").eq("justificacion_id", t.justificacion_id!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => { setMotivo(t.motivo_id ?? SIN); setDetalle(t.detalle ?? ""); setArchivo(null); }, [t.justificacion_id, t.motivo_id, t.detalle, t.actualizado_at]);
  // Motivos activos que aplican a la etapa; el ya elegido se muestra aunque se haya desactivado.
  const opciones = (motivos ?? []).filter((m) => (m.activo && m.etapas.includes(t.etapa ?? "")) || m.id === t.motivo_id);

  const guardar = useMutation({
    mutationFn: async (estado: EstadoJustificacion) => {
      if (estado === "justificado" && motivo === SIN) throw new Error("Elige el motivo de la demora.");
      let adjunto = t.adjunto_path ?? undefined;
      if (archivo) {
        if (!archivo.type.startsWith("image/")) throw new Error("El adjunto debe ser una imagen.");
        if (archivo.size > MAX_ADJUNTO) throw new Error("La imagen pesa más de 5 MB.");
        const ext = (archivo.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${t.pedido_id}/${t.etapa}-${Date.now()}.${ext}`;
        const { error } = await supabase.storage.from("justificaciones").upload(path, archivo, { contentType: archivo.type });
        if (error) throw new Error("No se pudo subir la imagen.");
        adjunto = path;
      }
      const { error } = await supabase.rpc("guardar_justificacion", {
        _pedido_id: t.pedido_id!, _etapa: t.etapa!, _estado: estado,
        _detalle: detalle, ...(motivo === SIN ? {} : { _motivo_id: motivo }), ...(adjunto ? { _adjunto_path: adjunto } : {}),
      });
      if (error) throw new Error(/Elige|motivo no aplica|no pasa el máximo|permiso/.test(error.message) ? error.message : "No se pudo guardar la justificación.");
    },
    onSuccess: (_, estado) => {
      toast.success(`${nombreEtapa(t.etapa)}: ${nombreEstado(estado).toLowerCase()}`);
      for (const k of ["tardanzas", "pedidos_feedback", "reunion", "orders"]) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const verAdjunto = async () => {
    if (!t.adjunto_path) return;
    const { data, error } = await supabase.storage.from("justificaciones").createSignedUrl(t.adjunto_path, 300);
    if (error || !data) { toast.error("No se pudo abrir la imagen."); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  return (
    <div data-etapa={t.etapa} className={cn("space-y-3 rounded-lg border border-state-error/40 bg-state-error/5 p-3", resaltar && "ring-2 ring-state-error")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-state-error">
          {nombreEtapa(t.etapa)} · {t.minutos} min
          <span className="font-normal"> (máximo {t.maximo} min, +{t.exceso} min)</span>
          {t.estimado && <span className="ml-1 text-xs font-normal text-muted-foreground" title="Sin hora de inicio del picking: la selección se mide desde la llegada al comercio">estimado</span>}
        </p>
        <span className={cn("rounded-full border px-2 py-0.5 text-xs", claseEstado[t.estado ?? "pendiente"])}>
          {nombreEstado(t.estado)}{t.estado === "no_justificado" && " · para incidencias"}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Motivo</Label>
          <Select value={motivo} onValueChange={setMotivo}>
            <SelectTrigger aria-label={`Motivo de la demora en ${nombreEtapa(t.etapa)}`}><SelectValue placeholder="Elegir motivo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={SIN}>Sin motivo</SelectItem>
              {opciones.map((m) => <SelectItem key={m.id} value={m.id}>{m.nombre}{!m.activo && " (inactivo)"}</SelectItem>)}
            </SelectContent>
          </Select>
          {motivo !== SIN && <p className="text-xs text-muted-foreground">{opciones.find((m) => m.id === motivo)?.descripcion}</p>}
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Adjunto (imagen, opcional)</Label>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
              <Paperclip className="size-4" />{archivo ? archivo.name.slice(0, 24) : t.adjunto_path ? "Cambiar imagen" : "Elegir imagen"}
              <input className="sr-only" type="file" accept="image/*" onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            </label>
            {t.adjunto_path && !archivo && <Button type="button" size="sm" variant="ghost" onClick={verAdjunto}><ImageIcon className="mr-1 h-4 w-4" />Ver imagen</Button>}
          </div>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Detalle</Label>
          <Textarea rows={2} maxLength={1000} value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Qué pasó en esta etapa" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant={t.estado === "justificado" ? "default" : "outline"} disabled={guardar.isPending} onClick={() => guardar.mutate("justificado")}><CheckCircle2 className="mr-1 h-4 w-4" />Justificado</Button>
        <Button type="button" size="sm" variant={t.estado === "no_justificado" ? "destructive" : "outline"} disabled={guardar.isPending} onClick={() => guardar.mutate("no_justificado")}><XCircle className="mr-1 h-4 w-4" />No justificado</Button>
        {t.estado === "no_justificado" && t.justificacion_id && (yaRegistrada
          ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><ShieldAlert className="h-3.5 w-3.5" />Incidencia {yaRegistrada.estado?.toLowerCase()}{yaRegistrada.consecuencia ? ` · ${yaRegistrada.consecuencia}` : ""}</span>
          : <Button type="button" size="sm" variant="outline" disabled={!t.chopper_id} title={t.chopper_id ? undefined : "El pedido no tiene chopper"} onClick={() => setIncidencia({
              chopperId: t.chopper_id, pedidoId: t.pedido_id, tipo: "Tardanza no justificada", justificacionId: t.justificacion_id,
              descripcion: `Pedido ${t.codigo_pedido}: ${nombreEtapa(t.etapa)} ${t.minutos} min (máximo ${t.maximo} min, +${t.exceso} min), marcada como no justificada.${detalle.trim() ? ` ${detalle.trim()}` : ""}`,
            })}><ShieldAlert className="mr-1 h-4 w-4" />Crear incidencia</Button>)}
        {t.actualizado_por_nombre && t.actualizado_at && <span className="text-xs text-muted-foreground">{nombreEstado(t.estado)} por {t.actualizado_por_nombre} · {formatFechaHora(t.actualizado_at)}</span>}
      </div>
      <IncidenciaForm inicial={incidencia} onCerrar={() => setIncidencia(null)} />
    </div>
  );
}
