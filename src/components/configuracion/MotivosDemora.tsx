import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { ETAPAS_TARDANZA, useMotivos, type Motivo } from "@/lib/tardanzas";
import { useAjustesOperacion } from "@/lib/cobertura";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

type Borrador = Pick<Motivo, "nombre" | "descripcion" | "activo" | "etapas">;
const NUEVO: Borrador = { nombre: "", descripcion: "", activo: true, etapas: ETAPAS_TARDANZA.map((e) => e.key) };

const traducir = (msg: string) =>
  msg.includes("motivos_demora_nombre_key") ? "Ya existe un motivo con ese nombre."
  : msg.includes("row-level security") ? "Solo Administración puede editar los motivos."
  : msg.includes("etapas") ? "Marca al menos una etapa."
  : "No se pudo guardar el motivo.";

// Catálogo de motivos para justificar tardanzas. No se borran: un motivo inactivo deja de ofrecerse,
// pero las justificaciones que ya lo usan lo conservan.
export function MotivosDemora() {
  const { esAdmin } = useAuth();
  const qc = useQueryClient();
  const { data: motivos, error } = useMotivos();
  const guardar = useMutation({
    mutationFn: async ({ id, valores }: { id: string | null; valores: Borrador }) => {
      const fila = { ...valores, nombre: valores.nombre.trim(), descripcion: valores.descripcion.trim() };
      if (!fila.nombre) throw new Error("Escribe el nombre del motivo.");
      if (!fila.etapas.length) throw new Error("Marca al menos una etapa.");
      const { error } = id
        ? await supabase.from("motivos_demora").update(fila).eq("id", id)
        : await supabase.from("motivos_demora").insert({ ...fila, orden: 50 });
      if (error) throw new Error(traducir(error.message));
    },
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ["motivos_demora"] }); toast.success(v.id ? "Motivo guardado" : "Motivo agregado"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Motivos de demora</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Motivos para justificar una etapa que pasó el máximo (en «Editar pedido» o en Feedback). Cada motivo se ofrece solo en las etapas marcadas.
          Desactívalo en lugar de borrarlo: las justificaciones que ya lo usan lo conservan.
        </p>
      </div>
      <JustificarDesde />
      {error && <p role="alert" className="text-destructive">No se pudieron cargar los motivos.</p>}
      <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-muted">
            <tr>{["Nombre", "Descripción", ...ETAPAS_TARDANZA.map((e) => e.nombre), "Activo", ""].map((c, i) => <th key={i} className="p-3">{c}</th>)}</tr>
          </thead>
          <tbody>
            {motivos?.map((m) => <FilaMotivo key={m.id} motivo={m} editable={esAdmin} guardando={guardar.isPending} onGuardar={(valores) => guardar.mutate({ id: m.id, valores })} />)}
            {esAdmin && <FilaMotivo key={`nuevo-${motivos?.length ?? 0}`} editable guardando={guardar.isPending} onGuardar={(valores) => guardar.mutate({ id: null, valores })} />}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Fecha desde la que se piden justificaciones: las tardanzas de pedidos entregados antes no quedan pendientes.
function JustificarDesde() {
  const { esAdmin } = useAuth();
  const qc = useQueryClient();
  const { data } = useAjustesOperacion();
  const [desde, setDesde] = useState("");
  useEffect(() => { if (data?.justificar_desde) setDesde(data.justificar_desde); }, [data?.justificar_desde]);
  const guardar = useMutation({
    mutationFn: async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) throw new Error("Elige una fecha.");
      const { error } = await supabase.from("ajustes_operacion").update({ justificar_desde: desde }).eq("id", true);
      if (error) throw new Error(error.message.includes("row-level security") ? "Solo Administración puede cambiar la fecha." : "No se pudo guardar la fecha.");
    },
    onSuccess: () => { for (const k of ["ajustes_operacion", "tardanzas", "pedidos_feedback", "reunion"]) qc.invalidateQueries({ queryKey: [k] }); toast.success("Fecha guardada"); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <form className="flex flex-wrap items-end gap-3 rounded-xl border bg-card shadow-card p-4" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
      <label className="text-sm font-medium">Justificar tardanzas desde<Input aria-label="Justificar tardanzas desde" className="mt-1 w-44" type="date" required value={desde} disabled={!esAdmin} onChange={(e) => setDesde(e.target.value)} /></label>
      <p className="max-w-xl pb-2 text-sm text-muted-foreground">Las etapas sobre el máximo de los pedidos entregados antes de esta fecha no quedan pendientes ni salen en «Pendientes por justificar» ni en la Reunión. El Score y los promedios no cambian.</p>
      {esAdmin && <Button type="submit" variant="outline" disabled={guardar.isPending || desde === data?.justificar_desde}>Guardar</Button>}
    </form>
  );
}

function FilaMotivo({ motivo, editable, guardando, onGuardar }: { motivo?: Motivo; editable: boolean; guardando: boolean; onGuardar: (v: Borrador) => void }) {
  const inicial = motivo ? { nombre: motivo.nombre, descripcion: motivo.descripcion, activo: motivo.activo, etapas: motivo.etapas } : NUEVO;
  const [v, setV] = useState<Borrador>(inicial);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setV(inicial), [motivo?.nombre, motivo?.descripcion, motivo?.activo, motivo?.etapas.join()]);
  const cambiado = JSON.stringify(v) !== JSON.stringify(inicial);
  const etiqueta = motivo?.nombre ?? "nuevo motivo";
  return (
    <tr className={`border-t align-top ${motivo && !v.activo ? "text-muted-foreground" : ""}`}>
      <td className="p-2"><Input aria-label={`Nombre de ${etiqueta}`} value={v.nombre} placeholder={motivo ? "" : "Nuevo motivo"} maxLength={80} disabled={!editable} onChange={(e) => setV({ ...v, nombre: e.target.value })} />{motivo?.clave === "cola_mismo_cliente" && <p className="mt-1 text-xs text-muted-foreground">Automático: lo pone la base en la llegada de los pedidos en cola cuando el retraso fue solo por la espera. Déjalo activo y con la etapa Llegada.</p>}</td>
      <td className="p-2"><Input aria-label={`Descripción de ${etiqueta}`} value={v.descripcion} maxLength={300} disabled={!editable} onChange={(e) => setV({ ...v, descripcion: e.target.value })} /></td>
      {ETAPAS_TARDANZA.map((e) => (
        <td key={e.key} className="p-2 text-center">
          <Checkbox aria-label={`${etiqueta} aplica a ${e.nombre}`} checked={v.etapas.includes(e.key)} disabled={!editable}
            onCheckedChange={(c) => setV({ ...v, etapas: c === true ? ETAPAS_TARDANZA.map((x) => x.key).filter((k) => k === e.key || v.etapas.includes(k)) : v.etapas.filter((k) => k !== e.key) })} />
        </td>
      ))}
      <td className="p-2"><Switch aria-label={`${etiqueta} activo`} checked={v.activo} disabled={!editable} onCheckedChange={(activo) => setV({ ...v, activo })} /></td>
      <td className="p-2 text-right">
        {editable && (motivo
          ? <Button size="sm" variant="outline" disabled={!cambiado || guardando} onClick={() => onGuardar(v)}>Guardar</Button>
          : <Button size="sm" disabled={!v.nombre.trim() || guardando} onClick={() => onGuardar(v)}><Plus className="mr-1 h-4 w-4" />Agregar</Button>)}
      </td>
    </tr>
  );
}
