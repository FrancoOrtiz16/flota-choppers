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
  esAutomatico,
  esPdfRellenable,
  esSoloDescarga,
  esWord,
  leerCamposPdf,
  nombrePdfGenerado,
  useDocumentosGenerados,
  useModelos,
  type ChopperDocumento,
  type DocumentoModelo,
} from "@/lib/documentos";
import { estadoCorreo } from "@/lib/correo.functions";
import { estadoConversion } from "@/lib/documentos.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
      { title: "Documentos — Choppi Operations" },
      {
        name: "description",
        content: "Modelos de contratos y anexos en PDF rellenable para generar el PDF de cada chopper.",
      },
      { property: "og:title", content: "Documentos — Choppi Operations" },
      {
        property: "og:description",
        content: "Modelos de contratos y anexos en PDF rellenable para generar el PDF de cada chopper.",
      },
    ],
  }),
  component: Documentos,
});

const esPdf = (nombre: string) => nombre.toLowerCase().endsWith(".pdf");
type TipoPdf = "pdf_rellenable" | "solo_descarga";
const esDocx = (nombre: string) => nombre.toLowerCase().endsWith(".docx");
type Form = {
  id?: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
  archivo: File | null;
  // Campos de texto del PDF (o llaves del Word) elegido y cuántos de otro tipo (casillas, firmas) tiene.
  campos: string[] | null;
  otros: number;
  tipo: TipoPdf | "word";
  error: string;
};
const FORM_VACIO: Form = { nombre: "", descripcion: "", activo: true, archivo: null, campos: null, otros: 0, tipo: "pdf_rellenable", error: "" };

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

  // Al elegir el PDF se leen sus campos de formulario: con campos se propone «PDF rellenable»; sin campos, «Solo descarga».
  // Un Word se lee con sus llaves {nombre}…; si están mal escritas se avisa antes de subirlo.
  const elegirArchivo = async (archivo: File | null) => {
    if (!form) return;
    if (!archivo) return setForm({ ...form, archivo: null, campos: null, otros: 0, error: "" });
    if (esDocx(archivo.name)) {
      try {
        const { detectarCampos } = await import("@/lib/documentos-word");
        const campos = detectarCampos(await archivo.arrayBuffer());
        return setForm({ ...form, archivo, campos, otros: 0, tipo: "word", error: "", nombre: form.nombre || archivo.name.replace(/\.docx$/i, "") });
      } catch (e) {
        return setForm({ ...form, archivo: null, campos: null, otros: 0, error: (e as Error).message });
      }
    }
    if (!esPdf(archivo.name))
      return setForm({
        ...form,
        archivo: null,
        campos: null,
        otros: 0,
        error: "Solo se aceptan PDF o Word .docx. Si es un .doc antiguo, ábrelo en Word y guárdalo como .docx.",
      });
    try {
      const { campos, otros } = await leerCamposPdf(await archivo.arrayBuffer());
      setForm({
        ...form,
        archivo,
        campos,
        otros,
        tipo: campos.length ? "pdf_rellenable" : "solo_descarga",
        error: "",
        nombre: form.nombre || archivo.name.replace(/\.pdf$/i, ""),
      });
    } catch (e) {
      setForm({ ...form, archivo: null, campos: null, otros: 0, error: (e as Error).message });
    }
  };

  const guardar = useMutation({
    mutationFn: async (f: Form) => {
      if (!f.id && !f.archivo) throw new Error("Elige el archivo PDF o Word.");
      if (f.archivo && f.tipo === "pdf_rellenable" && !f.campos?.length)
        throw new Error("Este PDF no tiene campos de formulario: súbelo como «Solo descarga» o agrégale campos.");
      let archivo: { archivo_path: string; archivo_nombre: string; campos: string[]; tipo: Form["tipo"] } | object = {};
      if (f.archivo && f.campos) {
        // Cada versión se guarda aparte: el archivo subido no se sobrescribe nunca.
        const word = f.tipo === "word";
        const path = `modelos/${crypto.randomUUID()}.${word ? "docx" : "pdf"}`;
        const { MIME_DOCX } = await import("@/lib/documentos-word");
        const { error } = await supabase.storage
          .from("documentos")
          .upload(path, f.archivo, { contentType: word ? MIME_DOCX : "application/pdf" });
        if (error) throw new Error("No se pudo subir el archivo.");
        archivo = {
          archivo_path: path,
          archivo_nombre: f.archivo.name,
          campos: f.tipo === "solo_descarga" ? [] : f.campos,
          tipo: f.tipo,
        };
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
      otros: 0,
      tipo: m.tipo === "solo_descarga" ? "solo_descarga" : m.tipo === "word" ? "word" : "pdf_rellenable",
      error: "",
    });
  const conWord = (modelos ?? []).some((m) => m.activo && esWord(m));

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
          <Button onClick={() => setForm(FORM_VACIO)}>
            <Upload className="mr-1 h-4 w-4" />
            Subir modelo
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {conWord && conversion && !conversion.configurada && (
          <Card className="flex gap-3 border-state-inactivo/40 bg-state-inactivo/5 p-4 text-sm">
            <AlertTriangle className="h-5 w-5 shrink-0 text-state-inactivo" />
            <p>
              Falta el token de ConvertAPI para convertir los modelos en Word a PDF. En Lovable, agrega
              el secreto <b className="font-mono">{conversion.secreto}</b> con el token de tu cuenta en
              convertapi.com. Mientras tanto puedes usar «Descargar Word lleno» o los PDF rellenables.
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
          <h2 className="font-semibold">Cómo preparar el PDF rellenable</h2>
          <p className="text-sm text-muted-foreground">
            Abre el contrato en PDF con un editor de formularios (Adobe Acrobat → «Preparar
            formulario», LibreOffice o cualquier editor gratuito) y agrega un campo de texto donde va
            cada dato que cambia. El nombre del campo dice qué dato lleva; todo lo demás (texto,
            logos, tablas, firmas) queda igual. Al generar, el formulario se cierra y el PDF ya no se
            puede editar. Estos nombres de campo se llenan solos al elegir un candidato de
            Reclutamiento o un chopper:
          </p>
          <div className="flex flex-wrap gap-2">
            {CAMPOS_AUTOMATICOS.map((c) => (
              <Badge
                key={c.campo}
                variant="outline"
                className="font-normal"
                title={`Ejemplo: ${c.ejemplo}`}
              >
                <span className="mr-1 font-mono">{c.campo}</span>
                <span className="text-muted-foreground">{c.ayuda}</span>
              </Badge>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Cualquier otro campo (por ejemplo <span className="font-mono">placa</span>) se pide al
            generar el documento. Mayúsculas, tildes y espacios no importan: «Fecha corta» es
            fecha_corta. También puedes subir el contrato en Word .docx con los mismos nombres entre
            llaves ({"{nombre}"}, {"{cedula}"}…): el PDF lo convierte ConvertAPI.
          </p>
        </Card>

        {isLoading ? null : !modelos?.length ? (
          <EstadoVacio
            icono={FileText}
            titulo="Sin modelos"
            descripcion="Sube el contrato y los anexos en PDF rellenable para generarlos con los datos de cada persona nueva."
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
                    {esPdfRellenable(m) && (
                      <Badge variant="outline" className="mt-1 font-normal">
                        PDF rellenable
                      </Badge>
                    )}
                    {esWord(m) && (
                      <Badge variant="outline" className="mt-1 font-normal">
                        Word · PDF con ConvertAPI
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
                        aria-label={esWord(m) ? "Descargar Word original" : "Descargar PDF en blanco"}
                        title={esWord(m) ? "Descargar Word original" : "Descargar PDF en blanco"}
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
                    <Campos campos={m.campos} llaves={esWord(m)} />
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
              PDF rellenable (con campos de formulario) o Word .docx con llaves {"{nombre}"} para
              generarlo con los datos de cada persona, o PDF de solo descarga para anexos que se bajan
              tal cual. El archivo se guarda sin cambios; para cambiarlo, sube una versión nueva.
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
                  {form.id ? "Reemplazar por otro archivo (opcional)" : "Archivo PDF o Word"}
                </Label>
                <Input
                  id="archivo"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  required={!form.id}
                  onChange={(e) => void elegirArchivo(e.target.files?.[0] ?? null)}
                />
                {form.error && <p className="text-sm text-state-error">{form.error}</p>}
              </div>
              {form.archivo && form.campos && form.tipo === "word" && (
                <div className="space-y-1">
                  <Label>Llaves encontradas en el Word</Label>
                  {form.campos.length ? <Campos campos={form.campos} llaves /> : (
                    <p className="text-sm text-state-inactivo">No encontramos llaves {"{ }"} en el Word: el PDF saldrá igual para todos.</p>
                  )}
                  <p className="text-xs text-muted-foreground">El PDF lo convierte ConvertAPI; si falla, se puede descargar el Word lleno.</p>
                </div>
              )}
              {form.archivo && form.campos && form.tipo !== "word" && (
                <div className="space-y-3">
                  <RadioGroup
                    value={form.tipo}
                    onValueChange={(v) => setForm({ ...form, tipo: v as TipoPdf })}
                    className="gap-2"
                  >
                    <div className="flex items-start gap-2">
                      <RadioGroupItem value="pdf_rellenable" id="tipo-rellenable" className="mt-0.5" />
                      <Label htmlFor="tipo-rellenable" className="font-normal">
                        <span className="font-medium">PDF rellenable</span>: se llenan sus campos con
                        los datos de cada persona y se genera un PDF cerrado.
                      </Label>
                    </div>
                    <div className="flex items-start gap-2">
                      <RadioGroupItem value="solo_descarga" id="tipo-descarga" className="mt-0.5" />
                      <Label htmlFor="tipo-descarga" className="font-normal">
                        <span className="font-medium">Solo descarga</span>: se baja tal cual, sin
                        pedir persona ni datos.
                      </Label>
                    </div>
                  </RadioGroup>
                  {form.tipo === "pdf_rellenable" && (
                    <div className="space-y-1">
                      <Label>Campos encontrados</Label>
                      {form.campos.length ? (
                        <Campos campos={form.campos} />
                      ) : (
                        <p className="text-sm text-state-error">
                          Este PDF no tiene campos de texto de formulario. Agrégalos con un editor de
                          PDF o súbelo como «Solo descarga».
                        </p>
                      )}
                      {form.otros > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {form.otros === 1 ? "1 campo" : `${form.otros} campos`} de otro tipo
                          (casillas, botones o firmas) quedan como están en el modelo.
                        </p>
                      )}
                    </div>
                  )}
                </div>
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

function Campos({ campos, llaves }: { campos: string[]; llaves?: boolean }) {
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
          {llaves ? `{${c}}` : c}
        </Badge>
      ))}
    </div>
  );
}
