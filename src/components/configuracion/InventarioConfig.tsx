import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { traducirErrorStock, useUbicaciones } from "@/lib/stock";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

// Puntos de reposición (p. ej. Guarenas-Guatire): un depósito aparte de la sede que entrega a los choppers de la zona.
// Desactivado, no aparece en los movimientos ni recibe stock. Los buffers de Soporte se administran en Stock → Soporte.
export function InventarioConfig() {
  const { esAdmin } = useAuth();
  const { data: ubicaciones } = useUbicaciones();
  const cambiar = useMutation({
    mutationFn: async ({ id, activo }: { id: string; activo: boolean }) => {
      const { error } = await supabase.from("stock_ubicaciones").update({ activo }).eq("id", id);
      if (error) throw new Error(traducirErrorStock(error.message));
    },
    onSuccess: (_, v) => toast.success(v.activo ? "Punto activado" : "Punto desactivado"),
    onError: (e: Error) => toast.error(e.message),
  });
  const puntos = (ubicaciones ?? []).filter((u) => u.tipo === "Punto");
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Inventario</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Un punto de reposición guarda stock fuera de la sede para entregar a los choppers de su
          zona. Mientras esté desactivado no se le pueden mover productos. Los buffers de Soporte se
          crean en Stock → Soporte.
        </p>
      </div>
      <Card className="divide-y">
        {puntos.map((u) => (
          <div key={u.id} className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{u.nombre}</p>
              <p className="text-sm text-muted-foreground">
                {u.activo ? "Activo: aparece en Sede y en las entregas" : "Desactivado"}
              </p>
            </div>
            <Switch
              checked={u.activo}
              disabled={!esAdmin || cambiar.isPending}
              onCheckedChange={(activo) => cambiar.mutate({ id: u.id, activo })}
              aria-label={`Activar ${u.nombre}`}
            />
          </div>
        ))}
        {!puntos.length && (
          <p className="p-4 text-sm text-muted-foreground">No hay puntos de reposición.</p>
        )}
      </Card>
    </div>
  );
}
