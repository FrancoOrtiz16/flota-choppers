import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { estandarVigente, useEstandares, type Estandar } from "@/lib/feedback";
import { isoToday } from "@/lib/operaciones";
import { formatFecha } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const CAMPOS = [
  { meta: "meta_llegada_min", max: "max_llegada_min", nombre: "Llegada al comercio", unidad: "min" },
  { meta: "meta_caja_min", max: "max_caja_min", nombre: "Caja", unidad: "min" },
  { meta: "meta_min_por_producto", max: "max_min_por_producto", nombre: "Selección", unidad: "min por producto" },
] as const;
type Valores = Omit<Estandar, "id" | "created_at" | "updated_at">;

function traducir(msg: string) {
  if (msg.includes("row-level security")) return "Solo administración puede cambiar los estándares.";
  if (msg.includes("estandares_meta_max")) return "La meta no puede ser mayor que el máximo.";
  if (msg.includes("vigente_desde")) return "Ya hay estándares con esa fecha de vigencia.";
  return "No se pudo guardar. Revisa los valores.";
}

// Estándares del feedback (resumen por chopper, generador y CSV) con fecha de vigencia: un período se evalúa con
// la vigencia más reciente que no sea posterior a su último día. Cambiar una meta no reescribe semanas anteriores.
export function EstandaresVigencia() {
  const qc = useQueryClient();
  const { data, error } = useEstandares();
  const vigente = estandarVigente(data, isoToday());
  const guardar = useMutation({
    mutationFn: async (v: { id: string | undefined; valores: Valores }) => {
      const { error } = v.id
        ? await supabase.from("estandares_tiempo").update(v.valores).eq("id", v.id)
        : await supabase.from("estandares_tiempo").insert(v.valores);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["estandares_tiempo"] }); toast.success("Estándares guardados"); },
    onError: (e: Error) => toast.error(traducir(e.message)),
  });
  const borrar = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("estandares_tiempo").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["estandares_tiempo"] }); toast.success("Vigencia eliminada"); },
    onError: (e: Error) => toast.error(traducir(e.message)),
  });
  const leer = (form: HTMLFormElement): Valores => {
    const f = new FormData(form);
    const num = (k: string) => Number(f.get(k));
    return {
      vigente_desde: String(f.get("vigente_desde")),
      meta_llegada_min: num("meta_llegada_min"), max_llegada_min: num("max_llegada_min"),
      meta_caja_min: num("meta_caja_min"), max_caja_min: num("max_caja_min"),
      meta_min_por_producto: num("meta_min_por_producto"), max_min_por_producto: num("max_min_por_producto"),
      nota_llegada_carro: String(f.get("nota_llegada_carro") ?? "").trim(),
    };
  };
  const formulario = (e: Estandar | null, nuevo: boolean) => (
    <form
      key={nuevo ? `nuevo-${vigente?.id ?? ""}` : e!.id}
      className="space-y-3 rounded-xl border bg-card shadow-card p-4"
      onSubmit={(ev) => { ev.preventDefault(); guardar.mutate({ id: nuevo ? undefined : e!.id, valores: leer(ev.currentTarget) }); }}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="text-xs text-muted-foreground">Vigente desde
          <Input name="vigente_desde" type="date" required defaultValue={nuevo ? isoToday() : e!.vigente_desde} className="w-44" />
        </label>
        {!nuevo && e!.id === vigente?.id && <Badge>Vigente hoy</Badge>}
        {!nuevo && e!.vigente_desde > isoToday() && <Badge variant="outline">Programado</Badge>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {CAMPOS.map((c) => (
          <fieldset key={c.meta} className="space-y-1">
            <legend className="text-sm font-medium">{c.nombre} <span className="font-normal text-muted-foreground">({c.unidad})</span></legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-muted-foreground">Meta<Input name={c.meta} type="number" min="0.01" step="0.01" required defaultValue={e?.[c.meta] ?? ""} /></label>
              <label className="text-xs text-muted-foreground">Máximo<Input name={c.max} type="number" min="0.01" step="0.01" required defaultValue={e?.[c.max] ?? ""} /></label>
            </div>
          </fieldset>
        ))}
      </div>
      <label className="block text-xs text-muted-foreground">Nota para choppers en carro (llegada al comercio)
        <Input name="nota_llegada_carro" defaultValue={e?.nota_llegada_carro ?? "En carro es normal estar algo sobre la meta."} />
      </label>
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={guardar.isPending}>{nuevo ? "Crear vigencia" : "Guardar"}</Button>
        {!nuevo && <Button size="sm" type="button" variant="outline" disabled={borrar.isPending || (data?.length ?? 0) <= 1} onClick={() => borrar.mutate(e!.id)}><Trash2 />Eliminar</Button>}
      </div>
    </form>
  );
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-lg font-bold">Estándares del feedback</h3>
        <p className="text-sm text-muted-foreground">
          Los usan el resumen por chopper, el generador de feedback, el CSV del reporte y los colores del perfil del chopper.
          La entrega se compara con lo esperado según la distancia (abajo). Cada semana se evalúa con la vigencia más reciente que no sea posterior a su último día;
          para cambiar una meta desde una fecha, crea una vigencia nueva en lugar de editar la anterior.
        </p>
      </div>
      {error && <p role="alert" className="text-destructive">No se pudieron cargar los estándares.</p>}
      {data?.map((e) => formulario(e, false))}
      <details className="rounded-xl border p-4">
        <summary className="cursor-pointer text-sm font-semibold">Nueva vigencia{vigente ? ` (parte de los valores vigentes desde ${formatFecha(vigente.vigente_desde)})` : ""}</summary>
        <div className="mt-3">{formulario(vigente, true)}</div>
      </details>
    </section>
  );
}
