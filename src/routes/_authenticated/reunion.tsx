import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Copy, ExternalLink, Link2, RefreshCw, Unlink } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { InformeSemanal } from "@/components/resumen/InformeSemanal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cargarReunion, cargarSemanasReunion, compartirReunion, listarEnlacesReunion, revocarEnlaceReunion } from "@/lib/reunion.functions";
import { semanaReunionActual, sumarDiasReunion } from "@/lib/reunion";
import { formatFecha, formatFechaHora } from "@/lib/format";

const opciones = (semana: string) => queryOptions({ queryKey: ["reunion", semana], queryFn: () => cargarReunion({ data: { semana } }) });
export const Route = createFileRoute("/_authenticated/reunion")({
  validateSearch: (s: Record<string, unknown>) => ({ semana: typeof s["semana"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["semana"]) ? s["semana"] : undefined }),
  loaderDeps: ({ search }) => ({ semana: search.semana }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(opciones(deps.semana ?? semanaReunionActual())),
  head: () => ({ meta: [{ title: "Reunión semanal — Choppi Operations" }, { name: "description", content: "Informe semanal de operaciones, pedidos y comparación entre choppers." }, { property: "og:title", content: "Reunión semanal — Choppi Operations" }, { property: "og:description", content: "Informe semanal de operaciones, pedidos y comparación entre choppers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Reunion,
});

function Reunion() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const semana = search.semana ?? semanaReunionActual();
  const { data: informe } = useSuspenseQuery(opciones(semana));
  const qc = useQueryClient();
  const { data: semanas = [] } = useQuery({ queryKey: ["reunion", "semanas"], queryFn: () => cargarSemanasReunion() });
  const [abierto, setAbierto] = useState(false);
  const [nuevo, setNuevo] = useState<{ url: string; vence: string } | null>(null);
  const { data: enlaces = [] } = useQuery({ queryKey: ["reunion", "enlaces", semana], queryFn: () => listarEnlacesReunion({ data: { semana } }), enabled: abierto });
  const crear = useMutation({ mutationFn: () => compartirReunion({ data: { semana } }), onSuccess: (e) => {
    setNuevo({ url: `${window.location.origin}/resumen-reunion?token=${e.token}`, vence: e.vence_at });
    qc.invalidateQueries({ queryKey: ["reunion", "enlaces", semana] });
  }, onError: () => toast.error("No se pudo crear el enlace.") });
  const revocar = useMutation({ mutationFn: (id: string) => revocarEnlaceReunion({ data: { id } }), onSuccess: () => { setNuevo(null); qc.invalidateQueries({ queryKey: ["reunion", "enlaces", semana] }); toast.success("Enlace revocado."); }, onError: () => toast.error("No se pudo revocar el enlace.") });
  const cambiar = (v: string) => { setNuevo(null); navigate({ search: { semana: v } }); };
  return <AppLayout titulo="Reunión semanal" breadcrumbs={["Resumen", "Operaciones"]} acciones={<Button variant="outline" size="sm" onClick={() => setAbierto(true)}><Link2 />Compartir</Button>}>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-2xl font-bold">Operaciones de la semana</h2><p className="mt-1 text-sm text-muted-foreground">Del {formatFecha(semana)} al {formatFecha(informe.fin)}</p></div><div className="flex flex-wrap items-center gap-2"><Button variant="outline" size="icon" aria-label="Semana anterior" onClick={() => cambiar(sumarDiasReunion(semana,-7))}><ArrowLeft /></Button><Select value={semana} onValueChange={cambiar}><SelectTrigger className="w-64" aria-label="Semana de la reunión"><SelectValue /></SelectTrigger><SelectContent>{[...new Set([semana,semanaReunionActual(),...semanas])].sort().reverse().map((s) => <SelectItem key={s} value={s}>{formatFecha(s)} — {formatFecha(sumarDiasReunion(s,6))}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" aria-label="Semana siguiente" disabled={semana >= semanaReunionActual()} onClick={() => cambiar(sumarDiasReunion(semana,7))}><ArrowRight /></Button><Button variant="ghost" size="icon" aria-label="Actualizar informe" onClick={() => qc.invalidateQueries({ queryKey: ["reunion", semana] })}><RefreshCw /></Button></div></div>
    <InformeSemanal informe={informe} />
    <Dialog open={abierto} onOpenChange={setAbierto}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Compartir reunión semanal</DialogTitle><DialogDescription>Una copia de solo lectura del {formatFecha(semana)} al {formatFecha(informe.fin)}. Cualquier persona con el enlace podrá verla durante 30 días; puedes revocarlo antes. No incluye teléfonos, cédulas ni deudas.</DialogDescription></DialogHeader>
      <Button onClick={() => crear.mutate()} disabled={crear.isPending}><Link2 />{crear.isPending ? "Creando…" : "Crear enlace de esta semana"}</Button>
      {nuevo && <div className="space-y-3 border-y py-4"><Input aria-label="Enlace compartido" value={nuevo.url} readOnly /><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(nuevo.url); toast.success("Enlace copiado."); } catch { toast.error("Selecciona el enlace para copiarlo."); } }}><Copy />Copiar enlace</Button><Button variant="outline" asChild><Link to="/resumen-reunion" search={{ token: nuevo.url.split("token=")[1] ?? "" }} target="_blank" rel="noreferrer"><ExternalLink />Abrir informe</Link></Button></div><p className="text-xs text-muted-foreground">Vence el {formatFechaHora(nuevo.vence)}. Los cambios posteriores no modifican esta copia.</p></div>}
      {!!enlaces.length && <section><h3 className="mb-2 font-semibold">Enlaces de esta semana</h3><ul className="divide-y">{enlaces.map((e) => <li key={e.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm">Creado el {formatFechaHora(e.created_at)}</p><p className="text-xs text-muted-foreground">{e.revocado ? "Revocado" : `Vence el ${formatFechaHora(e.vence_at)}`}</p></div><Button variant="ghost" size="icon" aria-label={`Revocar enlace del ${formatFechaHora(e.created_at)}`} disabled={e.revocado || revocar.isPending} onClick={() => revocar.mutate(e.id)}><Unlink /></Button></li>)}</ul></section>}
    </DialogContent></Dialog>
  </AppLayout>;
}