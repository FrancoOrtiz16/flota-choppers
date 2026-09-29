import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { Proximamente } from "@/components/Proximamente";

export const Route = createFileRoute("/_authenticated/configuracion")({
  head: () => ({
    meta: [
      { title: "Configuración — Choppi Flota" },
      { name: "description", content: "Estándares de tiempo por etapa y listas de opciones." },
      { property: "og:title", content: "Configuración — Choppi Flota" },
      { property: "og:description", content: "Estándares de tiempo por etapa y listas de opciones." },
    ],
  }),
  component: Configuracion,
});

function Configuracion() {
  return (
    <AppLayout titulo="Configuración" breadcrumbs={["Inicio", "Configuración"]}>
      <Proximamente fase="fase 5" detalle="Estándares de tiempo por etapa y listas de opciones." />
    </AppLayout>
  );
}
