import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, ExternalLink, FileText, Link2, MessageCircle, RefreshCw, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { ETAPA_APROBADO, documentosFaltantes, type Candidato, type Documento } from "@/lib/reclutamiento";
import { formatFechaHora } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const BUCKET = "documentos-choppers";

// Documentos del candidato: los de la hoja (enlace de Drive) y los que entregó por su enlace (PDF privado).
// A un aprobado se le muestra su enlace individual para que suba lo que falta.
export function DocumentosCandidato({ c, esAdmin, onCambio }: { c: Candidato; esAdmin: boolean; onCambio: (documentos: Documento[]) => void }) {
  const qc = useQueryClient();
  const faltan = documentosFaltantes(c.documentos);

  const quitar = useMutation({
    mutationFn: async (d: Documento) => {
      const { error } = await supabase.from("candidato_documentos").delete().eq("candidato_id", c.id).eq("ruta", d.ruta!);
      if (error) throw error;
      await supabase.storage.from(BUCKET).remove([d.ruta!]);
    },
    onSuccess: (_r, d) => {
      toast.success(`${d.nombre}: rechazado. El candidato puede volver a subirlo con su enlace.`);
      onCambio(c.documentos.filter((x) => x.ruta !== d.ruta));
      qc.invalidateQueries({ queryKey: ["reclutamiento"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo rechazar el documento."),
  });

  async function abrir(d: Documento) {
    // La ventana se abre antes de pedir el enlace firmado para que el navegador no la bloquee.
    const ventana = window.open("", "_blank");
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(d.ruta!, 300);
    if (error || !data) { ventana?.close(); toast.error("No se pudo abrir el documento."); return; }
    if (ventana) ventana.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  }

  return (
    <section className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">Documentos</h3>
      {faltan.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-state-error">Faltan {faltan.length}:</span>
          {faltan.map((f) => <Badge key={f} variant="outline" className="border-state-error/30 font-normal text-state-error">{f}</Badge>)}
        </div>
      )}
      {!c.documentos.length ? <p className="text-sm text-muted-foreground">{c.origen === "excel" ? "La hoja no trae documentos para este candidato." : "Postulación básica sin documentos adjuntos."}</p> : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {c.documentos.map((d) => d.ruta ? (
            <li key={d.ruta} className="flex items-center gap-1 rounded-lg border p-2 text-sm">
              <button type="button" onClick={() => abrir(d)} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-primary" title={d.fecha ? `Entregado por el enlace · ${formatFechaHora(d.fecha)}` : undefined}>
                <FileText className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{d.nombre}</span>
                <Badge variant="outline" className="shrink-0 text-[10px]">Enlace</Badge><ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </button>
              {esAdmin && (
                <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 text-muted-foreground hover:text-state-error" title="Rechazar (el candidato lo vuelve a subir)" disabled={quitar.isPending}
                  onClick={() => { if (confirm(`¿Rechazar «${d.nombre}»? Se borra el archivo y el candidato tendrá que subirlo de nuevo.`)) quitar.mutate(d); }}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </li>
          ) : (
            <li key={d.url}><a href={d.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg border p-2 text-sm hover:border-primary hover:text-primary">
              <FileText className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{d.nombre}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a></li>
          ))}
        </ul>
      )}
      {esAdmin && c.etapa === ETAPA_APROBADO && <EnlaceEntrega c={c} faltan={faltan} />}
    </section>
  );
}

function EnlaceEntrega({ c, faltan }: { c: Candidato; faltan: string[] }) {
  const qc = useQueryClient();
  const enviarWhatsApp = useEnviarWhatsApp();
  const [confirmar, setConfirmar] = useState(false);
  const clave = ["reclutamiento", "token-entrega", c.id];
  const { data: token } = useQuery({
    queryKey: clave,
    queryFn: async () => {
      const { data, error } = await supabase.from("candidatos").select("token_entrega").eq("id", c.id).single();
      if (error) throw error;
      return data.token_entrega;
    },
  });
  const enlace = token ? `${window.location.origin}/entrega/${token}` : "";

  // Cambiar el enlace invalida el anterior (por si se compartió con quien no debía).
  const cambiar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("candidatos").update({ token_entrega: crypto.randomUUID() }).eq("id", c.id).select("token_entrega").single();
      if (error) throw error;
      return data.token_entrega;
    },
    onSuccess: (nuevo) => { qc.setQueryData(clave, nuevo); setConfirmar(false); toast.success("Enlace nuevo creado. El anterior ya no funciona."); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo cambiar el enlace."),
  });

  async function copiar() {
    try { await navigator.clipboard.writeText(enlace); toast.success("Enlace copiado."); } catch { toast.error("No se pudo copiar; selecciónalo y cópialo a mano."); }
  }

  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
      <p className="flex items-center gap-2 text-sm font-medium"><Link2 className="h-4 w-4 text-primary" />Enlace para entregar documentos</p>
      <p className="text-xs text-muted-foreground">Es personal de este candidato y funciona mientras esté en «{ETAPA_APROBADO}». Puede subir PDF o fotos (cada foto se guarda como un PDF aparte) y aparecen aquí al instante.</p>
      <div className="flex min-w-0 gap-2">
        <Input readOnly value={enlace} placeholder="Cargando…" className="h-8 min-w-0 flex-1 text-xs" onFocus={(e) => e.target.select()} />
        <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={!enlace} onClick={copiar}><Copy className="mr-1 h-3.5 w-3.5" />Copiar</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {c.telefono && (
          <Button type="button" size="sm" variant="outline" disabled={!enlace}
            onClick={() => enviarWhatsApp({ telefono: c.telefono, destinatario: c.nombre, plantilla: "entrega_documentos", variables: { nombre: c.nombre, faltan: faltan.join(", ") || "ninguno", enlace } })}>
            <MessageCircle className="mr-1 h-3.5 w-3.5" />Enviar por WhatsApp
          </Button>
        )}
        {confirmar ? <>
          <Button type="button" size="sm" variant="destructive" disabled={cambiar.isPending} onClick={() => cambiar.mutate()}>{cambiar.isPending ? "Cambiando…" : "Sí, crear uno nuevo"}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmar(false)}>Cancelar</Button>
        </> : <Button type="button" size="sm" variant="ghost" disabled={!enlace} onClick={() => setConfirmar(true)}><RefreshCw className="mr-1 h-3.5 w-3.5" />Cambiar enlace</Button>}
      </div>
    </div>
  );
}
