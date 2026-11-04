import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, CircleAlert, FileText, FileUp, Loader2, X } from "lucide-react";
import { ThemeToggle } from "@/lib/theme";
import { obtenerEntregaDocumentos, quitarDocumentoEntrega, subirDocumentoEntrega } from "@/lib/entrega-documentos.functions";
import { ARCHIVOS_MAX_POR_DOCUMENTO, PDF_MAX_BYTES } from "@/lib/reclutamiento-campos";
import { formatFechaHora } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Página pública: el candidato aprobado entra con su enlace individual y sube los documentos que faltan.
export const Route = createFileRoute("/entrega/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Entrega de documentos — Choppi" },
      { name: "description", content: "Sube los documentos que faltan para completar tu registro como chopper." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: EntregaDocumentos,
});

const MB = (n: number) => `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
const esPdf = (a: File) => a.type === "application/pdf" || a.name.toLowerCase().endsWith(".pdf");

const aBase64 = (blob: Blob) =>
  new Promise<string>((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result).split(",")[1] ?? "");
    lector.onerror = () => mal(new Error("No se pudo leer el archivo."));
    lector.readAsDataURL(blob);
  });

function EntregaDocumentos() {
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const obtener = useServerFn(obtenerEntregaDocumentos);
  const subirFn = useServerFn(subirDocumentoEntrega);
  const quitarFn = useServerFn(quitarDocumentoEntrega);
  const [subiendo, setSubiendo] = useState<{ tipo: string; texto: string } | null>(null);
  const consulta = useQuery({ queryKey: ["entrega", token], queryFn: () => obtener({ data: { token } }), retry: false });
  const recargar = () => qc.invalidateQueries({ queryKey: ["entrega", token] });

  // Cada archivo elegido se guarda por separado: un PDF tal cual y cada foto como su propio PDF.
  const subir = useMutation({
    mutationFn: async ({ tipo, nombre, archivos, libres }: { tipo: string; nombre: string; archivos: File[]; libres: number }) => {
      if (archivos.some((a) => !esPdf(a) && a.type && !a.type.startsWith("image/"))) throw new Error("Solo se aceptan archivos PDF o fotos.");
      if (archivos.length > libres) throw new Error(`Puedes subir ${libres} archivo${libres === 1 ? "" : "s"} más para ${nombre} (máximo ${ARCHIVOS_MAX_POR_DOCUMENTO}).`);
      let subidos = 0;
      for (const [i, a] of archivos.entries()) {
        setSubiendo({ tipo, texto: archivos.length > 1 ? `Subiendo ${i + 1} de ${archivos.length}…` : "Subiendo…" });
        try {
          const pdf = esPdf(a) ? a : await (await import("@/lib/imagenes-pdf")).imagenAPdf(a, nombre);
          if (pdf.size > PDF_MAX_BYTES) throw new Error(`pesa ${MB(pdf.size)} y el máximo es 10 MB`);
          await subirFn({ data: { token, tipo, origen: esPdf(a) ? "pdf" : "imagen", archivo: a.name, base64: await aBase64(pdf) } });
          subidos++;
        } catch (e) {
          // Los anteriores ya quedaron guardados: se avisa cuál falló.
          throw new Error(`«${a.name}»: ${e instanceof Error ? e.message : "no se pudo subir"}${subidos ? ` (${subidos} ya se guardaron)` : ""}.`);
        }
      }
      return subidos;
    },
    onSuccess: (n, { nombre }) => toast.success(`${nombre}: ${n === 1 ? "archivo recibido" : `${n} archivos recibidos`}.`),
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo subir el archivo."),
    onSettled: () => { setSubiendo(null); recargar(); },
  });

  const quitar = useMutation({
    mutationFn: (id: string) => quitarFn({ data: { token, id } }),
    onSuccess: () => { toast.success("Archivo quitado."); recargar(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo quitar el archivo."),
  });

  const docs = consulta.data?.documentos ?? [];
  const faltan = docs.filter((d) => d.requerido && !d.enHoja && !d.archivos.length).length;
  const ocupado = subir.isPending || quitar.isPending;

  return (
    <div className="relative min-h-screen bg-background px-4 py-10">
      <ThemeToggle className="absolute right-3 top-3" />
      <Card className="mx-auto w-full max-w-lg shadow-[var(--shadow-elevated)]">
        <CardHeader className="text-center">
          <img src="/logo.png" alt="Choppi" className="mx-auto mb-2 size-14 rounded-xl" />
          <CardTitle className="text-2xl">Entrega de documentos</CardTitle>
          <CardDescription>
            {consulta.data ? `Hola ${consulta.data.nombre}, sube aquí los documentos que faltan para completar tu registro como chopper.` : "Completa tu registro como chopper."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {consulta.isLoading && <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>}
          {consulta.error && (
            <p className="flex items-start gap-2 rounded-lg border border-state-error/30 bg-state-error/10 p-3 text-sm text-state-error">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />{consulta.error.message}
            </p>
          )}
          {consulta.data && <>
            <p className={`rounded-lg p-3 text-sm ${faltan ? "bg-muted" : "bg-state-activo/10 text-state-activo"}`}>
              {faltan ? `Te faltan ${faltan} documento${faltan === 1 ? "" : "s"} obligatorio${faltan === 1 ? "" : "s"}. Puedes subir PDF o fotos guardados en tu teléfono (galería o archivos): cada foto se guarda como un PDF aparte.` : "¡Listo! Ya tenemos todos tus documentos obligatorios. Choppi te contactará para el siguiente paso."}
            </p>
            <ul className="space-y-2">
              {docs.map((d) => {
                const enCurso = subiendo?.tipo === d.tipo;
                const libres = ARCHIVOS_MAX_POR_DOCUMENTO - d.archivos.length;
                const falta = !d.enHoja && !d.archivos.length;
                return (
                  <li key={d.tipo} className="space-y-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{d.nombre}{!d.requerido && <span className="font-normal text-muted-foreground"> (opcional)</span>}</p>
                        {falta
                          ? <Badge variant="outline" className={d.requerido ? "border-state-error/30 text-state-error" : "text-muted-foreground"}>{d.requerido ? "Falta" : "Pendiente"}</Badge>
                          : <span className="inline-flex items-center gap-1 text-xs text-state-activo"><CheckCircle2 className="size-3.5" />{d.enHoja ? "Recibido en tu postulación" : "Recibido"}</span>}
                      </div>
                      {!d.enHoja && libres > 0 && (
                        <div className={`flex shrink-0 flex-wrap items-center gap-1.5 ${ocupado ? "pointer-events-none opacity-60" : ""}`}>
                          {/* Cada botón pide un solo tipo: así el teléfono abre el explorador de archivos
                              o la galería directo, en vez del menú que ofrece la cámara. */}
                          {([
                            { texto: "PDF", accept: "application/pdf,.pdf" },
                            { texto: "foto", accept: "image/*" },
                          ] as const).map(({ texto, accept }) => (
                            <label key={texto} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${falta ? "border-primary bg-primary text-primary-foreground hover:bg-primary-hover" : "hover:border-primary hover:text-primary"}`}>
                              {enCurso ? <Loader2 className="size-3.5 animate-spin" /> : <FileUp className="size-3.5" />}
                              {enCurso ? subiendo.texto : `${falta ? "Subir" : "Agregar"} ${texto}`}
                              <input className="sr-only" type="file" multiple accept={accept} disabled={ocupado}
                                onChange={(e) => { const archivos = [...(e.target.files ?? [])]; e.target.value = ""; if (archivos.length) subir.mutate({ tipo: d.tipo, nombre: d.nombre, archivos, libres }); }} />
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                    {d.archivos.length > 0 && (
                      <ul className="space-y-1">
                        {d.archivos.map((a, i) => (
                          <li key={a.id} className="flex items-center gap-2 rounded-md bg-muted px-2 py-1 text-xs">
                            <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 flex-1 truncate" title={a.archivo}>{a.archivo || `Archivo ${i + 1}`}</span>
                            <span className="shrink-0 text-muted-foreground">{formatFechaHora(a.fecha)}</span>
                            <Button type="button" size="icon" variant="ghost" className="size-6 shrink-0" title="Quitar" disabled={ocupado}
                              onClick={() => { if (confirm(`¿Quitar «${a.archivo || `Archivo ${i + 1}`}»?`)) quitar.mutate(a.id); }}>
                              <X className="size-3.5" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted-foreground">Sube PDF o fotos que ya estén guardados en tu teléfono (galería o archivos), hasta {ARCHIVOS_MAX_POR_DOCUMENTO} archivos por documento (por ejemplo, la cédula por delante y por detrás). Asegúrate de que se lean bien.</p>
          </>}
        </CardContent>
      </Card>
    </div>
  );
}
