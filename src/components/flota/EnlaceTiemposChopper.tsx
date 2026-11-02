import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { EnlacePublico } from "@/components/EnlacePublico";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Enlace personal para que el chopper vea sus tiempos y pedidos sin entrar al panel (/mis-tiempos/<token>).
export function EnlaceTiemposChopper({ chopperId }: { chopperId: string }) {
  const qc = useQueryClient();
  const enviarWhatsApp = useEnviarWhatsApp();
  const [abierto, setAbierto] = useState(false);
  const clave = ["choppers", chopperId, "token-tiempos"];
  const { data: chopper } = useQuery({
    queryKey: clave,
    enabled: abierto,
    queryFn: async () => {
      const { data, error } = await supabase.from("choppers").select("nombre, whatsapp, token_tiempos").eq("id", chopperId).single();
      if (error) throw error;
      return data;
    },
  });
  const enlace = chopper ? `${window.location.origin}/mis-tiempos/${chopper.token_tiempos}` : "";

  const cambiar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("choppers").update({ token_tiempos: crypto.randomUUID() }).eq("id", chopperId).select("token_tiempos").single();
      if (error) throw error;
      return data.token_tiempos;
    },
    onSuccess: (nuevo) => { qc.setQueryData(clave, (c: typeof chopper) => c && { ...c, token_tiempos: nuevo }); toast.success("Enlace nuevo creado. El anterior ya no funciona."); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo cambiar el enlace."),
  });

  return (
    <>
      <Button variant="outline" onClick={() => setAbierto(true)}><Link2 className="mr-1 h-4 w-4" />Enlace para el chopper</Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="sm:max-w-lg [&>*]:min-w-0">
          <DialogHeader><DialogTitle>Tiempos y pedidos del chopper</DialogTitle></DialogHeader>
          <EnlacePublico
            titulo="Enlace personal"
            descripcion="Con este enlace el chopper ve lo mismo que esta pestaña (promedios del mes y detalle de cada pedido), sin poder editar nada. Deja de funcionar si pasa a «Retirado»."
            enlace={enlace}
            onWhatsApp={chopper?.whatsapp ? () => { setAbierto(false); enviarWhatsApp({ telefono: chopper.whatsapp, destinatario: chopper.nombre, plantilla: "tiempos_chopper", variables: { nombre: chopper.nombre, enlace } }); } : undefined}
            onCambiar={() => cambiar.mutateAsync()}
            cambiando={cambiar.isPending}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
