import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { ListaCasos } from "@/components/bot/ListaCasos";
import { ConsultasBot } from "@/components/bot/ConsultasBot";
import { ProbarBuscador } from "@/components/bot/ProbarBuscador";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PESTANAS = ["casos", "consultas", "probar"] as const;
type Pestana = (typeof PESTANAS)[number];

export const Route = createFileRoute("/_authenticated/bot-casos")({
  validateSearch: (s: Record<string, unknown>) => ({ tab: PESTANAS.includes(s["tab"] as Pestana) ? (s["tab"] as Pestana) : undefined }),
  head: () => ({
    meta: [
      { title: "Casos del bot — Choppi Operations" },
      { name: "description", content: "Base de conocimiento del bot de Slack de Soporte y consultas del equipo." },
      { property: "og:title", content: "Casos del bot — Choppi Operations" },
      { property: "og:description", content: "Base de conocimiento del bot de Slack de Soporte y consultas del equipo." },
    ],
  }),
  component: CasosBot,
});

function CasosBot() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AppLayout titulo="Casos del bot" breadcrumbs={["Inicio", "Casos del bot"]}>
      <Tabs value={tab ?? "casos"} onValueChange={(v) => navigate({ search: { tab: v as Pestana } })} className="space-y-4">
        <TabsList>
          <TabsTrigger value="casos">Casos</TabsTrigger>
          <TabsTrigger value="consultas">Consultas</TabsTrigger>
          <TabsTrigger value="probar">Probar</TabsTrigger>
        </TabsList>
        <TabsContent value="casos"><ListaCasos /></TabsContent>
        <TabsContent value="consultas"><ConsultasBot /></TabsContent>
        <TabsContent value="probar"><ProbarBuscador /></TabsContent>
      </Tabs>
    </AppLayout>
  );
}
