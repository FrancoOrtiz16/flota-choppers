import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { NIVELES, TEXTOS_CASO, casoVacio, type BotCaso } from "@/lib/bot-casos";
import { useTiposIncidencia } from "@/lib/incidencias";
import { ListaEditable } from "@/components/bot/ListaEditable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const NINGUNO = "__ninguno";

// Edita un caso (o crea uno nuevo si `caso` es null). El id es la clave que usa el bot: se fija al crearlo.
export function EditorCaso({ abierto, caso, existentes, onClose }: {
  abierto: boolean; caso: BotCaso | null; existentes: BotCaso[]; onClose: () => void;
}) {
  const qc = useQueryClient();
  const nuevo = !caso;
  const [form, setForm] = useState<BotCaso>(casoVacio());
  const { data: tipos } = useTiposIncidencia();
  // Se carga al abrir; una recarga de la lista (p. ej. al volver a la pestaña) no pisa lo que se está editando.
  const abiertoCon = abierto ? (caso?.id ?? "__nuevo") : null;
  useEffect(() => {
    if (!abiertoCon) return;
    const max = Math.max(0, ...existentes.map((c) => c.orden ?? 0));
    setForm(caso ? { ...caso } : { ...casoVacio(), orden: max + 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abiertoCon]);

  const set = <K extends keyof BotCaso>(k: K, v: BotCaso[K]) => setForm((f) => ({ ...f, [k]: v }));
  const idLimpio = form.id.trim();
  const idRepetido = nuevo && existentes.some((c) => c.id === idLimpio);
  const tipoDesconocido = !!form.tipo_flota && !!tipos && !tipos.some((t) => t.nombre === form.tipo_flota);

  const guardar = useMutation({
    mutationFn: async () => {
      if (!idLimpio) throw new Error("Escribe el id del caso.");
      if (idRepetido) throw new Error(`Ya existe un caso con id «${idLimpio}».`);
      const { updated_at: _u, ...datos } = form;
      const fila = { ...datos, id: idLimpio, ejemplos: limpiar(form.ejemplos), escalera_fijo: limpiar(form.escalera_fijo), escalera_regular: limpiar(form.escalera_regular) };
      const { error } = nuevo
        ? await supabase.from("bot_casos").insert(fila)
        : await supabase.from("bot_casos").update(fila).eq("id", caso.id);
      if (error) throw new Error(error.message.includes("row-level security") ? "No tienes permiso para editar casos del bot." : `No se pudo guardar el caso: ${error.message}`);
    },
    onSuccess: () => {
      toast.success(nuevo ? `Caso ${idLimpio} creado` : `Caso ${idLimpio} guardado`);
      qc.invalidateQueries({ queryKey: ["bot_casos"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Sheet open={abierto} onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{nuevo ? "Nuevo caso" : `Caso ${caso.id}`}</SheetTitle>
          <SheetDescription>Los textos van en formato de Slack: *negrita*, _cursiva_. Los cambios los toma el bot en su próxima lectura.</SheetDescription>
        </SheetHeader>
        <form className="mt-4 grid gap-4" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-[8rem_6rem_1fr]">
            <div className="space-y-1">
              <Label htmlFor="caso-id">Id</Label>
              <Input id="caso-id" value={form.id} disabled={!nuevo} onChange={(e) => set("id", e.target.value)} placeholder="21, A…" aria-invalid={idRepetido} />
              {idRepetido && <p className="text-xs text-state-error">Ese id ya existe.</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="caso-orden">Orden</Label>
              <Input id="caso-orden" type="number" step={1} value={form.orden ?? ""} onChange={(e) => set("orden", e.target.value === "" ? null : Math.trunc(Number(e.target.value)))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="caso-titulo">Título</Label>
              <Input id="caso-titulo" value={form.titulo ?? ""} onChange={(e) => set("titulo", e.target.value)} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="caso-seccion">Sección</Label>
              <Input id="caso-seccion" list="bot-secciones" value={form.seccion ?? ""} onChange={(e) => set("seccion", e.target.value)} />
              <datalist id="bot-secciones">{[...new Set(existentes.map((c) => c.seccion).filter(Boolean))].map((s) => <option key={s} value={s!} />)}</datalist>
            </div>
            <div className="space-y-1">
              <Label htmlFor="caso-aplica">Aplica a</Label>
              <Input id="caso-aplica" list="bot-aplica" value={form.aplica_a ?? ""} onChange={(e) => set("aplica_a", e.target.value)} placeholder="Todos, Fijos en turno, Regulares…" />
              <datalist id="bot-aplica">{[...new Set(["Todos", "Fijos en turno", "Regulares", ...existentes.map((c) => c.aplica_a ?? "")].filter(Boolean))].map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div className="space-y-1">
              <Label>Nivel</Label>
              <Select value={form.nivel == null ? NINGUNO : String(form.nivel)} onValueChange={(v) => set("nivel", v === NINGUNO ? null : Number(v))}>
                <SelectTrigger aria-label="Nivel"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value={NINGUNO}>Sin nivel</SelectItem>{Object.entries(NIVELES).map(([n, t]) => <SelectItem key={n} value={n}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Tipo de incidencia del panel</Label>
              <Select value={form.tipo_flota || NINGUNO} onValueChange={(v) => set("tipo_flota", v === NINGUNO ? null : v)}>
                <SelectTrigger aria-label="Tipo de incidencia del panel"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NINGUNO}>Ninguno</SelectItem>
                  {tipoDesconocido && <SelectItem value={form.tipo_flota!}>{form.tipo_flota} (no existe)</SelectItem>}
                  {(tipos ?? []).map((t) => <SelectItem key={t.id} value={t.nombre}>{t.nombre}{t.activo ? "" : " (inactivo)"}</SelectItem>)}
                </SelectContent>
              </Select>
              {tipoDesconocido && <p className="text-xs text-state-error">No hay ningún tipo de incidencia con ese nombre exacto.</p>}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={form.activo} onCheckedChange={(v) => set("activo", v)} />Activo: el bot lo usa para responder</label>

          <ListaEditable id="caso-ejemplos" etiqueta="Ejemplos" ayuda="Frases con que el equipo describe la situación. El bot las usa para reconocer el caso." valores={form.ejemplos} onChange={(v) => set("ejemplos", v)} />

          {TEXTOS_CASO.map(({ campo, etiqueta }) => (
            <div key={campo} className="space-y-1">
              <Label htmlFor={`caso-${campo}`}>{etiqueta}</Label>
              <Textarea id={`caso-${campo}`} className="min-h-20 font-mono text-sm" value={form[campo] ?? ""} onChange={(e) => set(campo, e.target.value)} />
            </div>
          ))}

          <ListaEditable id="caso-esc-fijo" etiqueta="Escalera Fijo" valores={form.escalera_fijo} onChange={(v) => set("escalera_fijo", v)} numerada />
          <ListaEditable id="caso-esc-regular" etiqueta="Escalera Regular" valores={form.escalera_regular} onChange={(v) => set("escalera_regular", v)} numerada />

          <SheetFooter className="sticky bottom-0 gap-2 border-t bg-background py-3">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={guardar.isPending || !idLimpio || idRepetido}>{guardar.isPending ? "Guardando…" : "Guardar"}</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

const limpiar = (l: string[]) => l.map((s) => s.trim()).filter(Boolean);
