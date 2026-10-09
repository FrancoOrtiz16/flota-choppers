import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Download, FileDown, FileText, Mail, Pencil, Upload } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFecha, formatFechaHora } from "@/lib/format";
import { GenerarDocumentoDialog } from "@/components/documentos/GenerarDocumentoDialog";
import {
  EnviarCorreoDialog,
  type BorradorCorreo,
} from "@/components/documentos/EnviarCorreoDialog";
import { CorreosEnviados, MensajesGuardados } from "@/components/documentos/CorreoSecciones";
import {
  CAMPOS_AUTOMATICOS,
  descargarDocumento,
  detectarCampos,
  esAutomatico,
  esSoloDescarga,
  nombrePdfGenerado,
  useDocumentosGenerados,
  useModelos,
  type ChopperDocumento,
  type DocumentoModelo,
} from "@/lib/documentos";
import { estadoConversion } from "@/lib/documentos.functions";
import { estadoCorreo } from "@/lib/correo.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/documentos")({
  head: () => ({
    meta: [
      { title: "Documentos — Choppi Flota" },
      {
        name: "description",
        content: "Modelos de contratos y anexos en Word para generar el PDF de cada chopper.",
      },
      { property: "og:title", content: "Documentos — Choppi Flota" },
      {
        property: "og:description",
        content: "Modelos de contratos y anexos en Word para generar el PDF de cada chopper.",
      },
    ],
  }),
  component: Documentos,
});

const MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const esPdf = (nombre: string) => nombre.toLowerCase().endsWith(".pdf");
type Form = {
  id?: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
  archivo: File | null;
  campos: string[] | null;
  error: string;
};

function Documentos() {
  const { esAdmin, cargando } = useAuth();
  const { data: modelos, isLoading } = useModelos();
  const consultarConversion = useServerFn(estadoConversion);
  const { data: conversion } = useQuery({
    queryKey: ["documentos", "conversion"],
    enabled: esAdmin,
    queryFn: () => consultarConversion(),
  });
  const consultarCorreo = useServerFn(estadoCorreo);
  const { data: gmail } = useQuery({
    queryKey: ["documentos", "gmail"],
    enabled: esAdmin,
    queryFn: () => consultarCorreo(),
  });
  const [form, setForm] = useState<Form | null>(null);
  const [generar, setGenerar] = useState<DocumentoModelo | null>(null);
  const [correo, setCorreo] = useState<BorradorCorreo | null>(null);
  const { data: generados } = useDocumentosGenerados();
  const [busca, setBusca] = useState("");
  const nombreModelo = (id: string | null) =>
    modelos?.find((m) => m.id === id)?.nombre ?? "Modelo eliminado";
  // Correo listo con un PDF del historial: adjunto, correo de la persona y sus datos para las llaves.
  const borradorDe = (d: ChopperDocumento): BorradorCorreo => {
    const valores =
      d.valores && typeof d.valores === "object" && !Array.isArray(d.valores)
        ? Object.fromEntries(Object.entries(d.valores).map(([k, v]) => [k, String(v ?? "")]))
        : {};
    return {
      adjuntos: [{ path: d.pdf_path, nombre: nombrePdfGenerado(d, modelos) }],
      para: valores["correo"] ? [valores["correo"].toLowerCase()] : [],
      destinatario: d.destinatario,
      valores: { ...valores, nombre: valores["nombre"] || d.destinatario },
      ...(d.chopper_id ? { chopperId: d.chopper_id } : {}),
      ...(d.candidato_id ? { candidatoId: d.candidato_id } : {}),
    };
  };
  const historial = (generados ?? []).filter(
    (d) =>
      !busca.trim() ||
      `${d.destinatario} ${d.nombre}`.toLowerCase().includes(busca.trim().toLowerCase()),
  );

  // Al elegir el Word se leen sus llaves; si están mal escritas se avisa antes de subirlo.
  // Un PDF no tiene llaves: queda como documento de solo descarga.
  const elegirArchivo = async (archivo: File | null) => {
    if (!form) return;
    if (!archivo) return setForm({ ...form, archivo: null, campos: null, error: "" });
    if (esPdf(archivo.name))
      return setForm({
        ...form,
        archivo,
        campos: [],
        error: "",
        nombre: form.nombre || archivo.name.replace(/\.pdf$/i, ""),
      });
    if (!archivo.name.toLowerCase().endsWith(".docx"))
      return setForm({
        ...form,
        archivo: null,
        campos: null,
        error:
          "Solo se aceptan Word .docx o PDF. Si es un .doc antiguo, ábrelo en Word y guárdalo como .docx.",
      });
    try {
      const campos = detectarCampos(await archivo.arrayBuffer());
      setForm({
        ...form,
        archivo,
        campos,
        error: "",
        nombre: form.nombre || archivo.name.replace(/\.docx$/i, ""),
      });
    } catch (e) {
      setForm({ ...form, archivo: null, campos: null, error: (e as Error).message });
    }
  };

  const guardar = useMutation({
    mutationFn: async (f: Form) => {
      if (!f.id && !f.archivo) throw new Error("Elige el archivo de Word.");
      let archivo: { archivo_path: string; archivo_nombre: string; campos: string[] } | object = {};
      if (f.archivo && f.campos) {
        // Cada versión se guarda aparte: el archivo subido no se sobrescribe nunca.
        const pdf = esPdf(f.archivo.name);
        const path = `modelos/${crypto.randomUUID()}.${pdf ? "pdf" : "docx"}`;
        const { error } = await supabase.storage
          .from("documentos")
          .upload(path, f.archivo, { contentType: pdf ? "application/pdf" : MIME_DOCX });
        if (error) throw new Error("No se pudo subir el archivo.");
        archivo = { archivo_path: path, archivo_nombre: f.archivo.name, campos: f.campos };
      }
      const fila = {
        nombre: f.nombre.trim(),
        descripcion: f.descripcion.trim(),
        activo: f.activo,
        ...archivo,
      };
      const { error } = f.id
        ? await supabase.from("documento_modelos").update(fila).eq("id", f.id)
        : await supabase
            .from("documento_modelos")
            .insert(fila as typeof fila & { archivo_path: string; archivo_nombre: string });
      if (error)
        throw new Error(
          error.message.includes("row-level security")
            ? "Solo administración puede guardar modelos."
            : "No se pudo guardar el modelo.",
        );
    },
    onSuccess: () => {
      toast.success("Modelo guardado");
      setForm(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!cargando && !esAdmin) return <Navigate to="/" />;
  const editar = (m: DocumentoModelo) =>
    setForm({
      id: m.id,
      nombre: m.nombre,
      descripcion: m.descripcion,
      activo: m.activo,
      archivo: null,
      campos: null,
      error: "",
    });

  return (
    <AppLayout
      titulo="Documentos"
      breadcrumbs={["Inicio", "Documentos"]}
      acciones={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setCorreo({})}>
            <Mail className="mr-1 h-4 w-4" />
            Enviar correo
          </Button>
          <Button
            onClick={() =>
              setForm({
                nombre: "",
                descripcion: "",
                activo: true,
                archivo: null,
                campos: null,
                error: "",
              })
            }
          >
            <Upload className="mr-1 h-4 w-4" />
            Subir modelo
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {conversion && !conversion.configurada && (
          <Card className="flex gap-3 border-state-inactivo/40 bg-state-inactivo/5 p-4 text-sm">
            <AlertTriangle className="h-5 w-5 shrink-0 text-state-inactivo" />
            <p>
              Falta la clave de ConvertAPI para generar los PDF. En Lovable, agrega el secreto{" "}
              <b className="font-mono">CONVERTAPI_SECRET</b> con el API Token de tu cuenta en
              convertapi.com. Mientras tanto puedes subir los modelos.
            </p>
          </Card>
        )}

        {gmail && !gmail.configurado && (
          <Card className="flex gap-3 border-state-inactivo/40 bg-state-inactivo/5 p-4 text-sm">
            <AlertTriangle className="h-5 w-5 shrink-0 text-state-inactivo" />
            <p>
              Falta conectar Gmail para enviar correos. En Lovable, agrega el conector de{" "}
              <b>Gmail</b> iniciando sesión con <b>soporte@choppiapp.com</b> (los correos salen de
              la cuenta conectada). Mientras tanto puedes preparar los mensajes guardados.
            </p>
          </Card>
        )}

        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">Cómo preparar el Word</h2>
          <p className="text-sm text-muted-foreground">
            Escribe en el documento, entre llaves, los datos que cambian para cada chopper; todo lo
            demás (texto, formato, logos, tablas, firmas) queda exactamente igual en el PDF. Por
            ejemplo:{" "}
            <span className="font-mono text-foreground">
              Yo, {"{nombre}"}, titular de la cédula {"{cedula}"}…
            </span>
            . Estas llaves se llenan solas al elegir un candidato de Reclutamiento o un chopper:
          </p>
          <div className="flex flex-wrap gap-2">
            {CAMPOS_AUTOMATICOS.map((c) => (
              <Badge
                key={c.campo}
                variant="outline"
                className="font-normal"
                title={`Ejemplo: ${c.ejemplo}`}
              >
                <span className="mr-1 font-mono">{`{${c.campo}}`}</span>
                <span className="text-muted-foreground">{c.ayuda}</span>
              </Badge>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Cualquier otra llave (por ejemplo <span className="font-mono">{"{placa}"}</span> o{" "}
            <span className="font-mono">{"{direccion}"}</span>) se pide al generar el documento.
          </p>
        </Card>

        {isLoading ? null : !modelos?.length ? (
          <EstadoVacio
            icono={FileText}
            titulo="Sin modelos"
            descripcion="Sube el contrato y los anexos en Word para generarlos en PDF con los datos de cada persona nueva."
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {modelos.map((m) => (
              <Card key={m.id} className={`space-y-3 p-5 ${m.activo ? "" : "opacity-60"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {m.nombre}
                      {!m.activo && " · Desactivado"}
                    </p>
                    {esSoloDescarga(m) && (
                      <Badge variant="outline" className="mt-1 font-normal">
                        Solo descarga
                      </Badge>
                    )}
                    {m.descripcion && (
                      <p className="text-sm text-muted-foreground">{m.descripcion}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {m.archivo_nombre} · actualizado el {formatFecha(m.updated_at)}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    {!esSoloDescarga(m) && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Descargar Word original"
                        title="Descargar Word original"
                        onClick={() =>
                          descargarDocumento(m.archivo_path, m.archivo_nombre).catch((e: Error) =>
                            toast.error(e.message),
                          )
                        }
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Editar"
                      onClick={() => editar(m)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {esSoloDescarga(m) ? (
                  m.activo && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        className="w-full sm:w-auto"
                        onClick={() =>
                          descargarDocumento(m.archivo_path, `${m.nombre}.pdf`).catch((e: Error) =>
                            toast.error(e.message),
                          )
                        }
                      >
                        <Download className="mr-1 h-4 w-4" />
                        Descargar PDF
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full sm:w-auto"
                        onClick={() =>
                          setCorreo({
                            adjuntos: [{ path: m.archivo_path, nombre: `${m.nombre}.pdf` }],
                          })
                        }
                      >
                        <Mail className="mr-1 h-4 w-4" />
                        Enviar
                      </Button>
                    </div>
                  )
                ) : (
                  <>
                    <Campos campos={m.campos} />
                    {m.activo && (
                      <Button className="w-full sm:w-auto" onClick={() => setGenerar(m)}>
                        <FileDown className="mr-1 h-4 w-4" />
                        Generar PDF
                      </Button>
                    )}
                  </>
                )}
              </Card>
            ))}
          </div>
        )}

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">PDF generados</h2>
            <Input
              placeholder="Buscar por persona o documento…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="max-w-xs"
            />
          </div>
          <Card className="divide-y">
            {!historial.length ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                {generados?.length
                  ? "Nada coincide con la búsqueda."
                  : "Todavía no se ha generado ningún PDF."}
              </p>
            ) : (
              historial.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex items-center gap-3">
                    <FileText className="h-5 w-5 shrink-0 text-primary" />
                    <div>
                      <p className="font-medium">{d.destinatario || d.nombre}</p>
                      <p className="text-xs text-muted-foreground">
                        {nombreModelo(d.modelo_id)} · {formatFechaHora(d.created_at)}
                        {d.chopper_id ? " · chopper" : d.candidato_id ? " · candidato" : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setCorreo(borradorDe(d))}>
                      <Mail className="mr-1 h-4 w-4" />
                      Enviar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        descargarDocumento(d.pdf_path, nombrePdfGenerado(d, modelos)).catch(
                          (e: Error) => toast.error(e.message),
                        )
                      }
                    >
                      <Download className="mr-1 h-4 w-4" />
                      PDF
                    </Button>
                  </div>
                </div>
              ))
            )}
          </Card>
        </section>

        <MensajesGuardados />
        <CorreosEnviados />
      </div>

      <GenerarDocumentoDialog
        modelo={generar}
        onCerrar={() => setGenerar(null)}
        onEnviar={setCorreo}
      />
      <EnviarCorreoDialog inicial={correo} onCerrar={() => setCorreo(null)} />

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar modelo" : "Subir modelo"}</DialogTitle>
            <DialogDescription>
              Word (.docx) con llaves para generarlo con los datos de cada persona, o PDF para
              anexos de solo lectura que se descargan tal cual. El archivo se guarda sin cambios;
              para cambiarlo, sube una versión nueva.
            </DialogDescription>
          </DialogHeader>
          {form && (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                guardar.mutate(form);
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="archivo">
                  {form.id ? "Reemplazar por otro archivo (opcional)" : "Archivo de Word o PDF"}
                </Label>
                <Input
                  id="archivo"
                  type="file"
                  accept=".docx,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
                  required={!form.id}
                  onChange={(e) => void elegirArchivo(e.target.files?.[0] ?? null)}
                />
                {form.error && <p className="text-sm text-state-error">{form.error}</p>}
              </div>
              {form.archivo && esPdf(form.archivo.name) ? (
                <p className="text-sm text-muted-foreground">
                  PDF de solo descarga: se baja tal cual, sin pedir persona ni datos.
                </p>
              ) : (
                form.campos && (
                  <div className="space-y-1">
                    <Label>Campos encontrados</Label>
                    {form.campos.length ? (
                      <Campos campos={form.campos} />
                    ) : (
                      <p className="text-sm text-state-inactivo">
                        No encontramos llaves {"{ }"} en el Word: el PDF saldrá igual para todos. Si
                        es un anexo de solo lectura, súbelo mejor en PDF y se descargará directo.
                      </p>
                    )}
                  </div>
                )
              )}
              <div className="space-y-1">
                <Label>Nombre</Label>
                <Input
                  required
                  minLength={2}
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                  placeholder="Contrato de servicio"
                />
              </div>
              <div className="space-y-1">
                <Label>Descripción</Label>
                <Textarea
                  rows={2}
                  value={form.descripcion}
                  onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                  placeholder="Opcional: cuándo se usa"
                />
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={form.activo}
                  onCheckedChange={(v) => setForm({ ...form, activo: v })}
                />
                <Label>Activo (se puede generar o descargar)</Label>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForm(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={guardar.isPending || !!form.error}>
                  {guardar.isPending ? "Guardando…" : "Guardar"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

function Campos({ campos }: { campos: string[] }) {
  if (!campos.length) return <p className="text-xs text-muted-foreground">Sin campos variables.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {campos.map((c) => (
        <Badge
          key={c}
          variant="outline"
          className={`font-mono font-normal ${esAutomatico(c) ? "border-state-activo/40 text-state-activo" : ""}`}
          title={esAutomatico(c) ? "Se llena solo al elegir la persona" : "Se pide al generar"}
        >
          {`{${c}}`}
        </Badge>
      ))}
    </div>
  );
}
