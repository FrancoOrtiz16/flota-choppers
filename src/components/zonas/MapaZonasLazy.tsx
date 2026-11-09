import { lazy, Suspense, useEffect, useState, type ComponentProps } from "react";
import { Skeleton } from "@/components/ui/skeleton";

// Leaflet usa window: el mapa se carga solo en el navegador y después de montar.
const Mapa = lazy(() => import("@/components/zonas/MapaZonas"));

export function MapaZonasLazy(props: ComponentProps<typeof Mapa>) {
  const [listo, setListo] = useState(false);
  useEffect(() => setListo(true), []);
  const alto = props.alto ?? "h-[420px]";
  if (!listo) return <Skeleton className={`${alto} w-full`} />;
  return <Suspense fallback={<Skeleton className={`${alto} w-full`} />}><Mapa {...props} /></Suspense>;
}
