import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CircleAlert, FileUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ETIQUETA_CAMPO, columnasReconocidas, leerArchivoClientes, resultadoImportacionSchema, type ArchivoClientes } from "@/lib/investigacion-clientes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Se envía por bloques para no pasar el tiempo máximo de una consulta con archivos grandes.
const BLOQUE = 2000;
async function enBloques(funcion: "simular_importacion_clientes" | "importar_clientes", leido: ArchivoClientes) {
  const total = { nuevos: 0, actualizados: 0, omitidos: 0 };
  for (let i = 0; i < leido.filas.length; i += BLOQUE) {
    const { data, error } = await supabase.rpc(funcion, { _filas: leido.filas.slice(i, i + BLOQUE) as never, _origen: leido.origen });
    if (error) throw new Error(i ? `${error.message} (se cargaron los primeros ${i} clientes)` : error.message);
    const r = resultadoImportacionSchema.parse(data);
    total.nuevos += r.nuevos; total.actualizados += r.actualizados; total.omitidos += r.omitidos;
  }
  return total;
}

type Vista = { archivo: string; leido: ArchivoClientes; nuevos: number; actualizados: number; omitidos: number };

// Carga de clientes desde JSON o CSV: primero una vista previa exacta (simular_importacion_clientes corre la
// importación y la deshace) y luego la importación. Los campos que no vienen en el archivo no borran lo guardado.
export function ImportarClientes({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [vista, setVista] = useState<Vista | null>(null);
  const [error, setError] = useState("");

  const cerrar = () => { setVista(null); setError(""); onCerrar(); };

  const previsualizar = useMutation({
    mutationFn: async (archivo: File): Promise<Vista> => {
      const leido = await leerArchivoClientes(archivo);
      if (!leido.filas.length) throw new Error("Ninguna fila trae ID o teléfono válido, así que no hay clientes para cargar.");
      return { archivo: archivo.name, leido, ...(await enBloques("simular_importacion_clientes", leido)) };
    },
    onMutate: () => { setError(""); setVista(null); },
    onSuccess: setVista,
    onError: (e: Error) => setError(e.message),
  });

  const importar = useMutation({
    mutationFn: (v: Vista) => enBloques("importar_clientes", v.leido),
    onSuccess: (r) => {
      toast.success(`Clientes cargados: ${r.nuevos} nuevos y ${r.actualizados} actualizados.`);
      qc.invalidateQueries({ queryKey: ["investigacion-clientes"] });
      cerrar();
    },
    onError: (e: Error) => { setError(`No se cargaron los clientes: ${e.message}`); qc.invalidateQueries({ queryKey: ["investigacion-clientes"] }); },
  });

  const columnas = vista ? columnasReconocidas(vista.leido.columnas) : [];

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Cargar clientes</DialogTitle>
          <DialogDescription>
            JSON (lista de clientes) o CSV con encabezados. Se reconocen columnas como <em>id</em>, <em>nombre</em>, <em>telefono</em>, <em>email</em>, <em>zona</em>,
            {" "}<em>fecha_registro</em>, <em>ultima_compra</em> y <em>pedidos</em> (también en inglés); el resto se guarda como dato extra. Si un cliente ya existe (mismo ID o teléfono), se actualiza.
          </DialogDescription>
        </DialogHeader>

        <input ref={input} type="file" accept=".json,.csv,.txt,application/json,text/csv" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) previsualizar.mutate(f); e.target.value = ""; }} />
        <Button variant="outline" className="h-auto w-full flex-col gap-1 border-dashed py-6" disabled={previsualizar.isPending} onClick={() => input.current?.click()}>
          <FileUp className="size-6" />
          <span>{previsualizar.isPending ? "Revisando el archivo…" : vista ? "Elegir otro archivo" : "Elegir archivo JSON o CSV"}</span>
        </Button>

        {vista && (
          <div className="space-y-3 text-sm">
            <p className="font-medium">{vista.archivo} · {vista.leido.origen.toUpperCase()} · {vista.leido.total.toLocaleString("es-VE")} filas</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Cifra k="Nuevos" v={vista.nuevos} />
              <Cifra k="Se actualizan" v={vista.actualizados} />
              <Cifra k="Repetidos en el archivo" v={vista.leido.repetidos} />
              <Cifra k="Sin ID ni teléfono" v={vista.leido.sinIdentificar + vista.omitidos} />
            </div>
            {vista.leido.sinTelefono > 0 && <p className="text-xs text-muted-foreground">{vista.leido.sinTelefono} clientes no traen un teléfono válido: se cargan, pero no se les podrá escribir por WhatsApp.</p>}
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Columnas del archivo</p>
              <div className="flex flex-wrap gap-1">
                {columnas.map((c) => <Badge key={c.columna} variant={c.campo ? "default" : "outline"} title={c.campo ? `Se guarda como ${ETIQUETA_CAMPO[c.campo]}` : "Se guarda como dato extra"}>{c.columna}{c.campo && ` → ${ETIQUETA_CAMPO[c.campo]}`}</Badge>)}
              </div>
            </div>
          </div>
        )}

        {error && <p className="flex items-start gap-2 text-sm text-state-error"><CircleAlert className="mt-0.5 size-4 shrink-0" />{error}</p>}

        <DialogFooter>
          <Button variant="ghost" onClick={cerrar}>Cancelar</Button>
          <Button disabled={!vista || importar.isPending} onClick={() => vista && importar.mutate(vista)}>
            {importar.isPending ? "Cargando…" : vista ? `Cargar ${(vista.nuevos + vista.actualizados).toLocaleString("es-VE")} clientes` : "Cargar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Cifra({ k, v }: { k: string; v: number }) {
  return <div className="rounded-lg border p-2"><p className="text-lg font-semibold tabular-nums">{v.toLocaleString("es-VE")}</p><p className="text-xs text-muted-foreground">{k}</p></div>;
}
