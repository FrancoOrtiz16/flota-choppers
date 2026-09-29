import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { Proximamente } from "@/components/Proximamente";

export const Route = createFileRoute("/_authenticated/turnos")({
  head: () => ({
    meta: [
      { title: "Turnos — Choppi Flota" },
      { name: "description", content: "Catálogo de turnos con horas, breaks y horas efectivas." },
      { property: "og:title", content: "Turnos — Choppi Flota" },
      { property: "og:description", content: "Catálogo de turnos con horas, breaks y horas efectivas." },
    ],
  }),
  component: Turnos,
});

function Turnos() {
  return (
    <AppLayout titulo="Turnos" breadcrumbs={["Inicio", "Turnos"]}>
      <Proximamente fase="fase 2" detalle="Catálogo de turnos con horas, breaks y horas efectivas." />
    </AppLayout>
  );
}
