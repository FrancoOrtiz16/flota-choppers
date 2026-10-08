import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, FileText, Plus } from "lucide-react";
import { formatFechaHora } from "@/lib/format";
import {
  CAMPOS_AUTOMATICOS,
  descargarDocumento,
  esAutomatico,
  useDocumentosChopper,
  useModelos,
  valoresChopper,
} from "@/lib/documentos";
import { generarDocumento } from "@/lib/documentos.functions";
import type { Chopper } from "@/lib/flota";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ayuda = (campo: string) => CAMPOS_AUTOMATICOS.find((c) => c.campo === campo)?.ayuda;
// «fecha_ingreso» → «Fecha ingreso»
const etiqueta = (campo: string) =>
  ayuda(campo) ?? campo.replace(/[_-]+/g, " ").replace(/^./, (l) => l.toUpperCase());

// Contratos y anexos del chopper: se generan desde los modelos en Word y se guardan en PDF.
export function DocumentosChopper({ chopper }: { chopper: Chopper }) {
  const chopperId = chopper.id!;
  const { data: documentos } = useDocumentosChopper(chopperId);
  const { data: modelos } = useModelos();
  const generarFn = useServerFn(generarDocumento);
  const [abierto, setAbierto] = useState(false);
  const [modeloId, setModeloId] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({});
  const activos = (modelos ?? []).filter((m) => m.activo);
  const modelo = activos.find((m) => m.id === modeloId);

  const elegirModelo = (id: string) => {
    setModeloId(id);
    const m = activos.find((x) => x.id === id);
    const auto = valoresChopper(chopper);
    // Llaves de la ficha precargadas (editables); el resto empieza vacío. Se reutiliza lo ya escrito para otro modelo.
    setValores(Object.fromEntries((m?.campos ?? []).map((c) => [c, valores[c] ?? auto[c] ?? ""])));
  };

  const generar = useMutation({
    mutationFn: async () => {
      if (!modelo) throw new Error("Elige un modelo.");
      const vacios = modelo.campos.filter((c) => !valores[c]?.trim());
      if (vacios.length) throw new Error(`Completa: ${vacios.map(etiqueta).join(", ")}.`);
      const r = await generarFn({
        data: {
          modeloId: modelo.id,
          chopperId,
          valores: Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, v.trim()])),
        },
      });
      await descargarDocumento(r.pdfPath, r.nombre);
      return r.nombre;
    },
    onSuccess: (nombre) => {
      toast.success("Documento generado", { description: nombre });
      setAbierto(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const abrir = () => {
    setAbierto(true);
    if (activos.length === 1) elegirModelo(activos[0]!.id);
    else {
      setModeloId("");
      setValores({});
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Contratos y anexos generados desde los modelos en Word, con los datos de este chopper.
          Quedan guardados en PDF.
        </p>
        <Button
          onClick={abrir}
          disabled={!activos.length}
          title={
            !activos.length ? "Administración debe subir los modelos en Documentos" : undefined
          }
        >
          <Plus className="mr-1 h-4 w-4" />
          Generar documento
        </Button>
      </div>

      <Card className="divide-y">
        {!documentos?.length ? (
          <EstadoVacio
            icono={FileText}
            titulo="Sin documentos"
            descripcion={
              activos.length
                ? "Genera el contrato o los anexos del chopper."
                : "Administración debe subir primero los modelos en Word (menú Documentos)."
            }
          />
        ) : (
          documentos.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-primary" />
                <div>
                  <p className="font-medium">{d.nombre}</p>
                  <p className="text-xs text-muted-foreground">{formatFechaHora(d.created_at)}</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  descargarDocumento(d.pdf_path, `${d.nombre}.pdf`).catch((e: Error) =>
                    toast.error(e.message),
                  )
                }
              >
                <Download className="mr-1 h-4 w-4" />
                PDF
              </Button>
            </div>
          ))
        )}
      </Card>

      <Dialog open={abierto} onOpenChange={(o) => !generar.isPending && setAbierto(o)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Generar documento</DialogTitle>
            <DialogDescription>
              Revisa los datos: solo se reemplazan las llaves del Word; el resto del documento queda
              igual al modelo.
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              generar.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Modelo</Label>
              <Select value={modeloId} onValueChange={elegirModelo}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar" />
                </SelectTrigger>
                <SelectContent>
                  {activos.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {modelo &&
              (modelo.campos.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[...modelo.campos]
                    .sort((a, b) => Number(esAutomatico(a)) - Number(esAutomatico(b)))
                    .map((c) => (
                      <div key={c} className="space-y-1">
                        <Label htmlFor={`campo-${c}`}>
                          {etiqueta(c)}{" "}
                          <span className="font-mono text-xs text-muted-foreground">{`{${c}}`}</span>
                        </Label>
                        <Input
                          id={`campo-${c}`}
                          required
                          value={valores[c] ?? ""}
                          onChange={(e) => setValores({ ...valores, [c]: e.target.value })}
                        />
                        {esAutomatico(c) && (
                          <p className="text-xs text-muted-foreground">De la ficha del chopper</p>
                        )}
                      </div>
                    ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Este modelo no tiene campos variables: el PDF sale igual al Word.
                </p>
              ))}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={generar.isPending}
                onClick={() => setAbierto(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={!modelo || generar.isPending}>
                {generar.isPending ? "Generando PDF…" : "Generar PDF"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
