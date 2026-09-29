import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { Proximamente } from "@/components/Proximamente";

export const Route = createFileRoute("/_authenticated/deudas")({
  head: () => ({
    meta: [
      { title: "Bolsos y Deudas — Choppi Flota" },
      { name: "description", content: "Control de bolsos, deudas en dólares y saldos de las motos." },
      { property: "og:title", content: "Bolsos y Deudas — Choppi Flota" },
      { property: "og:description", content: "Control de bolsos, deudas en dólares y saldos de las motos." },
    ],
  }),
  component: Deudas,
});

function Deudas() {
  return (
    <AppLayout titulo="Bolsos y Deudas" breadcrumbs={["Inicio", "Bolsos y Deudas"]}>
      <Proximamente fase="fase 4" detalle="Control de bolsos, deudas en dólares y saldos de las motos." />
    </AppLayout>
  );
}
