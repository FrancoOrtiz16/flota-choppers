import { ListaIncidencias } from "@/components/incidencias/ListaIncidencias";

// Historial de incidencias del chopper (mismo listado que la sección Incidencias, filtrado).
export function IncidenciasChopper({ chopperId }: { chopperId: string }) {
  return <ListaIncidencias chopperId={chopperId} />;
}
