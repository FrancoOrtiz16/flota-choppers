import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import { fechaLarga, saludo } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: "Resumen — Choppi Flota" },
      { name: "description", content: "Resumen operativo de la flota de choppers." },
      { property: "og:title", content: "Resumen — Choppi Flota" },
      { property: "og:description", content: "Resumen operativo de la flota de choppers." },
    ],
  }),
  component: Resumen,
});

function Resumen() {
  const { perfil } = useAuth();

  return (
    <AppLayout titulo="Resumen" breadcrumbs={["Inicio"]}>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-semibold">
            {saludo()}, {perfil?.nombre || "bienvenido"}
          </h2>
          <p className="text-sm text-muted-foreground first-letter:uppercase">{fechaLarga()}</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Estado de la aplicación</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <p>
              Fase 1 lista: diseño, navegación, acceso, usuarios, roles e historial de cambios. Las
              tarjetas de alerta y los indicadores de este resumen se activan en la fase 6, cuando ya
              existan flota, deudas y pedidos.
            </p>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
