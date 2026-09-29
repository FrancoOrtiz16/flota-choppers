import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { Proximamente } from "@/components/Proximamente";

export const Route = createFileRoute("/_authenticated/feedback")({
  head: () => ({
    meta: [
      { title: "Feedback — Choppi Flota" },
      { name: "description", content: "Tiempos por pedido y feedback individual para cada chopper." },
      { property: "og:title", content: "Feedback — Choppi Flota" },
      { property: "og:description", content: "Tiempos por pedido y feedback individual para cada chopper." },
    ],
  }),
  component: Feedback,
});

function Feedback() {
  return (
    <AppLayout titulo="Feedback" breadcrumbs={["Inicio", "Feedback"]}>
      <Proximamente fase="fase 5" detalle="Tiempos por pedido y feedback individual para cada chopper." />
    </AppLayout>
  );
}
