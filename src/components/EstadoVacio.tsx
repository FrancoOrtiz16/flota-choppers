import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";

export function EstadoVacio({
  icono: Icono = Inbox,
  titulo,
  descripcion,
  accion,
  onAccion,
}: {
  icono?: LucideIcon;
  titulo: string;
  descripcion?: string;
  accion?: string;
  onAccion?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card px-6 py-14 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icono className="size-6" aria-hidden />
      </div>
      <p className="text-base font-semibold">{titulo}</p>
      {descripcion && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{descripcion}</p>}
      {accion && onAccion && (
        <Button className="mt-5" onClick={onAccion}>
          {accion}
        </Button>
      )}
    </div>
  );
}
