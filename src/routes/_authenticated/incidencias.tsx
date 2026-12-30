import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { ListaIncidencias } from "@/components/incidencias/ListaIncidencias";
import { CasosCalificacion } from "@/components/calidad/CasosCalificacion";
import { useCasosAbiertos } from "@/lib/calidad";
import { Reasignaciones } from "@/components/calidad/Reasignaciones";
import { Reconocimiento } from "@/components/calidad/Reconocimiento";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PESTANAS = ["incidencias", "casos", "reasignaciones", "g10"] as const;
type Pestana = (typeof PESTANAS)[number];

export const Route = createFileRoute("/_authenticated/incidencias")({
  validateSearch: (s: Record<string, unknown>) => ({ tab: PESTANAS.includes(s["tab"] as Pestana) ? (s["tab"] as Pestana) : undefined }),
  head: () => ({
    meta: [
      { title: "Incidencias y calidad — Choppi Operations" },
      { name: "description", content: "Incidencias del Anexo G, casos de calificación baja, reasignaciones y reconocimiento a choppers fijos." },
      { property: "og:title", content: "Incidencias y calidad — Choppi Operations" },
      { property: "og:description", content: "Incidencias del Anexo G, casos de calificación baja, reasignaciones y reconocimiento a choppers fijos." },
    ],
  }),
  component: Incidencias,
});

function Incidencias() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: abiertos } = useCasosAbiertos();
  return (
    <AppLayout titulo="Incidencias y calidad" breadcrumbs={["Inicio", "Incidencias"]}>
      <Tabs value={tab ?? "incidencias"} onValueChange={(v) => navigate({ search: { tab: v as Pestana } })} className="space-y-4">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="incidencias">Incidencias</TabsTrigger>
          <TabsTrigger value="casos" className="gap-1.5">Calificaciones bajas{!!abiertos && <span className="rounded-full bg-state-error px-1.5 text-xs font-semibold text-white">{abiertos}</span>}</TabsTrigger>
          <TabsTrigger value="reasignaciones">Reasignaciones</TabsTrigger>
          <TabsTrigger value="g10">Reconocimiento</TabsTrigger>
        </TabsList>
        <TabsContent value="incidencias"><ListaIncidencias /></TabsContent>
        <TabsContent value="casos"><CasosCalificacion /></TabsContent>
        <TabsContent value="reasignaciones"><Reasignaciones /></TabsContent>
        <TabsContent value="g10"><Reconocimiento /></TabsContent>
      </Tabs>
    </AppLayout>
  );
}
