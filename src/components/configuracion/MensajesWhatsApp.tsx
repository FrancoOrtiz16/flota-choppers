import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, MessageCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PLANTILLAS, VARIABLES_EMPRESA, armarMensaje, useConfigWhatsApp, variablesDesconocidas, type AjustesWhatsApp } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

const traducirError = (msg: string) =>
  msg.includes("row-level security") ? "Solo Administración puede cambiar los mensajes."
  : msg.includes("texto_check") ? "El mensaje debe tener entre 5 y 2000 caracteres."
  : msg.includes("empresa_check") ? "Escribe el nombre de la empresa."
  : "No se pudo guardar. Revisa los datos e intenta de nuevo.";

export function MensajesWhatsApp() {
  const { esAdmin } = useAuth();
  const { data: config, isLoading } = useConfigWhatsApp();
  if (isLoading || !config) return <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-40" />)}</div>;
  return (
    <div className="max-w-4xl space-y-5">
      <p className="text-sm text-muted-foreground">
        Estos son los mensajes que se preparan al pulsar un botón de WhatsApp. Antes de enviarlo, la web muestra el mensaje para ajustarlo y pregunta si abrir <b>WhatsApp App</b> o <b>WhatsApp Web</b>.
        Escribe las variables entre llaves, por ejemplo <code className="rounded bg-muted px-1">{"{nombre}"}</code>.
      </p>
      {!esAdmin && <p className="rounded-lg bg-muted p-3 text-sm">Solo Administración puede cambiar estos mensajes.</p>}
      <DatosEmpresa ajustes={config.ajustes} editable={esAdmin} />
      {PLANTILLAS.map((p) => (
        <EditorPlantilla key={p.clave} clave={p.clave} texto={config.plantillas[p.clave] ?? ""} ajustes={config.ajustes} editable={esAdmin} />
      ))}
    </div>
  );
}

function DatosEmpresa({ ajustes, editable }: { ajustes: AjustesWhatsApp; editable: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(ajustes);
  const guardar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("whatsapp_ajustes").update({ empresa: form.empresa.trim(), firma: form.firma.trim() }).eq("id", 1);
      if (error) throw new Error(traducirError(error.message));
    },
    onSuccess: () => { toast.success("Datos de la empresa guardados"); qc.invalidateQueries({ queryKey: ["whatsapp"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const cambiado = form.empresa !== ajustes.empresa || form.firma !== ajustes.firma;
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h3 className="font-semibold">Datos de la empresa</h3>
        <p className="text-sm text-muted-foreground">Se usan en todos los mensajes con <code className="rounded bg-muted px-1">{"{empresa}"}</code> y <code className="rounded bg-muted px-1">{"{firma}"}</code>.</p>
      </div>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
        <div className="space-y-1"><Label htmlFor="wa-empresa">Nombre de la empresa</Label><Input id="wa-empresa" value={form.empresa} disabled={!editable} onChange={(e) => setForm({ ...form, empresa: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="wa-firma">Firma (al final de los mensajes)</Label><Textarea id="wa-firma" rows={2} value={form.firma} disabled={!editable} placeholder="Ej.: Equipo de Soporte Choppi · 0414-0000000" onChange={(e) => setForm({ ...form, firma: e.target.value })} /></div>
        {editable && <div className="sm:col-span-2"><Button type="submit" disabled={!cambiado || guardar.isPending || form.empresa.trim().length < 2}>{guardar.isPending ? "Guardando…" : "Guardar"}</Button></div>}
      </form>
    </Card>
  );
}

function EditorPlantilla({ clave, texto, ajustes, editable }: { clave: (typeof PLANTILLAS)[number]["clave"]; texto: string; ajustes: AjustesWhatsApp; editable: boolean }) {
  const qc = useQueryClient();
  const def = PLANTILLAS.find((p) => p.clave === clave)!;
  const [valor, setValor] = useState(texto);
  const area = useRef<HTMLTextAreaElement>(null);
  const guardar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("whatsapp_plantillas").update({ texto: valor.trim() }).eq("clave", clave);
      if (error) throw new Error(traducirError(error.message));
    },
    onSuccess: () => { toast.success(`Mensaje «${def.titulo}» guardado`); qc.invalidateQueries({ queryKey: ["whatsapp"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const desconocidas = variablesDesconocidas(valor, clave);
  const variables = [...Object.keys(def.variables), ...VARIABLES_EMPRESA];

  // Inserta la variable donde está el cursor.
  const insertar = (v: string) => {
    const el = area.current;
    const marca = `{${v}}`;
    if (!el) { setValor(valor + marca); return; }
    const [a, b] = [el.selectionStart, el.selectionEnd];
    setValor(valor.slice(0, a) + marca + valor.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + marca.length, a + marca.length); });
  };

  return (
    <Card className="space-y-3 p-5">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><MessageCircle className="h-4 w-4 text-state-activo" />{def.titulo}</h3>
        <p className="text-sm text-muted-foreground">Se usa en: {def.donde}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <Textarea ref={area} rows={8} value={valor} disabled={!editable} onChange={(e) => setValor(e.target.value)} aria-label={`Mensaje: ${def.titulo}`} />
          {editable && (
            <div className="flex flex-wrap gap-1">
              {variables.map((v) => <Button key={v} type="button" size="sm" variant="outline" className="h-7 px-2 font-mono text-xs" onClick={() => insertar(v)}>{`{${v}}`}</Button>)}
            </div>
          )}
          {desconocidas.length > 0 && (
            <p className="flex items-center gap-1 text-sm text-state-error"><AlertTriangle className="h-4 w-4" />Variables que este mensaje no reconoce: {desconocidas.map((v) => `{${v}}`).join(", ")}</p>
          )}
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Vista previa (con datos de ejemplo)</p>
          <div className="whitespace-pre-wrap rounded-lg border bg-muted/50 p-3 text-sm">{armarMensaje(valor, def.variables, ajustes) || "—"}</div>
        </div>
      </div>
      {editable && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={valor === texto || guardar.isPending || valor.trim().length < 5} onClick={() => guardar.mutate()}>{guardar.isPending ? "Guardando…" : "Guardar"}</Button>
          {valor !== texto && <Button variant="ghost" onClick={() => setValor(texto)}>Descartar cambios</Button>}
        </div>
      )}
    </Card>
  );
}
