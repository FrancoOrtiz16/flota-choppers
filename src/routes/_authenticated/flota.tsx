import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { Proximamente } from "@/components/Proximamente";

export const Route = createFileRoute("/_authenticated/flota")({
  validateSearch: (search: Record<string, unknown>) => ({ q: typeof search["q"] === "string" ? (search["q"] as string) : undefined }),
  head: () => ({
    meta: [
      { title: "Flota — Choppi Flota" },
      { name: "description", content: "Registro de choppers, estados, horarios semanales y ficha individual." },
      { property: "og:title", content: "Flota — Choppi Flota" },
      { property: "og:description", content: "Registro de choppers, estados, horarios semanales y ficha individual." },
    ],
  }),
  component: Flota,
});

function Flota() {
  return (
    <AppLayout titulo="Flota" breadcrumbs={["Inicio", "Flota"]}>
      <Proximamente fase="fase 2" detalle="Registro de choppers, estados, horarios semanales y ficha individual." />
    </AppLayout>
  );
}
