import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Slack } from "lucide-react";
import { toast } from "sonner";
import { enviarTiemposHoySlack } from "@/lib/slack.functions";
import { Button } from "@/components/ui/button";

// Un botón: publica en Slack los tiempos por etapa de los entregados hoy (general con desglose por chopper, o de un chopper).
export function EnviarSlack({ chopperId, className }: { chopperId?: string; className?: string }) {
  const enviarFn = useServerFn(enviarTiemposHoySlack);
  const enviar = useMutation({
    mutationFn: () => enviarFn({ data: { chopperId } }),
    onSuccess: (r) =>
      toast.success(
        r.pedidos
          ? `Enviado a Slack: ${r.pedidos} pedidos entregados hoy`
          : "Enviado a Slack: aún no hay entregados hoy",
      ),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Button
      variant="outline"
      className={className}
      disabled={enviar.isPending}
      onClick={() => enviar.mutate()}
      title={
        chopperId
          ? "Publica en Slack los tiempos de hoy de este chopper, pedido por pedido"
          : "Publica en Slack los tiempos por etapa de los entregados hoy, con el detalle por chopper"
      }
    >
      <Slack className="mr-1 h-4 w-4" />
      {enviar.isPending ? "Enviando…" : "Enviar hoy a Slack"}
    </Button>
  );
}
