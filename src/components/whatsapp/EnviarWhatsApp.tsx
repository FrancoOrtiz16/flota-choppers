import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { MessageCircle, Monitor, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { armarMensaje, enlaceWhatsApp, numeroWhatsApp, useConfigWhatsApp, type ClavePlantilla, type ModoWhatsApp } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type PedidoWhatsApp = {
  telefono: string | null | undefined;
  destinatario: string;
  // Plantilla configurada en Configuración con sus variables, o un texto ya armado (p. ej. el feedback revisado).
  plantilla?: ClavePlantilla;
  variables?: Record<string, string | number | null | undefined>;
  texto?: string;
  // Se llama cuando el usuario elige cómo enviar (p. ej. para marcar un feedback como enviado).
  alEnviar?: (modo: ModoWhatsApp) => void;
};

const WhatsAppContext = createContext<(p: PedidoWhatsApp) => void>(() => {});
export const useEnviarWhatsApp = () => useContext(WhatsAppContext);

const CLAVE_MODO = "choppi-whatsapp-modo";
const leerModo = (): ModoWhatsApp | null => { try { const v = localStorage.getItem(CLAVE_MODO); return v === "app" || v === "web" ? v : null; } catch { return null; } };
const guardarModo = (m: ModoWhatsApp) => { try { localStorage.setItem(CLAVE_MODO, m); } catch { /* sin almacenamiento: no pasa nada */ } };

export function WhatsAppProvider({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<PedidoWhatsApp | null>(null);
  const abrir = useCallback((p: PedidoWhatsApp) => {
    if (!numeroWhatsApp(p.telefono)) { toast.error("Ese número de teléfono no es válido para WhatsApp."); return; }
    setPedido(p);
  }, []);
  return (
    <WhatsAppContext.Provider value={abrir}>
      {children}
      <Dialog open={!!pedido} onOpenChange={(o) => !o && setPedido(null)}>
        <DialogContent className="sm:max-w-lg">
          {pedido && <Contenido pedido={pedido} cerrar={() => setPedido(null)} />}
        </DialogContent>
      </Dialog>
    </WhatsAppContext.Provider>
  );
}

function Contenido({ pedido, cerrar }: { pedido: PedidoWhatsApp; cerrar: () => void }) {
  const { data: config, isLoading } = useConfigWhatsApp(!!pedido.plantilla && pedido.texto == null);
  const numero = numeroWhatsApp(pedido.telefono)!;
  const armado = pedido.texto ?? (pedido.plantilla && config ? armarMensaje(config.plantillas[pedido.plantilla] ?? "", pedido.variables ?? {}, config.ajustes) : "");
  const [editado, setEditado] = useState<string | null>(null);
  const texto = editado ?? armado;
  const ultimo = leerModo();

  const enviar = (modo: ModoWhatsApp) => {
    guardarModo(modo);
    const url = enlaceWhatsApp(modo, numero, texto.trim());
    // La app se abre con su propio esquema (whatsapp://); la web, en una pestaña nueva.
    if (modo === "app") window.location.href = url;
    else window.open(url, "_blank", "noopener,noreferrer");
    pedido.alEnviar?.(modo);
    cerrar();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><MessageCircle className="h-5 w-5 text-state-activo" />Enviar por WhatsApp</DialogTitle>
        <DialogDescription>Para {pedido.destinatario} · +{numero}</DialogDescription>
      </DialogHeader>
      <div className="space-y-1">
        <Label htmlFor="wa-texto">Mensaje</Label>
        {isLoading && pedido.texto == null ? <Skeleton className="h-32" /> : (
          <Textarea id="wa-texto" rows={8} value={texto} onChange={(e) => setEditado(e.target.value)} placeholder="Escribe el mensaje (opcional)" />
        )}
        <p className="text-xs text-muted-foreground">Puedes ajustar el texto antes de enviarlo. Los mensajes base se editan en Configuración.</p>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">¿Cómo quieres enviarlo?</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" variant={ultimo === "web" ? "outline" : "default"} className="h-auto flex-col gap-1 py-3" onClick={() => enviar("app")}>
            <span className="flex items-center gap-2"><Smartphone className="h-4 w-4" />WhatsApp App</span>
            <span className="text-xs font-normal opacity-80">Celular o app de escritorio</span>
          </Button>
          <Button type="button" variant={ultimo === "web" ? "default" : "outline"} className="h-auto flex-col gap-1 py-3" onClick={() => enviar("web")}>
            <span className="flex items-center gap-2"><Monitor className="h-4 w-4" />WhatsApp Web</span>
            <span className="text-xs font-normal opacity-80">En el navegador (web.whatsapp.com)</span>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Si la app no se abre, es porque no está instalada en este equipo: usa WhatsApp Web.</p>
      </div>
    </>
  );
}
