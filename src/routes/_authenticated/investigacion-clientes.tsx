import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { DashboardInvestigacion } from "@/components/clientes/DashboardInvestigacion";
import { ListaClientes } from "@/components/clientes/ListaClientes";
import { ColaWhatsApp, useColaEncuesta } from "@/components/clientes/ColaWhatsApp";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PESTANAS = ["dashboard", "clientes", "cola"] as const;
type Pestana = (typeof PESTANAS)[number];

export const Route = createFileRoute("/_authenticated/investigacion-clientes")({
  validateSearch: (s: Record<string, unknown>) => ({ tab: PESTANAS.includes(s["tab"] as Pestana) ? (s["tab"] as Pestana) : undefined }),
  head: () => ({
    meta: [
      { title: "Investigación de clientes — Choppi Operations" },
      { name: "description", content: "Por qué los usuarios no han comprado: encuesta por WhatsApp, dashboard y registro de clientes." },
    ],
  }),
  component: InvestigacionClientes,
});

function InvestigacionClientes() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const ir = (t: Pestana) => navigate({ search: { tab: t } });
  const cola = useColaEncuesta();
  const ponerEnCola = (ids: string[]) => {
    const n = cola.agregar(ids);
    toast.success(n ? `${n.toLocaleString("es-VE")} ${n === 1 ? "cliente agregado" : "clientes agregados"} a la cola.` : "Esos clientes ya estaban en la cola.");
    ir("cola");
  };
  return (
    <AppLayout titulo="Investigación de clientes" breadcrumbs={["Inicio", "Clientes", "Investigación de clientes"]}>
      <Tabs value={tab ?? "dashboard"} onValueChange={(v) => ir(v as Pestana)} className="space-y-4">
        <TabsList>
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="clientes">Clientes</TabsTrigger>
          <TabsTrigger value="cola">Cola de envío</TabsTrigger>
        </TabsList>
        <TabsContent value="dashboard"><DashboardInvestigacion irAClientes={() => ir("clientes")} /></TabsContent>
        <TabsContent value="clientes"><ListaClientes alPonerEnCola={ponerEnCola} /></TabsContent>
        {/* Siempre montada: la cola sigue corriendo aunque se cambie de pestaña. */}
        <TabsContent value="cola" forceMount className="data-[state=inactive]:hidden"><ColaWhatsApp cola={cola} irAClientes={() => ir("clientes")} /></TabsContent>
      </Tabs>
    </AppLayout>
  );
}
