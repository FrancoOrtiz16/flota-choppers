import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, MessageSquarePlus, MessagesSquare } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { TIPOS_CONSULTA, agregarFrase, porRevisar, useBotCasos, useBotConsultas, useConfianzasBot, type BotConsulta } from "@/lib/bot-casos";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const TODOS = "__todos";
const fecha = new Intl.DateTimeFormat("es-VE", { dateStyle: "short", timeStyle: "short", timeZone: "America/Caracas" });

export function ConsultasBot() {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState(TODOS);
  const [confianza, setConfianza] = useState(TODOS);
  const [soloRevisar, setSoloRevisar] = useState(false);
  const [destino, setDestino] = useState<BotConsulta | null>(null);
  const { data: consultas, isLoading, error } = useBotConsultas(tipo === TODOS ? null : tipo, confianza === TODOS ? null : confianza);
  const { data: confianzas } = useConfianzasBot();
  const { data: casos } = useBotCasos();
  const tituloDe = useMemo(() => new Map((casos ?? []).map((c) => [c.id, c.titulo])), [casos]);
  const filas = (consultas ?? []).filter((c) => !soloRevisar || porRevisar(c));
  // Mensaje que ya es ejemplo de algún caso: se marca para no agregarlo dos veces.
  const yaEjemplo = useMemo(() => {
    const n = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
    return new Set((casos ?? []).flatMap((c) => c.ejemplos.map(n)));
  }, [casos]);
  const esEjemplo = (m: string | null) => !!m && yaEjemplo.has(m.replace(/\s+/g, " ").trim().toLowerCase());

  const agregar = useMutation({
    mutationFn: async ({ casoId, frase }: { casoId: string; frase: string }) => {
      // Se lee el caso justo antes para no pisar ejemplos agregados por otra persona.
      const { data, error } = await supabase.from("bot_casos").select("ejemplos").eq("id", casoId).single();
      if (error) throw new Error("No se encontró el caso.");
      const ejemplos = agregarFrase(data.ejemplos, frase);
      if (!ejemplos) throw new Error(`Esa frase ya es un ejemplo del caso ${casoId}.`);
      const r = await supabase.from("bot_casos").update({ ejemplos }).eq("id", casoId);
      if (r.error) throw new Error(r.error.message.includes("row-level security") ? "No tienes permiso para editar casos del bot." : "No se pudo agregar el ejemplo.");
    },
    onSuccess: (_d, { casoId }) => {
      toast.success(`Ejemplo agregado al caso ${casoId}`);
      qc.invalidateQueries({ queryKey: ["bot_casos"] });
      setDestino(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <Select value={tipo} onValueChange={setTipo}>
          <SelectTrigger className="w-48" aria-label="Tipo"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={TODOS}>Todos los tipos</SelectItem>{TIPOS_CONSULTA.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={confianza} onValueChange={setConfianza}>
          <SelectTrigger className="w-48" aria-label="Confianza"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={TODOS}>Toda confianza</SelectItem>{[...new Set(["alta", "media", "baja", ...(confianzas ?? [])])].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={soloRevisar} onCheckedChange={(v) => setSoloRevisar(v === true)} />Solo por revisar (feedback_no o confianza baja)</label>
      </Card>

      {error && <p role="alert" className="text-destructive">No se pudieron cargar las consultas.</p>}
      {isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p> : !filas.length ? (
        <EstadoVacio icono={MessagesSquare} titulo="Sin consultas" descripcion="Aquí aparece lo que el equipo le pregunta al bot en Slack." />
      ) : (
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Fecha</TableHead><TableHead>Tipo</TableHead><TableHead>Mensaje</TableHead><TableHead>Caso</TableHead>
              <TableHead className="text-right">Score</TableHead><TableHead>Confianza</TableHead><TableHead>Usuario</TableHead><TableHead />
            </TableRow></TableHeader>
            <TableBody>
              {filas.map((c) => {
                const revisar = porRevisar(c);
                const ejemplo = esEjemplo(c.mensaje);
                return (
                  <TableRow key={c.id} className={cn(revisar && "bg-state-error/10 hover:bg-state-error/15")}>
                    <TableCell className="whitespace-nowrap text-sm tabular-nums">{fecha.format(new Date(c.created_at))}</TableCell>
                    <TableCell><Badge variant="outline" className={cn(c.tipo === "feedback_no" && "border-state-error/40 text-state-error", c.tipo === "feedback_ok" && "border-state-activo/40 text-state-activo")}>{c.tipo ?? "—"}</Badge></TableCell>
                    <TableCell className="max-w-md whitespace-pre-wrap break-words">{c.mensaje || "—"}</TableCell>
                    <TableCell className="text-sm">{c.caso_id ? <><span className="font-mono">{c.caso_id}</span>{tituloDe.get(c.caso_id) && <span className="block text-xs text-muted-foreground">{tituloDe.get(c.caso_id)}</span>}</> : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.score == null ? "—" : Number(c.score).toFixed(2)}</TableCell>
                    <TableCell className={cn(c.confianza === "baja" && "font-semibold text-state-error")}>{c.confianza ?? "—"}</TableCell>
                    <TableCell className="text-sm">{c.usuario || "—"}{c.canal && <span className="block text-xs text-muted-foreground">{c.canal}</span>}</TableCell>
                    <TableCell className="text-right">
                      {ejemplo ? <span className="inline-flex items-center gap-1 text-xs text-state-activo"><Check className="size-3.5" />Ya es ejemplo</span>
                        : c.mensaje?.trim() ? <Button size="sm" variant={revisar ? "default" : "outline"} onClick={() => setDestino(c)}><MessageSquarePlus className="mr-1 size-4" />Agregar como ejemplo de…</Button> : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">Las 500 consultas más recientes con los filtros elegidos. En rojo, las que hay que revisar: el equipo dijo que la respuesta no sirvió o el bot no estaba seguro; agrégalas como ejemplo del caso correcto.</p>

      <Dialog open={!!destino} onOpenChange={(v) => !v && setDestino(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Agregar como ejemplo de…</DialogTitle>
            <DialogDescription className="whitespace-pre-wrap">«{destino?.mensaje?.trim()}»</DialogDescription>
          </DialogHeader>
          <Command className="rounded-md border">
            <CommandInput placeholder="Buscar caso por id o título…" />
            <CommandList className="max-h-80">
              <CommandEmpty>Ningún caso coincide.</CommandEmpty>
              <CommandGroup>
                {(casos ?? []).map((k) => (
                  <CommandItem key={k.id} value={`${k.id} ${k.titulo ?? ""} ${k.seccion ?? ""}`} disabled={agregar.isPending}
                    onSelect={() => destino?.mensaje && agregar.mutate({ casoId: k.id, frase: destino.mensaje })}>
                    <span className="w-10 font-mono text-xs">{k.id}</span>
                    <span className="flex-1 truncate">{k.titulo || "(sin título)"}</span>
                    {k.id === destino?.caso_id && <Badge variant="outline" className="ml-2">El bot respondió este</Badge>}
                    {!k.activo && <span className="ml-2 text-xs text-muted-foreground">inactivo</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}
