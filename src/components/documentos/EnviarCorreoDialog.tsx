import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BookmarkPlus, FileDown, FileText, Paperclip, Send, UserRound, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  esSoloDescarga,
  nombrePdfGenerado,
  useDocumentosGenerados,
  useModelos,
  usePersonas,
  valoresFecha,
  type Persona,
} from "@/lib/documentos";
import {
  CORREO_REMITENTE,
  MAX_ADJUNTOS_MB,
  esCorreo,
  rellenarLlaves,
  separarCorreos,
  tamano,
  usePlantillasCorreo,
  type AdjuntoCorreo,
  type CorreoPlantilla,
} from "@/lib/correo";
import { enviarCorreo } from "@/lib/correo.functions";
import { formatFecha } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Lo que ya viene listo al abrir el redactor (p. ej. desde un PDF recién generado).
export type BorradorCorreo = {
  adjuntos?: AdjuntoCorreo[];
  para?: string[];
  destinatario?: string;
  valores?: Record<string, string>;
  chopperId?: string;
  candidatoId?: string;
};
type Destino = Pick<BorradorCorreo, "destinatario" | "valores" | "chopperId" | "candidatoId">;

const MAX_BYTES = MAX_ADJUNTOS_MB * 1024 * 1024;
const unicos = (lista: string[]) => [...new Set(lista)];

// Redactor de correo parecido a Gmail: sale desde soporte@choppiapp.com con los adjuntos elegidos.
export function EnviarCorreoDialog({
  inicial,
  onCerrar,
}: {
  inicial: BorradorCorreo | null;
  onCerrar: () => void;
}) {
  const qc = useQueryClient();
  const enviarFn = useServerFn(enviarCorreo);
  const abierto = !!inicial;
  const { data: plantillas } = usePlantillasCorreo(abierto);
  const { data: modelos } = useModelos();
  const [para, setPara] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [cco, setCco] = useState<string[]>([]);
  const [verCco, setVerCco] = useState(false);
  const [asunto, setAsunto] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [adjuntos, setAdjuntos] = useState<AdjuntoCorreo[]>([]);
  const [plantilla, setPlantilla] = useState<CorreoPlantilla | null>(null);
  const [destino, setDestino] = useState<Destino>({});
  const [subiendo, setSubiendo] = useState(false);
  // Lo último que llenó el mensaje guardado: si no se editó, se vuelve a llenar al cambiar de persona.
  const llenado = useRef({ asunto: "", mensaje: "" });

  useEffect(() => {
    if (!inicial) return;
    setPara(inicial.para?.filter(esCorreo) ?? []);
    setCc([]);
    setCco([]);
    setVerCco(false);
    setAsunto("");
    setMensaje("");
    setAdjuntos(inicial.adjuntos ?? []);
    setPlantilla(null);
    setDestino({
      destinatario: inicial.destinatario ?? "",
      valores: inicial.valores ?? {},
      ...(inicial.chopperId ? { chopperId: inicial.chopperId } : {}),
      ...(inicial.candidatoId ? { candidatoId: inicial.candidatoId } : {}),
    });
    llenado.current = { asunto: "", mensaje: "" };
  }, [inicial]);

  const valoresDe = (d: Destino) => ({ ...valoresFecha(), ...(d.valores ?? {}) });
  const llenar = (p: CorreoPlantilla, d: Destino, forzar: boolean) => {
    const nuevo = {
      asunto: rellenarLlaves(p.asunto, valoresDe(d)),
      mensaje: rellenarLlaves(p.mensaje, valoresDe(d)),
    };
    if (forzar || asunto === llenado.current.asunto) setAsunto(nuevo.asunto);
    if (forzar || mensaje === llenado.current.mensaje) setMensaje(nuevo.mensaje);
    llenado.current = nuevo;
  };

  const agregarAdjuntos = (nuevos: AdjuntoCorreo[]) =>
    setAdjuntos((a) => [...a, ...nuevos.filter((n) => !a.some((x) => x.path === n.path))]);

  const elegirPlantilla = (id: string) => {
    const p = plantillas?.find((x) => x.id === id) ?? null;
    setPlantilla(p);
    if (!p) return;
    llenar(p, destino, true);
    setCc((c) => unicos([...c, ...p.cc]));
    agregarAdjuntos(
      (modelos ?? [])
        .filter((m) => p.anexos.includes(m.id) && m.activo && esSoloDescarga(m))
        .map((m) => ({ path: m.archivo_path, nombre: `${m.nombre}.pdf` })),
    );
  };

  const elegirPersona = (p: Persona) => {
    const d: Destino = {
      destinatario: p.nombre,
      valores: p.valores,
      ...(p.origen === "chopper" ? { chopperId: p.id } : { candidatoId: p.id }),
    };
    setDestino(d);
    const correo = p.valores["correo"]?.trim().toLowerCase();
    if (correo && esCorreo(correo)) setPara((x) => unicos([...x, correo]));
    else toast.warning(`${p.nombre} no tiene correo registrado: escríbelo en «Para».`);
    if (plantilla) llenar(plantilla, d, false);
  };

  const subir = async (archivos: FileList | null) => {
    if (!archivos?.length) return;
    setSubiendo(true);
    try {
      const subidos: AdjuntoCorreo[] = [];
      for (const f of Array.from(archivos)) {
        const ext = f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase() : "bin";
        const path = `correo/${crypto.randomUUID()}.${ext.replace(/[^a-z0-9]/g, "") || "bin"}`;
        const { error } = await supabase.storage
          .from("documentos")
          .upload(path, f, { contentType: f.type || "application/octet-stream" });
        if (error) throw new Error(`No se pudo subir «${f.name}».`);
        subidos.push({ path, nombre: f.name, bytes: f.size });
      }
      agregarAdjuntos(subidos);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSubiendo(false);
    }
  };

  const bytesConocidos = adjuntos.reduce((t, a) => t + (a.bytes ?? 0), 0);
  const sinLlenar = unicos(`${asunto} ${mensaje}`.match(/\{[a-z0-9_-]+\}/gi) ?? []);

  const enviar = useMutation({
    mutationFn: async () => {
      if (!para.length) throw new Error("Agrega al menos un destinatario en «Para».");
      if (!asunto.trim()) throw new Error("Escribe el asunto.");
      if (bytesConocidos > MAX_BYTES)
        throw new Error(`Los adjuntos pasan de ${MAX_ADJUNTOS_MB} MB, el máximo de Gmail.`);
      return enviarFn({
        data: {
          para,
          cc,
          cco,
          asunto: asunto.trim(),
          mensaje,
          adjuntos: adjuntos.map(({ path, nombre }) => ({ path, nombre })),
          destinatario: destino.destinatario ?? "",
          ...(plantilla ? { plantillaId: plantilla.id } : {}),
          ...(destino.chopperId ? { chopperId: destino.chopperId } : {}),
          ...(destino.candidatoId ? { candidatoId: destino.candidatoId } : {}),
        },
      });
    },
    onSuccess: (r) => {
      toast.success("Correo enviado", {
        description: r.registrado
          ? `Para ${para.join(", ")}`
          : "Se envió, pero no quedó en el historial.",
      });
      onCerrar();
    },
    onError: (e: Error) => {
      toast.error(e.message);
      void qc.invalidateQueries({ queryKey: ["correo_envios"] });
    },
  });

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && !enviar.isPending && onCerrar()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Nuevo correo</DialogTitle>
          <DialogDescription>
            Sale desde <b className="text-foreground">{CORREO_REMITENTE}</b> y queda en «Enviados»
            de ese Gmail.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            enviar.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label>Mensaje guardado</Label>
                <GuardarMensaje
                  plantilla={plantilla}
                  asunto={asunto}
                  mensaje={mensaje}
                  cc={cc}
                  anexos={(modelos ?? [])
                    .filter((m) => esSoloDescarga(m) && adjuntos.some((a) => a.path === m.archivo_path))
                    .map((m) => m.id)}
                  onGuardado={(p) => {
                    setPlantilla(p);
                    llenado.current = { asunto, mensaje };
                  }}
                />
              </div>
              <Select value={plantilla?.id ?? ""} onValueChange={elegirPlantilla}>
                <SelectTrigger>
                  <SelectValue
                    placeholder={plantillas?.length ? "Elegir (opcional)" : "No hay guardados"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {(plantillas ?? [])
                    .filter((p) => p.activo)
                    .map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nombre}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Persona</Label>
              <ElegirPersona
                abierto={abierto}
                nombre={destino.destinatario ?? ""}
                onElegir={elegirPersona}
              />
            </div>
          </div>

          <CampoCorreos etiqueta="Para" valor={para} onCambio={setPara} autoFocus>
            {!verCco && (
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setVerCco(true)}
              >
                CCO
              </button>
            )}
          </CampoCorreos>
          <CampoCorreos etiqueta="CC" valor={cc} onCambio={setCc} />
          {verCco && <CampoCorreos etiqueta="CCO" valor={cco} onCambio={setCco} />}

          <div className="space-y-1">
            <Label htmlFor="correo-asunto">Asunto</Label>
            <Input
              id="correo-asunto"
              value={asunto}
              maxLength={300}
              onChange={(e) => setAsunto(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="correo-mensaje">Mensaje</Label>
            <Textarea
              id="correo-mensaje"
              rows={8}
              value={mensaje}
              onChange={(e) => setMensaje(e.target.value)}
            />
            {sinLlenar.length > 0 && (
              <p className="text-xs text-state-inactivo">
                Quedan llaves sin llenar: {sinLlenar.join(", ")}. Elige la persona o escríbelas.
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                Adjuntos ({adjuntos.length}
                {bytesConocidos > 0 && ` · ${tamano(bytesConocidos)}`} de {MAX_ADJUNTOS_MB} MB)
              </p>
            </div>
            {adjuntos.map((a) => (
              <div key={a.path} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  {a.path.startsWith("correo/") ? (
                    <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-primary" />
                  )}
                  <span className="truncate">{a.nombre}</span>
                  {a.bytes !== undefined && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {tamano(a.bytes)}
                    </span>
                  )}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  aria-label={`Quitar ${a.nombre}`}
                  onClick={() => setAdjuntos((x) => x.filter((y) => y.path !== a.path))}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2 pt-1">
              <ElegirGenerado abierto={abierto} onElegir={(a) => agregarAdjuntos([a])} />
              <Popover>
                <PopoverTrigger asChild>
                  <Button type="button" size="sm" variant="outline">
                    <FileDown className="mr-1 h-4 w-4" />
                    Solo descarga
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-72 p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Buscar anexo…" />
                    <CommandList>
                      <CommandEmpty>No hay documentos de solo descarga.</CommandEmpty>
                      <CommandGroup>
                        {(modelos ?? [])
                          .filter((m) => m.activo && esSoloDescarga(m))
                          .map((m) => (
                            <CommandItem
                              key={m.id}
                              value={`${m.nombre} ${m.id}`}
                              onSelect={() =>
                                agregarAdjuntos([
                                  { path: m.archivo_path, nombre: `${m.nombre}.pdf` },
                                ])
                              }
                            >
                              {m.nombre}
                            </CommandItem>
                          ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              <Button type="button" size="sm" variant="outline" disabled={subiendo} asChild>
                <label className="cursor-pointer">
                  <Paperclip className="mr-1 h-4 w-4" />
                  {subiendo ? "Subiendo…" : "Subir archivo"}
                  <input
                    type="file"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      void subir(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={enviar.isPending} onClick={onCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={enviar.isPending || subiendo}>
              <Send className="mr-1 h-4 w-4" />
              {enviar.isPending ? "Enviando…" : "Enviar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Guarda lo escrito (asunto, mensaje, CC y anexos de solo descarga) como mensaje nuevo o actualiza el elegido.
function GuardarMensaje({
  plantilla,
  asunto,
  mensaje,
  cc,
  anexos,
  onGuardado,
}: {
  plantilla: CorreoPlantilla | null;
  asunto: string;
  mensaje: string;
  cc: string[];
  anexos: string[];
  onGuardado: (p: CorreoPlantilla) => void;
}) {
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const guardar = useMutation({
    mutationFn: async (actualizar: boolean) => {
      const fila = { asunto: asunto.trim(), mensaje, cc, anexos };
      const { data, error } =
        actualizar && plantilla
          ? await supabase.from("correo_plantillas").update(fila).eq("id", plantilla.id).select().single()
          : await supabase
              .from("correo_plantillas")
              .insert({ ...fila, nombre: nombre.trim() })
              .select()
              .single();
      if (error)
        throw new Error(
          error.message.includes("row-level security")
            ? "Solo administración puede guardar mensajes."
            : error.message.includes("nombre_check")
              ? "El nombre debe tener al menos 2 letras."
              : "No se pudo guardar el mensaje.",
        );
      return data;
    },
    onSuccess: (p, actualizar) => {
      toast.success(actualizar ? `«${p.nombre}» actualizado` : `«${p.nombre}» guardado`);
      void qc.invalidateQueries({ queryKey: ["correo_plantillas"] });
      onGuardado(p);
      setAbierto(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const vacio = !asunto.trim() && !mensaje.trim();
  return (
    <Popover
      open={abierto}
      onOpenChange={(o) => {
        setAbierto(o);
        if (o) setNombre(plantilla ? "" : asunto.trim().slice(0, 60));
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={vacio}
          title={vacio ? "Escribe el asunto o el mensaje para guardarlo" : undefined}
          className="flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          Guardar mensaje
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-3" align="start">
        <p className="text-sm text-muted-foreground">
          Guarda el asunto, el mensaje y las copias tal como están. Escribe {"{nombre}"} donde vaya
          el dato de cada persona.
        </p>
        {plantilla && (
          <Button
            type="button"
            size="sm"
            className="w-full"
            disabled={guardar.isPending}
            onClick={() => guardar.mutate(true)}
          >
            Actualizar «{plantilla.nombre}»
          </Button>
        )}
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            guardar.mutate(false);
          }}
        >
          <Label htmlFor="guardar-mensaje-nombre">
            {plantilla ? "O guardar como uno nuevo" : "Nombre del mensaje"}
          </Label>
          <Input
            id="guardar-mensaje-nombre"
            placeholder="Ej.: Bienvenida a choppers"
            value={nombre}
            maxLength={80}
            onChange={(e) => setNombre(e.target.value)}
          />
          <Button
            type="submit"
            size="sm"
            variant={plantilla ? "outline" : "default"}
            className="w-full"
            disabled={guardar.isPending || nombre.trim().length < 2}
          >
            {guardar.isPending ? "Guardando…" : "Guardar como nuevo"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

// Campo de correos con fichas: Enter, coma o salir del campo convierte lo escrito en ficha.
function CampoCorreos({
  etiqueta,
  valor,
  onCambio,
  autoFocus,
  children,
}: {
  etiqueta: string;
  valor: string[];
  onCambio: (v: string[]) => void;
  autoFocus?: boolean;
  children?: ReactNode;
}) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const confirmar = () => {
    const nuevos = separarCorreos(texto);
    if (!nuevos.length) return;
    const malos = nuevos.filter((c) => !esCorreo(c));
    onCambio(unicos([...valor, ...nuevos.filter(esCorreo)]));
    setTexto(malos.join(", "));
    setError(malos.length ? "Correo no válido." : "");
  };
  return (
    <div className="space-y-1">
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border bg-background px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring">
        <span className="w-10 shrink-0 text-sm text-muted-foreground">{etiqueta}</span>
        {valor.map((c) => (
          <span
            key={c}
            className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs"
          >
            {c}
            <button
              type="button"
              aria-label={`Quitar ${c}`}
              onClick={() => onCambio(valor.filter((x) => x !== c))}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          autoFocus={autoFocus}
          aria-label={etiqueta}
          className="min-w-32 flex-1 bg-transparent text-sm outline-none"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "," || e.key === ";") {
              if (!texto.trim()) return;
              e.preventDefault();
              confirmar();
            } else if (e.key === "Backspace" && !texto && valor.length) {
              onCambio(valor.slice(0, -1));
            }
          }}
          onBlur={confirmar}
        />
        {children}
      </div>
      {error && <p className="text-xs text-state-error">{error}</p>}
    </div>
  );
}

// Buscar un candidato o chopper: pone su correo en «Para» y sus datos en las llaves del mensaje.
function ElegirPersona({
  abierto,
  nombre,
  onElegir,
}: {
  abierto: boolean;
  nombre: string;
  onElegir: (p: Persona) => void;
}) {
  const [ver, setVer] = useState(false);
  const candidatos = usePersonas("candidato", abierto);
  const choppers = usePersonas("chopper", abierto);
  const grupo = (titulo: string, lista: Persona[]) => (
    <CommandGroup heading={titulo}>
      {lista.map((p) => (
        <CommandItem
          key={`${p.origen}-${p.id}`}
          value={`${p.nombre} ${p.detalle} ${p.valores["correo"] ?? ""} ${p.id}`}
          onSelect={() => {
            onElegir(p);
            setVer(false);
          }}
        >
          <span>
            <span className="font-medium">{p.nombre}</span>
            <span className="block text-xs text-muted-foreground">
              {p.valores["correo"] || "Sin correo"} · {p.detalle}
            </span>
          </span>
        </CommandItem>
      ))}
    </CommandGroup>
  );
  return (
    <Popover open={ver} onOpenChange={setVer}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="w-full justify-start font-normal">
          <UserRound className="mr-2 h-4 w-4 text-muted-foreground" />
          <span className="truncate">{nombre || "Buscar candidato o chopper (opcional)"}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Nombre, cédula o correo…" />
          <CommandList>
            <CommandEmpty>Sin resultados.</CommandEmpty>
            {grupo("Candidatos", candidatos)}
            {grupo("Choppers", choppers)}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function ElegirGenerado({
  abierto,
  onElegir,
}: {
  abierto: boolean;
  onElegir: (a: AdjuntoCorreo) => void;
}) {
  const { data: generados } = useDocumentosGenerados();
  const { data: modelos } = useModelos();
  if (!abierto) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          <FileText className="mr-1 h-4 w-4" />
          PDF generado
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Buscar por persona o documento…" />
          <CommandList>
            <CommandEmpty>No hay PDF generados.</CommandEmpty>
            <CommandGroup>
              {(generados ?? []).map((d) => {
                const nombre = nombrePdfGenerado(d, modelos);
                return (
                  <CommandItem
                    key={d.id}
                    value={`${nombre} ${d.destinatario} ${d.id}`}
                    onSelect={() => onElegir({ path: d.pdf_path, nombre })}
                  >
                    <span>
                      <span className="font-medium">{nombre}</span>
                      <span className="block text-xs text-muted-foreground">
                        {formatFecha(d.created_at)}
                      </span>
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
