import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useChoppers } from "@/lib/operaciones";
import {
  CAMPOS_AUTOMATICOS,
  descargarDocumento,
  esAutomatico,
  valoresCandidato,
  valoresChopper,
  valoresFecha,
  type DocumentoModelo,
} from "@/lib/documentos";
import { generarDocumento } from "@/lib/documentos.functions";
import { nombreDocumento } from "@/lib/documentos-plantilla";
import type { Chopper } from "@/lib/flota";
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

type Origen = "candidato" | "chopper" | "manual";
type Persona = { id: string; nombre: string; detalle: string; valores: Record<string, string> };

const ayuda = (campo: string) => CAMPOS_AUTOMATICOS.find((c) => c.campo === campo)?.ayuda;
// «fecha_ingreso» → «Fecha ingreso»
const etiqueta = (campo: string) =>
  ayuda(campo) ?? campo.replace(/[_-]+/g, " ").replace(/^./, (l) => l.toUpperCase());
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Genera el PDF de un modelo para un candidato de Reclutamiento, un chopper o datos escritos a mano.
export function GenerarDocumentoDialog({
  modelo,
  onCerrar,
}: {
  modelo: DocumentoModelo | null;
  onCerrar: () => void;
}) {
  const generarFn = useServerFn(generarDocumento);
  const { data: choppers } = useChoppers();
  const { data: candidatos } = useQuery({
    queryKey: ["candidatos", "para-documentos"],
    enabled: !!modelo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("candidatos")
        .select(
          "id, nombre, cedula, telefono, correo, direccion, vehiculo, zona, zona_asignada, etapa",
        )
        .neq("etapa", "Descartado")
        .order("fecha_registro", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data;
    },
  });
  const [origen, setOrigen] = useState<Origen>("candidato");
  const [busca, setBusca] = useState("");
  const [persona, setPersona] = useState<Persona | null>(null);
  const [destinatario, setDestinatario] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({});

  // Al abrir con otro modelo se empieza de cero.
  useEffect(() => {
    if (!modelo) return;
    setOrigen("candidato");
    setBusca("");
    setPersona(null);
    setDestinatario("");
    setValores(Object.fromEntries(modelo.campos.map((c) => [c, valoresFecha()[c] ?? ""])));
  }, [modelo]);

  const personas: Persona[] = useMemo(() => {
    if (origen === "candidato")
      return (candidatos ?? []).map((c) => ({
        id: c.id,
        nombre: c.nombre,
        detalle: [c.cedula && `V-${c.cedula}`, c.zona_asignada || c.zona, c.etapa]
          .filter(Boolean)
          .join(" · "),
        valores: valoresCandidato(c),
      }));
    if (origen === "chopper")
      return (choppers ?? [])
        .filter((c) => c.estado !== "Retirado")
        .map((c) => ({
          id: c.id!,
          nombre: c.nombre ?? "",
          detalle: [c.codigo, c.cedula && `V-${c.cedula}`, c.estado].filter(Boolean).join(" · "),
          valores: valoresChopper(c as Chopper),
        }));
    return [];
  }, [origen, candidatos, choppers]);
  const t = normal(busca.trim());
  const filtradas = personas
    .filter((p) => !t || normal(`${p.nombre} ${p.detalle}`).includes(t))
    .slice(0, 50);

  const elegir = (p: Persona) => {
    setPersona(p);
    setDestinatario(p.nombre);
    // Lo que la persona no tenga se deja como estaba (lo escrito a mano no se pierde).
    setValores(
      Object.fromEntries((modelo?.campos ?? []).map((c) => [c, p.valores[c] || valores[c] || ""])),
    );
  };
  const cambiarOrigen = (o: Origen) => {
    setOrigen(o);
    setBusca("");
    setPersona(null);
  };

  const paraQuien = (destinatario || valores["nombre"] || "").trim();

  const generar = useMutation({
    mutationFn: async () => {
      if (!modelo) throw new Error("Elige un modelo.");
      const nombre = paraQuien;
      if (nombre.length < 2) throw new Error("Escribe el nombre de la persona.");
      const vacios = modelo.campos.filter((c) => !valores[c]?.trim());
      if (vacios.length) throw new Error(`Completa: ${vacios.map(etiqueta).join(", ")}.`);
      const r = await generarFn({
        data: {
          modeloId: modelo.id,
          destinatario: nombre,
          ...(persona && origen === "chopper" ? { chopperId: persona.id } : {}),
          ...(persona && origen === "candidato" ? { candidatoId: persona.id } : {}),
          valores: Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, v.trim()])),
        },
      });
      await descargarDocumento(r.pdfPath, r.nombre);
      return r.nombre;
    },
    onSuccess: (nombre) => {
      toast.success("PDF generado", { description: nombre });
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
            Elige para quién es o escribe los datos. Solo se reemplazan las llaves del Word; el
            resto queda igual al modelo.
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
              {!modelo.campos.includes("nombre") && (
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
                      <span className="font-mono text-xs text-muted-foreground">{`{${c}}`}</span>
                    </Label>
                    <Input
                      id={`campo-${c}`}
                      required
                      value={valores[c] ?? ""}
                      onChange={(e) => {
                        setValores({ ...valores, [c]: e.target.value });
                        if (c === "nombre") setDestinatario(e.target.value);
                      }}
                    />
                  </div>
                ))}
              {!modelo.campos.length && (
                <p className="text-sm text-muted-foreground sm:col-span-2">
                  Este modelo no tiene campos variables: el PDF sale igual al Word.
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
            <Button type="submit" disabled={!modelo || generar.isPending}>
              {generar.isPending ? "Generando PDF…" : "Generar PDF"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
