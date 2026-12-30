import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { LockKeyhole, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InformeSemanal } from "@/components/resumen/InformeSemanal";
import { leerReunionCompartida } from "@/lib/reunion.functions";
import { formatFecha, formatFechaHora } from "@/lib/format";

const opciones = (token: string) => queryOptions({ queryKey: ["reunion-publica", token], queryFn: () => /^[0-9a-f]{64}$/.test(token) ? leerReunionCompartida({ data: { token } }) : Promise.resolve(null), staleTime: 0, retry: false });
export const Route = createFileRoute("/resumen-reunion")({
  validateSearch: (s: Record<string, unknown>) => ({ token: typeof s["token"] === "string" ? s["token"] : "" }),
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(opciones(deps.token)),
  head: () => ({ meta: [{ title: "Informe semanal compartido — Choppi Operations" }, { name: "description", content: "Informe de operaciones semanal de Choppi: pedidos, entregas y comparación por chopper." }, { property: "og:title", content: "Informe semanal compartido — Choppi Operations" }, { property: "og:description", content: "Informe de operaciones semanal de Choppi: pedidos, entregas y comparación por chopper." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "referrer", content: "no-referrer" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: InformeCompartido,
});

function InformeCompartido() {
  const { token } = Route.useSearch();
  const { data: informe } = useSuspenseQuery(opciones(token));
  if (!informe) return <main className="flex min-h-screen items-center justify-center bg-background p-6"><div className="max-w-md text-center"><LockKeyhole className="mx-auto mb-5 size-10 text-muted-foreground"/><h1 className="text-2xl font-bold">Enlace no disponible</h1><p className="mt-3 text-muted-foreground">Este enlace venció, fue revocado o no es válido. Solicita uno nuevo al equipo de Choppi.</p></div></main>;
  return <div className="min-h-screen bg-background"><header className="border-b bg-card"><div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-8"><div className="flex items-center gap-3"><img src="/logo.png" alt="Choppi" className="size-10"/><span className="font-bold">Choppi Operations</span></div><Button variant="outline" size="sm" onClick={() => window.print()}><Printer />Imprimir</Button></div></header><main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-8"><div className="border-b pb-6"><p className="mb-2 text-sm font-semibold text-primary">REUNIÓN SEMANAL · OPERACIONES</p><h1 className="text-3xl font-bold">Resumen de pedidos</h1><p className="mt-2 text-muted-foreground">Del {formatFecha(informe.semana)} al {formatFecha(informe.fin)}</p><p className="mt-2 text-xs text-muted-foreground">Copia al {formatFechaHora(informe.compartido_at)} · Solo lectura</p></div><InformeSemanal informe={informe} /></main></div>;
}