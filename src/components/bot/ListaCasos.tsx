import { useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, Download, FlaskConical, Plus, Search, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { descargarJson, prepararImportCasos, prepararImportPruebas, useBotCasos, useBotPruebasTotal, type BotCaso, type BotCasoInsert } from "@/lib/bot-casos";
import { EditorCaso } from "@/components/bot/EditorCaso";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const TODAS = "__todas";
const permiso = (m: string) => (m.includes("row-level security") ? "No tienes permiso para editar la base del bot." : m);
const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

type Importacion = { filas: BotCasoInsert[]; nuevos: number; actualizados: number; archivo: string };

export function ListaCasos() {
  const qc = useQueryClient();
  const { data: casos, isLoading, error } = useBotCasos();
  const { data: totalPruebas } = useBotPruebasTotal();
  const [busca, setBusca] = useState("");
  const [seccion, setSeccion] = useState(TODAS);
  const [editor, setEditor] = useState<{ caso: BotCaso | null } | null>(null);
  const [importacion, setImportacion] = useState<Importacion | null>(null);
  const archivoCasos = useRef<HTMLInputElement>(null);
  const archivoPruebas = useRef<HTMLInputElement>(null);

  const secciones = useMemo(() => [...new Set((casos ?? []).map((c) => c.seccion?.trim()).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "es")), [casos]);
  const filas = useMemo(() => {
    const t = sinAcentos(busca.trim());
    return (casos ?? []).filter((c) => (seccion === TODAS || c.seccion?.trim() === seccion) && (!t || sinAcentos([
      c.id, c.titulo, c.seccion, c.aplica_a, c.tipo_flota, c.pedido, c.registro, c.porque, c.guion, c.alerta, c.si_reporto, c.anexo_b,
      ...c.ejemplos, ...c.escalera_fijo, ...c.escalera_regular,
    ].filter(Boolean).join("\n")).includes(t)));
  }, [casos, busca, seccion]);

  const activar = useMutation({
    mutationFn: async ({ id, activo }: { id: string; activo: boolean }) => {
      const { error } = await supabase.from("bot_casos").update({ activo }).eq("id", id);
      if (error) throw new Error(permiso(error.message));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bot_casos"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const importar = useMutation({
    mutationFn: async (filas: BotCasoInsert[]) => {
      const { error } = await supabase.from("bot_casos").upsert(filas, { onConflict: "id" });
      if (error) throw new Error(permiso(`No se importaron los casos: ${error.message}`));
    },
    onSuccess: (_d, filas) => {
      toast.success(filas.length === 1 ? "1 caso importado" : `${filas.length} casos importados`);
      qc.invalidateQueries({ queryKey: ["bot_casos"] });
      setImportacion(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const importarPruebas = useMutation({
    mutationFn: async (archivo: File) => {
      const r = prepararImportPruebas(await leerJson(archivo));
      if ("error" in r) throw new Error(`${archivo.name}: ${r.error}`);
      const { error } = await supabase.from("bot_pruebas").upsert(r.filas, { onConflict: "frase" });
      if (error) throw new Error(permiso(`No se importaron las pruebas: ${error.message}`));
      return r.filas.length;
    },
    onSuccess: (n) => {
      toast.success(n === 1 ? "1 prueba importada" : `${n} pruebas importadas (las frases que ya existían actualizan su caso esperado)`);
      qc.invalidateQueries({ queryKey: ["bot_pruebas"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const elegirCasos = async (archivo: File | undefined) => {
    if (!archivo) return;
    try {
      const r = prepararImportCasos(await leerJson(archivo), casos ?? []);
      if ("error" in r) { toast.error(`${archivo.name}: ${r.error}`); return; }
      setImportacion({ ...r, archivo: archivo.name });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const exportar = () => {
    const hoy = new Date().toISOString().slice(0, 10);
    descargarJson(`bot_casos_${hoy}.json`, casos ?? []);
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" aria-label="Buscar casos" placeholder="Buscar en títulos, ejemplos, guiones…" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <Select value={seccion} onValueChange={setSeccion}>
          <SelectTrigger className="w-56" aria-label="Sección"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={TODAS}>Todas las secciones</SelectItem>{secciones.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
        </Select>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => archivoCasos.current?.click()}><Upload className="mr-1 size-4" />Importar JSON</Button>
          <Button variant="outline" disabled={importarPruebas.isPending} onClick={() => archivoPruebas.current?.click()} title={totalPruebas != null ? `${totalPruebas} pruebas guardadas` : undefined}>
            <FlaskConical className="mr-1 size-4" />{importarPruebas.isPending ? "Importando…" : "Importar pruebas"}
          </Button>
          <Button variant="outline" disabled={!casos?.length} onClick={exportar}><Download className="mr-1 size-4" />Exportar JSON</Button>
          <Button onClick={() => setEditor({ caso: null })}><Plus className="mr-1 size-4" />Nuevo caso</Button>
        </div>
        <input ref={archivoCasos} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { elegirCasos(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={archivoPruebas} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importarPruebas.mutate(f); e.target.value = ""; }} />
      </Card>

      {error && <p role="alert" className="text-destructive">No se pudieron cargar los casos del bot.</p>}
      {isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p> : !filas.length ? (
        <EstadoVacio icono={Bot} titulo={casos?.length ? "Ningún caso coincide" : "Sin casos"} descripcion={casos?.length ? "Prueba con otra búsqueda o sección." : "Crea el primero con «Nuevo caso» o carga la base con «Importar JSON»."} />
      ) : (
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead className="w-16">Id</TableHead><TableHead>Título</TableHead><TableHead>Sección</TableHead><TableHead>Aplica a</TableHead>
              <TableHead className="text-right">Ejemplos</TableHead><TableHead className="text-center">Activo</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {filas.map((c) => (
                <TableRow key={c.id} className={c.activo ? "" : "text-muted-foreground"}>
                  <TableCell className="font-mono">{c.id}</TableCell>
                  <TableCell>
                    <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setEditor({ caso: c })}>{c.titulo || "(sin título)"}</button>
                    {c.nivel != null && <Badge variant="outline" className="ml-2">Nivel {c.nivel}</Badge>}
                  </TableCell>
                  <TableCell>{c.seccion || "—"}</TableCell>
                  <TableCell>{c.aplica_a || "—"}</TableCell>
                  <TableCell className={`text-right tabular-nums ${c.ejemplos.length < 3 ? "font-semibold text-state-inactivo" : ""}`} title={c.ejemplos.length < 3 ? "Pocos ejemplos: el bot lo reconoce peor" : undefined}>{c.ejemplos.length}</TableCell>
                  <TableCell className="text-center"><Switch aria-label={`Caso ${c.id} activo`} checked={c.activo} disabled={activar.isPending} onCheckedChange={(v) => activar.mutate({ id: c.id, activo: v })} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">
        {casos?.length ?? 0} casos ({(casos ?? []).filter((c) => !c.activo).length} inactivos){totalPruebas != null && ` · ${totalPruebas} frases de prueba`}.
        Los casos no se borran: un caso inactivo deja de usarse en el bot. «Importar JSON» actualiza por id; las claves que no vengan en el archivo conservan lo guardado.
      </p>

      <EditorCaso abierto={!!editor} caso={editor?.caso ?? null} existentes={casos ?? []} onClose={() => setEditor(null)} />

      <AlertDialog open={!!importacion} onOpenChange={(v) => !v && setImportacion(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Importar casos</AlertDialogTitle>
            <AlertDialogDescription>
              {importacion?.archivo}: {importacion?.nuevos} {importacion?.nuevos === 1 ? "caso nuevo" : "casos nuevos"} y {importacion?.actualizados} {importacion?.actualizados === 1 ? "caso que ya existe y se actualiza" : "casos que ya existen y se actualizan"} con los campos del archivo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={importar.isPending} onClick={(e) => { e.preventDefault(); if (importacion) importar.mutate(importacion.filas); }}>
              {importar.isPending ? "Importando…" : "Importar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

async function leerJson(archivo: File): Promise<unknown> {
  try {
    return JSON.parse(await archivo.text());
  } catch {
    throw new Error(`${archivo.name} no es un JSON válido.`);
  }
}
