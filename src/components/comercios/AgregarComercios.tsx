import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ZONAS_COMERCIO, nombresComercios, type Comercio } from "@/lib/comercios";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SIN_ZONA = "__sin";

// Agrega comercios que todavía no tienen pedidos: uno por línea (se puede pegar una columna de Excel).
// Los que ya existen se saltan; la ficha (dirección, horario, contacto, notas) se completa después.
export function AgregarComercios({ existentes }: { existentes: Comercio[] }) {
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [zona, setZona] = useState(SIN_ZONA);
  const { nuevos, repetidos, parecidos } = nombresComercios(texto, existentes);

  const guardar = useMutation({
    mutationFn: async () => {
      if (!nuevos.length) throw new Error("No hay comercios nuevos para agregar.");
      const { data, error } = await supabase.from("comercios")
        .upsert(nuevos.map((nombre) => ({ nombre, zona: zona === SIN_ZONA ? null : zona })), { onConflict: "nombre", ignoreDuplicates: true })
        .select("id");
      if (error) throw new Error(error.message.includes("row-level security") ? "No tienes permiso para agregar comercios." : "No se pudieron agregar los comercios.");
      return data?.length ?? 0;
    },
    onSuccess: (n) => {
      toast.success(n === 1 ? "1 comercio agregado" : `${n} comercios agregados`);
      qc.invalidateQueries({ queryKey: ["comercios"] });
      setTexto("");
      setAbierto(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <Button onClick={() => setAbierto(true)}><Plus className="mr-1 h-4 w-4" />Agregar comercios</Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Agregar comercios</DialogTitle>
            <DialogDescription>
              Un comercio por línea; puedes pegar una columna de Excel. Escribe el nombre igual que llega en los pedidos: así sus pedidos se suman a la misma ficha.
            </DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
            <div className="space-y-1">
              <Label htmlFor="comercios-nombres">Comercios</Label>
              <Textarea id="comercios-nombres" className="min-h-40" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={"Mercato\nLuvebras Sebucán\nPlaza's Valle Arriba"} />
            </div>
            <div className="space-y-1">
              <Label>Zona</Label>
              <Select value={zona} onValueChange={setZona}>
                <SelectTrigger aria-label="Zona"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value={SIN_ZONA}>Sin zona (se asigna en cada ficha)</SelectItem>{ZONAS_COMERCIO.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1 text-sm">
              <p>{nuevos.length === 1 ? "1 comercio nuevo" : `${nuevos.length} comercios nuevos`}{repetidos.length > 0 && <span className="text-muted-foreground"> · {repetidos.length} ya existen y se saltan</span>}</p>
              {parecidos.length > 0 && (
                <p className="text-state-inactivo">
                  Revisa si no son el mismo comercio escrito distinto: {parecidos.map((p) => `«${p.nuevo}» ≈ «${p.existente}»`).join(", ")}.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAbierto(false)}>Cancelar</Button>
              <Button type="submit" disabled={!nuevos.length || guardar.isPending}>{guardar.isPending ? "Agregando…" : "Agregar"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
