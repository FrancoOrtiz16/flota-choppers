import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Copy, Link2, MessageCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Enlace público personal (entrega de documentos, tiempos del chopper…): copiar, enviar por WhatsApp y cambiarlo.
// Cambiarlo invalida el anterior (por si se compartió con quien no debía).
export function EnlacePublico({ titulo, descripcion, enlace, onWhatsApp, onCambiar, cambiando }: {
  titulo: string;
  descripcion: ReactNode;
  enlace: string;
  onWhatsApp?: (() => void) | undefined;
  onCambiar: () => Promise<unknown>;
  cambiando: boolean;
}) {
  const [confirmar, setConfirmar] = useState(false);
  async function copiar() {
    try { await navigator.clipboard.writeText(enlace); toast.success("Enlace copiado."); } catch { toast.error("No se pudo copiar; selecciónalo y cópialo a mano."); }
  }
  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
      <p className="flex items-center gap-2 text-sm font-medium"><Link2 className="h-4 w-4 text-primary" />{titulo}</p>
      <p className="text-xs text-muted-foreground">{descripcion}</p>
      <div className="flex min-w-0 gap-2">
        <Input readOnly value={enlace} placeholder="Cargando…" className="h-8 min-w-0 flex-1 text-xs" onFocus={(e) => e.target.select()} />
        <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={!enlace} onClick={copiar}><Copy className="mr-1 h-3.5 w-3.5" />Copiar</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {onWhatsApp && <Button type="button" size="sm" variant="outline" disabled={!enlace} onClick={onWhatsApp}><MessageCircle className="mr-1 h-3.5 w-3.5" />Enviar por WhatsApp</Button>}
        {confirmar ? <>
          <Button type="button" size="sm" variant="destructive" disabled={cambiando} onClick={() => void onCambiar().then(() => setConfirmar(false), () => {})}>{cambiando ? "Cambiando…" : "Sí, crear uno nuevo"}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmar(false)}>Cancelar</Button>
        </> : <Button type="button" size="sm" variant="ghost" disabled={!enlace} onClick={() => setConfirmar(true)}><RefreshCw className="mr-1 h-3.5 w-3.5" />Cambiar enlace</Button>}
      </div>
    </div>
  );
}
