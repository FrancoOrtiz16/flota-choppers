import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { Proximamente } from "@/components/Proximamente";

export const Route = createFileRoute("/_authenticated/mapas")({
  head: () => ({
    meta: [
      { title: "Mapas — Choppi Flota" },
      { name: "description", content: "Cobertura por hora y horario semanal de cada chopper." },
      { property: "og:title", content: "Mapas — Choppi Flota" },
      { property: "og:description", content: "Cobertura por hora y horario semanal de cada chopper." },
    ],
  }),
  component: Mapas,
});

function Mapas() {
  return (
    <AppLayout titulo="Mapas" breadcrumbs={["Inicio", "Mapas"]}>
      <Proximamente fase="fase 3" detalle="Cobertura por hora y horario semanal de cada chopper." />
    </AppLayout>
  );
}
