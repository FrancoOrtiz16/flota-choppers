import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, History, Save } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFechaHora } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const copiar = async (texto: string) => {
  try { await navigator.clipboard.writeText(texto); toast.success("Query copiada"); } catch { toast.error("Selecciona el texto para copiarlo."); }
};

// Consulta SQL que alimenta la importación de pedidos. Cada cambio guarda una versión nueva (con nota);
// las anteriores quedan en el historial y no se editan.
export function QueryPedidos() {
  const { esAdmin } = useAuth();
  const qc = useQueryClient();
  const { data: versiones, error } = useQuery({
    queryKey: ["query_pedidos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("query_pedidos_detalle").select("*").order("version", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const vigente = versiones?.[0];
  const [texto, setTexto] = useState("");
  const [nota, setNota] = useState("");
  useEffect(() => { setTexto(vigente?.texto ?? ""); setNota(""); }, [vigente?.id, vigente?.texto]);
  const cambiado = texto.trim() !== (vigente?.texto ?? "").trim();

  const guardar = useMutation({
    mutationFn: async () => {
      if (!texto.trim()) throw new Error("Escribe la query.");
      if (!nota.trim()) throw new Error("Explica en la nota qué cambió.");
      // version, autor y fecha los pone la base.
      const { error } = await supabase.from("query_pedidos").insert({ texto, nota: nota.trim(), version: 0 });
      if (error) throw new Error(error.message.includes("row-level security") ? "Solo Administración puede cambiar la query." : "No se pudo guardar la query.");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["query_pedidos"] }); toast.success("Nueva versión guardada"); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold">Query de pedidos</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">La consulta SQL vigente que genera el JSON de pedidos para la página Tiempos. Cópiala desde aquí para que todos usen la misma versión; cada cambio queda como versión nueva con su nota.</p>
      </div>
      {error && <p role="alert" className="text-destructive">No se pudo cargar la query.</p>}
      <section className="space-y-3 rounded-xl border bg-card shadow-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            {vigente
              ? <><span className="font-semibold">Versión {vigente.version}</span> · {formatFechaHora(vigente.created_at)} · {vigente.creado_por_nombre ?? "—"}<span className="block text-muted-foreground">{vigente.nota}</span></>
              : <span className="text-muted-foreground">Todavía no hay una query guardada.</span>}
          </p>
          <Button variant="outline" disabled={!texto.trim()} onClick={() => copiar(texto)}><Copy className="mr-1 h-4 w-4" />Copiar query</Button>
        </div>
        <Textarea aria-label="Query SQL de pedidos" spellCheck={false} className="min-h-80 font-mono text-xs" value={texto} readOnly={!esAdmin} onChange={(e) => setTexto(e.target.value)} placeholder="SELECT …" />
        {esAdmin && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1 space-y-1">
              <Label htmlFor="query-nota">Nota del cambio</Label>
              <Input id="query-nota" maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: agrega programado_para y el checkout real" />
            </div>
            <Button disabled={!cambiado || !nota.trim() || guardar.isPending} onClick={() => guardar.mutate()}><Save className="mr-1 h-4 w-4" />Guardar como versión {(vigente?.version ?? 0) + 1}</Button>
          </div>
        )}
      </section>
      {(versiones?.length ?? 0) > 1 && (
        <section className="space-y-2">
          <h3 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4" />Versiones anteriores</h3>
          {versiones!.slice(1).map((v) => (
            <details key={v.id} className="rounded-lg border bg-card p-3 text-sm">
              <summary className="cursor-pointer"><span className="font-semibold">Versión {v.version}</span> · {formatFechaHora(v.created_at)} · {v.creado_por_nombre ?? "—"} · <span className="text-muted-foreground">{v.nota}</span></summary>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded bg-muted p-3 font-mono text-xs">{v.texto}</pre>
              <Button size="sm" variant="ghost" className="mt-2" onClick={() => copiar(v.texto ?? "")}><Copy className="mr-1 h-4 w-4" />Copiar esta versión</Button>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
