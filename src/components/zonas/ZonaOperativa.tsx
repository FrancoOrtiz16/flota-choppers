import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, Link2, MessageCircle, Plus, Unlink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFecha, formatFechaHora, nombreMes, diaCaracas } from "@/lib/format";
import { downloadCsv } from "@/lib/operaciones";
import { CIUDADES, MOTIVOS_ZONA, PREGUNTA_BASE, textoRadio, type Ciudad } from "@/lib/zona-operativa";
import { MapaZonasLazy } from "@/components/zonas/MapaZonasLazy";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const TODAS = "todas";
const copiar = async (texto: string) => { try { await navigator.clipboard.writeText(texto); toast.success("Enlace copiado"); } catch { toast.error("Selecciona el enlace para copiarlo."); } };

// Mapas → Zona operativa: encuestas con enlace para los choppers y el mapa con las zonas que marcaron.
export function ZonaOperativa() {
  const qc = useQueryClient();
  const [nueva, setNueva] = useState<{ titulo: string; pregunta: string; dias: string } | null>(null);
  const [enlace, setEnlace] = useState<{ url: string; vence: string } | null>(null);
  const [encuesta, setEncuesta] = useState(TODAS);
  const [ciudad, setCiudad] = useState<Ciudad>("Caracas");
  const [ocultos, setOcultos] = useState<string[]>([]);
  const [elegida, setElegida] = useState<string | null>(null);

  const { data: encuestas } = useQuery({
    queryKey: ["zonas_encuestas"],
    queryFn: async () => {
      const [e, r] = await Promise.all([
        supabase.from("zonas_encuestas").select("id, titulo, pregunta, activa, vence_at, created_at").order("created_at", { ascending: false }),
        supabase.from("zonas_respuestas").select("encuesta_id"),
      ]);
      if (e.error) throw e.error;
      if (r.error) throw r.error;
      return (e.data ?? []).map((x) => ({ ...x, respuestas: (r.data ?? []).filter((y) => y.encuesta_id === x.id).length }));
    },
  });
  const { data: zonas } = useQuery({
    queryKey: ["zonas_reportadas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("zonas_reportadas").select("*").order("respondido_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const crear = useMutation({
    mutationFn: async (n: NonNullable<typeof nueva>) => {
      const { data, error } = await supabase.rpc("crear_encuesta_zonas", { _titulo: n.titulo, _pregunta: n.pregunta, _dias: Number(n.dias) });
      if (error) throw new Error(error.message.includes("vigencia") ? "La vigencia va de 1 a 90 días." : error.message.includes("check") ? "Escribe el título y la pregunta." : "No se pudo crear el enlace.");
      return data as { token: string; vence_at: string };
    },
    onSuccess: (r) => { setNueva(null); setEnlace({ url: `${window.location.origin}/zona-operativa/${r.token}`, vence: r.vence_at }); qc.invalidateQueries({ queryKey: ["zonas_encuestas"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const revocar = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("zonas_encuestas").update({ activa: false }).eq("id", id); if (error) throw new Error("No se pudo revocar el enlace."); },
    onSuccess: () => { toast.success("Enlace revocado: ya no recibe respuestas"); qc.invalidateQueries({ queryKey: ["zonas_encuestas"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const filtradas = (zonas ?? []).filter((z) => (encuesta === TODAS || z.encuesta_id === encuesta) && z.ciudad === ciudad);
  const visibles = filtradas.filter((z) => !ocultos.includes(z.motivo ?? ""));
  const choppers = new Set(filtradas.map((z) => z.chopper_id)).size;
  const porMotivo = MOTIVOS_ZONA.map((m) => ({ ...m, zonas: filtradas.filter((z) => z.motivo === m.motivo).length, choppers: new Set(filtradas.filter((z) => z.motivo === m.motivo).map((z) => z.chopper_id)).size }));
  const exportar = () => downloadCsv(`zona-operativa-${ciudad}.csv`, visibles.map((z) => ({ Encuesta: z.encuesta, Ciudad: z.ciudad, Motivo: z.motivo, Detalle: z.detalle, "Radio (m)": z.radio_m, Latitud: z.lat, Longitud: z.lng, Chopper: z.chopper_nombre, Código: z.chopper_codigo, Comentario: z.comentario, Respondido: z.respondido_at ? formatFechaHora(z.respondido_at) : "" })));
  const estado = (e: { activa: boolean; vence_at: string }) => (!e.activa ? "Revocado" : e.vence_at < new Date().toISOString() ? "Vencido" : "Activo");

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Encuesta de zona operativa</h2>
            <p className="max-w-3xl text-sm text-muted-foreground">Crea un enlace y compártelo con los choppers (por ejemplo, en el grupo de WhatsApp). Cada uno se identifica con su cédula y marca en el mapa de Caracas o Guarenas-Guatire las zonas que no se deberían trabajar y por qué. Si responde de nuevo, su respuesta se reemplaza.</p>
          </div>
          <Button onClick={() => setNueva({ titulo: `Zona operativa · ${nombreMes(diaCaracas(new Date().toISOString()).slice(0, 7))}`, pregunta: PREGUNTA_BASE, dias: "30" })}><Plus className="mr-1 h-4 w-4" />Nuevo enlace</Button>
        </div>
        {!!encuestas?.length && (
          <Card className="divide-y">
            {encuestas.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                <div><p className="font-medium">{e.titulo}</p><p className="text-xs text-muted-foreground">{estado(e)} · creado el {formatFecha(e.created_at)} · vence el {formatFecha(e.vence_at)} · {e.respuestas} {e.respuestas === 1 ? "respuesta" : "respuestas"}</p></div>
                {estado(e) === "Activo" && <Button size="sm" variant="ghost" disabled={revocar.isPending} onClick={() => revocar.mutate(e.id)}><Unlink className="mr-1 h-4 w-4" />Revocar</Button>}
              </div>
            ))}
          </Card>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-bold">Zonas marcadas</h2>
          <div className="flex flex-wrap gap-2">
            <Select value={encuesta} onValueChange={setEncuesta}><SelectTrigger className="w-64" aria-label="Encuesta"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={TODAS}>Todas las encuestas</SelectItem>{(encuestas ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.titulo}</SelectItem>)}</SelectContent></Select>
            <Button variant="outline" disabled={!visibles.length} onClick={exportar}><Download className="mr-1 h-4 w-4" />CSV</Button>
          </div>
        </div>
        <Tabs value={ciudad} onValueChange={(v) => { setCiudad(v as Ciudad); setElegida(null); }}>
          <TabsList>{CIUDADES.map((c) => <TabsTrigger key={c.nombre} value={c.nombre}>{c.nombre}</TabsTrigger>)}</TabsList>
        </Tabs>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <MapaZonasLazy ciudad={ciudad} alto="h-[520px]" seleccion={elegida} onElegir={setElegida}
            zonas={visibles.map((z) => ({ clave: z.id!, lat: Number(z.lat), lng: Number(z.lng), radio_m: z.radio_m ?? 500, motivo: z.motivo,
              popup: <div className="space-y-0.5 text-sm"><p className="font-semibold">{z.motivo}</p>{z.detalle && <p>{z.detalle}</p>}<p className="text-xs">{z.chopper_nombre} ({z.chopper_codigo}) · radio {textoRadio(z.radio_m ?? 500)}</p></div> }))} />
          <Card className="space-y-2 p-4">
            <p className="text-sm text-muted-foreground">{filtradas.length} zonas marcadas por {choppers} {choppers === 1 ? "chopper" : "choppers"} en {ciudad}. Desmarca un motivo para ocultarlo del mapa.</p>
            <ul className="space-y-1.5">
              {porMotivo.map((m) => (
                <li key={m.motivo}>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={!ocultos.includes(m.motivo)} onCheckedChange={(v) => setOcultos((o) => (v === true ? o.filter((x) => x !== m.motivo) : [...o, m.motivo]))} />
                    <span className="size-3 shrink-0 rounded-full" style={{ background: m.color }} />
                    <span className="flex-1">{m.motivo}</span>
                    <span className="tabular-nums text-muted-foreground">{m.zonas}{m.zonas > 0 && ` · ${m.choppers} ch.`}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        {!visibles.length ? <EstadoVacio icono={Link2} titulo={`Sin zonas marcadas en ${ciudad}`} descripcion="Comparte un enlace con los choppers para recibir respuestas." /> : (
          <Card className="divide-y">
            {visibles.map((z) => (
              <button key={z.id} type="button" onClick={() => setElegida(z.id)} className={`flex w-full flex-wrap items-start justify-between gap-2 p-3 text-left text-sm hover:bg-muted ${elegida === z.id ? "bg-muted" : ""}`}>
                <span className="flex items-start gap-2"><span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: MOTIVOS_ZONA.find((m) => m.motivo === z.motivo)?.color }} /><span><span className="font-medium">{z.motivo}</span>{z.detalle && ` · ${z.detalle}`}{z.comentario && <span className="block text-xs text-muted-foreground">Comentario: {z.comentario}</span>}</span></span>
                <span className="text-xs text-muted-foreground">{z.chopper_nombre} ({z.chopper_codigo}) · radio {textoRadio(z.radio_m ?? 500)} · {z.respondido_at ? formatFecha(z.respondido_at) : ""}</span>
              </button>
            ))}
          </Card>
        )}
      </section>

      <Dialog open={!!nueva} onOpenChange={(o) => !o && setNueva(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nuevo enlace de zona operativa</DialogTitle><DialogDescription>El enlace se muestra una sola vez: cópialo al crearlo. Puedes revocarlo cuando quieras.</DialogDescription></DialogHeader>
          {nueva && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); crear.mutate(nueva); }}>
              <div className="space-y-1"><Label htmlFor="zo-titulo">Título</Label><Input id="zo-titulo" required minLength={3} maxLength={120} value={nueva.titulo} onChange={(e) => setNueva({ ...nueva, titulo: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="zo-pregunta">Pregunta para los choppers</Label><Textarea id="zo-pregunta" rows={3} required minLength={3} maxLength={500} value={nueva.pregunta} onChange={(e) => setNueva({ ...nueva, pregunta: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="zo-dias">Días que el enlace acepta respuestas</Label><Input id="zo-dias" className="w-28" type="number" min="1" max="90" required value={nueva.dias} onChange={(e) => setNueva({ ...nueva, dias: e.target.value })} /></div>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setNueva(null)}>Cancelar</Button><Button type="submit" disabled={crear.isPending}>{crear.isPending ? "Creando…" : "Crear enlace"}</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!enlace} onOpenChange={(o) => !o && setEnlace(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Enlace listo</DialogTitle><DialogDescription>Compártelo con los choppers. Recibe respuestas hasta el {enlace ? formatFechaHora(enlace.vence) : ""}.</DialogDescription></DialogHeader>
          {enlace && (
            <div className="space-y-3">
              <Input aria-label="Enlace de la encuesta" readOnly value={enlace.url} onFocus={(e) => e.currentTarget.select()} />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => copiar(enlace.url)}><Copy className="mr-1 h-4 w-4" />Copiar enlace</Button>
                <Button variant="outline" asChild><a href={`https://wa.me/?text=${encodeURIComponent(`Hola, ayúdanos a ajustar la zona operativa de Choppi: marca en el mapa las zonas que no se deberían trabajar y por qué. Toma 2 minutos: ${enlace.url}`)}`} target="_blank" rel="noreferrer"><MessageCircle className="mr-1 h-4 w-4" />Compartir por WhatsApp</a></Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
