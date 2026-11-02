import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CircleAlert } from "lucide-react";
import { ThemeToggle } from "@/lib/theme";
import { obtenerTiemposChopper } from "@/lib/tiempos-chopper.functions";
import { TiemposChopperVista } from "@/components/flota/TiemposChopperVista";
import { Skeleton } from "@/components/ui/skeleton";

// Página pública: el chopper ve sus tiempos y pedidos con su enlace personal, solo lectura.
export const Route = createFileRoute("/mis-tiempos/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Mis tiempos — Choppi" },
      { name: "description", content: "Tus tiempos promedio y el detalle de cada pedido." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: MisTiempos,
});

function MisTiempos() {
  const { token } = Route.useParams();
  const obtener = useServerFn(obtenerTiemposChopper);
  const consulta = useQuery({ queryKey: ["mis-tiempos", token], queryFn: () => obtener({ data: { token } }), retry: false, refetchOnWindowFocus: false });
  const d = consulta.data;

  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <img src="/logo.png" alt="Choppi" className="size-9 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{d ? `Hola ${d.nombre}` : "Mis tiempos"}</p>
          <p className="text-xs text-muted-foreground">{d ? <><span className="font-mono">{d.codigo}</span> · tus tiempos y pedidos</> : "Choppi"}</p>
        </div>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-5">
        {consulta.isLoading && <div className="space-y-3"><Skeleton className="h-10 w-56" /><div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div><Skeleton className="h-64 w-full" /></div>}
        {consulta.error && (
          <p className="mx-auto flex max-w-md items-start gap-2 rounded-lg border border-state-error/30 bg-state-error/10 p-3 text-sm text-state-error">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />{consulta.error.message}
          </p>
        )}
        {d && <>
          <TiemposChopperVista datos={d} vehiculo={d.vehiculo} />
          <p className="text-xs text-muted-foreground">Tiempos en minutos. Verde: dentro de la meta; amarillo: entre la meta y el máximo; rojo: por encima del máximo. «Selección de productos» depende de cuántos productos tenga el pedido, por eso se mide con «Min / producto». «Entrega al cliente» se compara con lo esperado para los km de cada pedido. En la tabla puedes deslizar hacia los lados para ver todas las columnas. Si un tiempo no te parece correcto, escríbele a Soporte Choppi.</p>
        </>}
      </main>
    </div>
  );
}
