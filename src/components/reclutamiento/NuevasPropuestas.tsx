import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Link as LinkIcon, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PostulacionForm } from "./PostulacionForm";
import { crearPropuesta } from "@/lib/postulacion.functions";

export function NuevasPropuestas() {
  const [nuevo, setNuevo] = useState(false);
  const [enlace, setEnlace] = useState("");
  const [guardando, setGuardando] = useState(false);
  const guardar = useServerFn(crearPropuesta);
  const qc = useQueryClient();
  return <>
    <Button onClick={() => setNuevo(true)}><UserPlus className="mr-2 size-4" />Añadir propuesta</Button>
    <Button variant="outline" onClick={() => setEnlace("https://flota-choppers.lovable.app/postular")}><LinkIcon className="mr-2 size-4" />Compartir formulario</Button>
    <Dialog open={nuevo} onOpenChange={setNuevo}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Añadir propuesta</DialogTitle></DialogHeader><PostulacionForm guardando={guardando} onSubmit={async (data) => {
      setGuardando(true);
      try { await guardar({ data }); await qc.invalidateQueries({ queryKey: ["reclutamiento"] }); setNuevo(false); toast.success("Propuesta añadida"); }
      finally { setGuardando(false); }
    }} /></DialogContent></Dialog>
    <Dialog open={!!enlace} onOpenChange={(o) => { if (!o) setEnlace(""); }}><DialogContent><DialogHeader><DialogTitle>Compartir formulario</DialogTitle></DialogHeader>
      <Input aria-label="Enlace de postulación" readOnly value={enlace} onFocus={(e) => e.target.select()} />
      <div className="flex flex-wrap gap-2"><Button onClick={async () => { try { await navigator.clipboard.writeText(enlace); toast.success("Enlace copiado"); } catch { toast.error("Selecciona y copia el enlace"); } }}><Copy className="mr-2 size-4" />Copiar enlace</Button><Button variant="outline" asChild><a href="/postular" target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 size-4" />Ver formulario</a></Button></div>
    </DialogContent></Dialog>
  </>;
}