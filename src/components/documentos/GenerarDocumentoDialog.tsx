import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check } from "lucide-react";
import {
  CAMPOS_AUTOMATICOS,
  claveCampo,
  descargarDocumento,
  descargarWordLleno,
  esAutomatico,
  esWord,
  generarPdfRellenable,
  usePersonas,
  valoresFecha,
  type DocumentoModelo,
  type OrigenPersona,
  type Persona,
} from "@/lib/documentos";
import type { BorradorCorreo } from "@/components/documentos/EnviarCorreoDialog";
import { generarDocumento } from "@/lib/documentos.functions";
import { useServerFn } from "@tanstack/react-start";
import { nombreDocumento } from "@/lib/documentos-plantilla";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Origen = OrigenPersona | "manual";

const ayuda = (campo: string) => CAMPOS_AUTOMATICOS.find((c) => c.campo === claveCampo(campo))?.ayuda;
// «fecha_ingreso» → «Fecha ingreso»
const etiqueta = (campo: string) =>
  ayuda(campo) ?? campo.replace(/[_-]+/g, " ").replace(/^./, (l) => l.toUpperCase());
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Genera el PDF de un modelo para un candidato de Reclutamiento, un chopper o datos escritos a mano.
// PDF rellenable: cada campo del formulario se llena con el dato de su mismo nombre, en el navegador.
// Word: se llenan sus llaves y ConvertAPI lo convierte en el servidor; si falla, se puede descargar el Word lleno.
// Los campos que la persona no trae se piden aquí.
export function GenerarDocumentoDialog({
  modelo,
  onCerrar,
  onEnviar,
}: {
  modelo: DocumentoModelo | null;
  onCerrar: () => void;
  // Atajo para mandar por correo el PDF recién generado.
  onEnviar?: (borrador: BorradorCorreo) => void;
}) {
  const [origen, setOrigen] = useState<Origen>("candidato");
  const [busca, setBusca] = useState("");
  const [persona, setPersona] = useState<Persona | null>(null);
  const [destinatario, setDestinatario] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({});
  const generarWord = useServerFn(generarDocumento);
  const word = !!modelo && esWord(modelo);

  // Al abrir con otro modelo se empieza de cero.
  useEffect(() => {
    if (!modelo) return;
    setOrigen("candidato");
    setBusca("");
    setPersona(null);
    setDestinatario("");
    setValores(Object.fromEntries(modelo.campos.map((c) => [c, valoresFecha()[claveCampo(c)] ?? ""])));
  }, [modelo]);

  const personas = usePersonas(origen, !!modelo);
  const t = normal(busca.trim());
  const filtradas = personas
    .filter((p) => !t || normal(`${p.nombre} ${p.detalle}`).includes(t))
    .slice(0, 50);

  const elegir = (p: Persona) => {
    setPersona(p);
    setDestinatario(p.nombre);
    // Lo que la persona no tenga se deja como estaba (lo escrito a mano no se pierde).
    setValores(
      Object.fromEntries((modelo?.campos ?? []).map((c) => [c, p.valores[claveCampo(c)] || valores[c] || ""])),
    );
  };
  const cambiarOrigen = (o: Origen) => {
    setOrigen(o);
    setBusca("");
    setPersona(null);
  };

  // Campo del PDF que corresponde a un dato (p. ej. «Nombre completo» no, «Nombre» sí).
  const campoDe = (dato: string) => modelo?.campos.find((c) => claveCampo(c) === dato);
  const campoNombre = campoDe("nombre");
  const paraQuien = (destinatario || (campoNombre ? valores[campoNombre] : "") || "").trim();

  // Mismas validaciones para el PDF y para el Word lleno.
  const preparar = () => {
    if (!modelo) throw new Error("Elige un modelo.");
    const nombre = paraQuien;
    if (nombre.length < 2) throw new Error("Escribe el nombre de la persona.");
    const vacios = modelo.campos.filter((c) => !valores[c]?.trim());
    if (vacios.length) throw new Error(`Completa: ${vacios.map(etiqueta).join(", ")}.`);
    return { modelo, nombre, llenos: Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, v.trim()])) };
  };
  const wordLleno = useMutation({
    mutationFn: async () => {
      const { modelo, nombre, llenos } = preparar();
      await descargarWordLleno(modelo, nombre, llenos);
    },
    onSuccess: () => toast.success("Word lleno descargado", { description: "No queda en «PDF generados»: conviértelo a PDF si hace falta." }),
    onError: (e: Error) => toast.error(e.message),
  });

  const generar = useMutation({
    mutationFn: async () => {
      const { modelo, nombre, llenos } = preparar();
      const persona_ = {
        ...(persona && origen === "chopper" ? { chopperId: persona.id } : {}),
        ...(persona && origen === "candidato" ? { candidatoId: persona.id } : {}),
      };
      const r = esWord(modelo)
        ? await generarWord({ data: { modeloId: modelo.id, destinatario: nombre, ...persona_, valores: llenos } })
        : await generarPdfRellenable({ modelo, destinatario: nombre, chopperId: persona_.chopperId, candidatoId: persona_.candidatoId, valores: llenos });
      await descargarDocumento(r.pdfPath, r.nombre);
      const campoCorreo = campoDe("correo");
      const correo = (campoCorreo ? llenos[campoCorreo] : "") || persona?.valores["correo"] || "";
      const borrador: BorradorCorreo = {
        adjuntos: [{ path: r.pdfPath, nombre: r.nombre }],
        para: correo ? [correo.toLowerCase()] : [],
        destinatario: nombre,
        valores: { ...(persona?.valores ?? {}), ...Object.fromEntries(Object.entries(llenos).map(([k, v]) => [claveCampo(k), v])), nombre },
        ...(persona && origen === "chopper" ? { chopperId: persona.id } : {}),
        ...(persona && origen === "candidato" ? { candidatoId: persona.id } : {}),
      };
      return { nombre: r.nombre, borrador };
    },
    onSuccess: ({ nombre, borrador }) => {
      toast.success("PDF generado", {
        description: nombre,
        ...(onEnviar
          ? {
              duration: 15_000,
              action: { label: "Enviar por correo", onClick: () => onEnviar(borrador) },
            }
          : {}),
      });
      onCerrar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={!!modelo} onOpenChange={(o) => !o && !generar.isPending && onCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Generar PDF · {modelo?.nombre}
            {paraQuien.length >= 2 && ` de ${paraQuien}`}
          </DialogTitle>
          <DialogDescription>
            {word
              ? "Elige para quién es o escribe los datos. Se llenan las llaves del Word y ConvertAPI lo convierte a PDF; si la conversión falla, descarga el Word lleno."
              : "Elige para quién es o escribe los datos. Se llenan los campos del PDF y el formulario queda cerrado (no editable); el resto queda igual al modelo. Todo se hace en este navegador."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            generar.mutate();
          }}
        >
          <Tabs value={origen} onValueChange={(v) => cambiarOrigen(v as Origen)}>
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="candidato">Candidato</TabsTrigger>
              <TabsTrigger value="chopper">Chopper</TabsTrigger>
              <TabsTrigger value="manual">Escribir a mano</TabsTrigger>
            </TabsList>
          </Tabs>

          {origen !== "manual" && (
            <div className="space-y-2">
              <Input
                placeholder={
                  origen === "candidato"
                    ? "Buscar candidato por nombre, cédula o zona…"
                    : "Buscar chopper por nombre, código o cédula…"
                }
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
              <div className="max-h-48 overflow-y-auto rounded-lg border">
                {!filtradas.length ? (
                  <p className="p-3 text-sm text-muted-foreground">Sin resultados.</p>
                ) : (
                  filtradas.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => elegir(p)}
                      className={`flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted ${persona?.id === p.id ? "bg-primary/10" : ""}`}
                    >
                      <span>
                        <span className="font-medium">{p.nombre}</span>
                        <span className="block text-xs text-muted-foreground">{p.detalle}</span>
                      </span>
                      {persona?.id === p.id && <Check className="h-4 w-4 text-primary" />}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {modelo && (
            <div className="grid gap-3 sm:grid-cols-2">
              {!campoNombre && (
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="destinatario">Nombre de la persona (para el historial)</Label>
                  <Input
                    id="destinatario"
                    required
                    minLength={2}
                    value={destinatario}
                    onChange={(e) => setDestinatario(e.target.value)}
                  />
                </div>
              )}
              {[...modelo.campos]
                .sort((a, b) => Number(esAutomatico(b)) - Number(esAutomatico(a)))
                .map((c) => (
                  <div key={c} className="space-y-1">
                    <Label htmlFor={`campo-${c}`}>
                      {etiqueta(c)}{" "}
                      <span className="font-mono text-xs text-muted-foreground">{word ? `{${c}}` : c}</span>
                    </Label>
                    <Input
                      id={`campo-${c}`}
                      required
                      value={valores[c] ?? ""}
                      onChange={(e) => {
                        setValores({ ...valores, [c]: e.target.value });
                        if (c === campoNombre) setDestinatario(e.target.value);
                      }}
                    />
                  </div>
                ))}
              {!modelo.campos.length && (
                <p className="text-sm text-muted-foreground sm:col-span-2">
                  Este modelo no tiene campos de texto: el PDF sale igual al modelo.
                </p>
              )}
            </div>
          )}

          {modelo && paraQuien.length >= 2 && (
            <p className="text-sm text-muted-foreground">
              Se descargará como{" "}
              <span className="font-medium text-foreground">
                {nombreDocumento(modelo.nombre, paraQuien)}.pdf
              </span>
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={generar.isPending} onClick={onCerrar}>
              Cancelar
            </Button>
            {word && (
              <Button type="button" variant="outline" disabled={generar.isPending || wordLleno.isPending} onClick={() => wordLleno.mutate()}>
                {wordLleno.isPending ? "Preparando…" : "Descargar Word lleno"}
              </Button>
            )}
            <Button type="submit" disabled={!modelo || generar.isPending}>
              {generar.isPending ? "Generando PDF…" : "Generar PDF"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
