import { useState } from "react";
import { toast } from "sonner";
import { FlaskConical, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { buscar, construirIndice, type Busqueda, type Caso } from "@/lib/buscador";
import type { BotCaso } from "@/lib/bot-casos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

// Prueba el buscador del bot (src/lib/buscador.ts, el mismo que usa el bot) contra los casos activos guardados.
const COLOR_CONFIANZA = {
  alta: "border-state-activo/40 bg-state-activo/15 text-state-activo",
  media: "border-state-inactivo/40 bg-state-inactivo/15 text-state-inactivo",
  baja: "border-state-error/40 bg-state-error/15 text-state-error",
} as const;
const puntaje = (s: number) => s.toFixed(2);

// Casos activos recién leídos (no del caché), para probar justo lo que acaba de editarse.
async function indiceActual() {
  const { data, error } = await supabase.from("bot_casos").select("*").eq("activo", true)
    .order("orden", { nullsFirst: false }).order("id");
  if (error) throw new Error("No se pudieron cargar los casos del bot.");
  if (!data.length) throw new Error("No hay casos activos.");
  return construirIndice(data.map(aCaso));
}
const aCaso = (c: BotCaso): Caso => ({ ...c, titulo: c.titulo ?? "", ejemplos: c.ejemplos ?? [] });

type FilaBateria = { frase: string; esperado: string; busqueda: Busqueda; acierto: "1" | "top3" | "no" };
const MARCA = { "1": { s: "✔", c: "text-state-activo", t: "En 1.er lugar" }, top3: { s: "~", c: "text-state-inactivo", t: "En el top 3" }, no: { s: "✘", c: "text-state-error", t: "No está en el top 3" } } as const;

export function ProbarBuscador() {
  const [texto, setTexto] = useState("");
  const [consulta, setConsulta] = useState<{ texto: string; busqueda: Busqueda } | null>(null);
  const [bateria, setBateria] = useState<FilaBateria[] | null>(null);
  const [ocupado, setOcupado] = useState<"buscar" | "bateria" | null>(null);

  const probar = async () => {
    const t = texto.trim();
    if (!t) return;
    setOcupado("buscar");
    try {
      setConsulta({ texto: t, busqueda: buscar(await indiceActual(), t) });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const correrBateria = async () => {
    setOcupado("bateria");
    try {
      const { data, error } = await supabase.from("bot_pruebas").select("frase, caso_esperado").order("frase").range(0, 9999);
      if (error) throw new Error("No se pudieron cargar las pruebas.");
      if (!data.length) throw new Error("No hay pruebas. Cárgalas con «Importar pruebas» en la pestaña Casos.");
      const indice = await indiceActual();
      setBateria(data.map((p) => {
        const esperado = (p.caso_esperado ?? "").trim();
        const busqueda = buscar(indice, p.frase);
        const pos = busqueda.resultados.findIndex((r) => String(r.caso.id) === esperado);
        return { frase: p.frase, esperado, busqueda, acierto: pos === 0 ? "1" : pos > 0 ? "top3" : "no" };
      }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const aciertos = bateria?.filter((f) => f.acierto === "1").length ?? 0;
  const enTop3 = bateria?.filter((f) => f.acierto === "top3").length ?? 0;

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-4">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); probar(); }}>
          <div className="relative min-w-60 flex-1">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input className="pl-9" aria-label="Frase a buscar" placeholder="Escribe como lo diría el equipo en Slack…" value={texto} onChange={(e) => setTexto(e.target.value)} />
          </div>
          <Button type="submit" disabled={!texto.trim() || !!ocupado}>{ocupado === "buscar" ? "Buscando…" : "Buscar"}</Button>
          <Button type="button" variant="outline" disabled={!!ocupado} onClick={correrBateria}><FlaskConical className="mr-1 size-4" />{ocupado === "bateria" ? "Corriendo…" : "Correr batería"}</Button>
        </form>

        {consulta && (
          <div className="space-y-3" aria-live="polite">
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">«{consulta.texto}»</span>
              <Badge variant="outline" className={COLOR_CONFIANZA[consulta.busqueda.confianza]}>Confianza {consulta.busqueda.confianza}</Badge>
            </p>
            {consulta.busqueda.resultados.length ? (
              <ol className="space-y-2">
                {consulta.busqueda.resultados.map((r, i) => (
                  <li key={r.caso.id} className={cn("flex items-start gap-3 rounded-lg border p-3", i === 0 && "border-primary/40 bg-primary/5")}>
                    <span className="metric-value w-14 shrink-0 text-right text-lg tabular-nums">{puntaje(r.score)}</span>
                    <div className="min-w-0">
                      <p className="font-medium"><span className="mr-2 font-mono text-muted-foreground">{r.caso.id}</span>{r.caso.titulo || "(sin título)"}</p>
                      <p className="text-sm text-muted-foreground">Más parecida: «{r.ejemplo}»</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-muted-foreground">Ningún caso se parece.</p>}
          </div>
        )}
      </Card>

      {bateria && (
        <section className="space-y-2">
          <h2 className="text-xl font-bold">Aciertos en 1.er lugar: {aciertos}/{bateria.length}</h2>
          <p className="text-sm text-muted-foreground">
            {bateria.length ? `${((aciertos / bateria.length) * 100).toFixed(1)} %` : ""} · {enTop3} más en el top 3 · {bateria.length - aciertos - enTop3} fuera del top 3.
            Con los casos activos de este momento.
          </p>
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead className="w-10 text-center">Acierto</TableHead><TableHead>Frase</TableHead><TableHead>Caso esperado</TableHead>
                <TableHead>Caso obtenido</TableHead><TableHead className="text-right">Puntaje</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {[...bateria].sort((a, b) => orden(a) - orden(b)).map((f, i) => {
                  const top = f.busqueda.resultados[0];
                  const m = MARCA[f.acierto];
                  return (
                    <TableRow key={i} className={cn(f.acierto === "no" && "bg-state-error/10")}>
                      <TableCell className={cn("text-center text-lg font-bold", m.c)} title={m.t}>{m.s}<span className="sr-only">{m.t}</span></TableCell>
                      <TableCell className="max-w-md break-words">{f.frase}</TableCell>
                      <TableCell className="font-mono">{f.esperado || "—"}</TableCell>
                      <TableCell>{top ? <><span className="font-mono">{top.caso.id}</span> <span className="text-sm text-muted-foreground">{top.caso.titulo}</span></> : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{top ? puntaje(top.score) : "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
          <p className="text-xs text-muted-foreground">Primero los fallos. ✔ en 1.er lugar · ~ en el top 3 · ✘ fuera del top 3.</p>
        </section>
      )}
    </div>
  );
}

const orden = (f: FilaBateria) => ({ no: 0, top3: 1, "1": 2 })[f.acierto];
