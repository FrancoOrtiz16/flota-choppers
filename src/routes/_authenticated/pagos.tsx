import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { Proximamente } from "@/components/Proximamente";

export const Route = createFileRoute("/_authenticated/pagos")({
  head: () => ({
    meta: [
      { title: "Pagos — Choppi Flota" },
      { name: "description", content: "Registro de abonos y control de cuotas pagadas." },
      { property: "og:title", content: "Pagos — Choppi Flota" },
      { property: "og:description", content: "Registro de abonos y control de cuotas pagadas." },
    ],
  }),
  component: Pagos,
});

function Pagos() {
  return (
    <AppLayout titulo="Pagos" breadcrumbs={["Inicio", "Pagos"]}>
      <Proximamente fase="fase 4" detalle="Registro de abonos y control de cuotas pagadas." />
    </AppLayout>
  );
}
