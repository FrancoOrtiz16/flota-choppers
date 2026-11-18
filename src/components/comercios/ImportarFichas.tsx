import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, FileJson, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CAMPOS_FICHA, leerFichas, type FichaComercio, type ResumenFichas } from "@/lib/comercios-importar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const traducir = (msg: string) =>
  msg.includes("No tienes permiso") || msg.includes("row-level security") ? "No tienes permiso para importar comercios."
    : msg.includes("lista de comercios") ? "El archivo debe ser una lista de comercios."
    : "No se pudo procesar el archivo. Revisa los datos e intenta de nuevo.";

// Importa fichas de comercios desde un JSON. Antes de guardar, la base corre la importación y la deshace
// (simular_importacion_fichas) para mostrar el resumen con las mismas reglas que al guardar.
export function ImportarFichas() {
  const qc = useQueryClient();
  const entrada = useRef<HTMLInputElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [archivo, setArchivo] = useState<{ nombre: string; fichas: FichaComercio[]; ignorados: string[] } | null>(null);
  const [sobrescribir, setSobrescribir] = useState(false);
  const [resumen, setResumen] = useState<ResumenFichas | null>(null);
  const [calculando, setCalculando] = useState(false);

  const cerrar = () => { setAbierto(false); setArchivo(null); setResumen(null); setSobrescribir(false); };

  const leer = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { fichas, ignorados } = leerFichas(await f.text());
      setArchivo({ nombre: f.name, fichas, ignorados });
    } catch (e) {
      setArchivo(null);
      toast.error((e as Error).message);
    }
    if (entrada.current) entrada.current.value = "";
  };

  // Cada archivo u opción nueva vuelve a calcular el resumen (la corrida vieja se descarta).
  useEffect(() => {
    if (!archivo) { setResumen(null); return; }
    let vigente = true;
    setCalculando(true);
    void supabase.rpc("simular_importacion_fichas", { _fichas: archivo.fichas as never, _sobrescribir: sobrescribir }).then(({ data, error }) => {
      if (!vigente) return;
      setCalculando(false);
      if (error) { setResumen(null); toast.error(traducir(error.message)); return; }
      setResumen(data as unknown as ResumenFichas);
    });
    return () => { vigente = false; };
  }, [archivo, sobrescribir]);

  const guardar = useMutation({
    mutationFn: async () => {
      if (!archivo) throw new Error("Elige un archivo.");
      const { data, error } = await supabase.rpc("importar_fichas_comercios", { _fichas: archivo.fichas as never, _sobrescribir: sobrescribir });
      if (error) throw new Error(traducir(error.message));
      return data as unknown as ResumenFichas;
    },
    onSuccess: (r) => {
      toast.success(`Fichas importadas: ${r.actualizados} actualizadas, ${r.creados} creadas`);
      qc.invalidateQueries({ queryKey: ["comercios"] });
      cerrar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const lista = (titulo: string, items: string[], tono = "") => !!items.length && (
    <details className="rounded-lg border p-3 text-sm" open={items.length <= 8}>
      <summary className={`cursor-pointer font-medium ${tono}`}>{titulo} ({items.length})</summary>
      <ul className="mt-2 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-muted-foreground">{items.map((x, i) => <li key={`${x}-${i}`}>{x}</li>)}</ul>
    </details>
  );

  return (
    <>
      <Button variant="outline" onClick={() => setAbierto(true)}><FileJson className="mr-1 h-4 w-4" />Importar fichas</Button>
      <Dialog open={abierto} onOpenChange={(v) => (v ? setAbierto(true) : cerrar())}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Importar fichas de comercios</DialogTitle>
            <DialogDescription>
              Archivo JSON con una lista de comercios. Campos: {CAMPOS_FICHA.join(", ")}. Se cruzan por id_sistema y, si no, por nombre
              (sin distinguir mayúsculas, acentos ni espacios extra).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <input ref={entrada} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void leer(e.target.files?.[0])} />
            <Button type="button" variant="outline" className="w-full" onClick={() => entrada.current?.click()}>
              <Upload className="mr-1 h-4 w-4" />{archivo ? `${archivo.nombre} · ${archivo.fichas.length} comercios` : "Elegir archivo JSON"}
            </Button>
            {archivo && !!archivo.ignorados.length && <p className="text-xs text-muted-foreground">Campos que no se usan y se ignoran: {archivo.ignorados.join(", ")}.</p>}

            <label className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={sobrescribir} onCheckedChange={(v) => setSobrescribir(v === true)} />
              <span><b>Sobrescribir campos existentes</b><span className="block text-xs text-muted-foreground">Sin marcar, dirección, horario, zona, contacto y notas operativas solo se llenan donde estén vacíos. Un valor vacío del archivo nunca borra lo que ya hay.</span></span>
            </label>

            {calculando && <p className="text-sm text-muted-foreground">Calculando el resumen…</p>}
            {resumen && !calculando && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border p-3"><p className="metric-value text-2xl">{resumen.actualizados}</p><p className="text-xs text-muted-foreground">se actualizan</p></div>
                  <div className="rounded-lg border p-3"><p className="metric-value text-2xl">{resumen.creados}</p><p className="text-xs text-muted-foreground">se crean</p></div>
                  <div className="rounded-lg border p-3"><p className="metric-value text-2xl">{resumen.sin_cambios}</p><p className="text-xs text-muted-foreground">sin cambios</p></div>
                </div>
                {resumen.por_id > 0 && <p className="text-xs text-muted-foreground">{resumen.por_id} cruzados por id_sistema; el resto por nombre.</p>}
                {lista("No coincidieron por nombre: se crean como comercios nuevos", resumen.nuevos)}
                {lista("Nombre parecido a más de una ficha: no se tocan", resumen.ambiguos, "text-state-inactivo")}
                {lista("id_sistema distinto al de la ficha: no se tocan", resumen.conflictos, "text-state-inactivo")}
                {lista("Filas que no se cargan", resumen.invalidos, "text-state-error")}
                {!!resumen.zonas_desconocidas.length && (
                  <p className="flex gap-1 text-xs text-state-inactivo"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />Zonas que no son Caracas ni Guarenas-Guatire, quedan sin definir: {resumen.zonas_desconocidas.join(", ")}.</p>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={cerrar}>Cancelar</Button>
            <Button disabled={!resumen || calculando || guardar.isPending || !(resumen.creados + resumen.actualizados)} onClick={() => guardar.mutate()}>
              {guardar.isPending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
