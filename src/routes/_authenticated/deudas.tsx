import { Input } from "@/components/ui/input";
import { AvanceCuota, EfectoAbono, ReiniciarAbonos } from "@/components/deudas/Abonos";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, BarChart3, CalendarClock, CalendarDays, Download, MessageCircle, Plus, Receipt } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import {
  useChoppers, useDebts, usePayments, downloadCsv, CONCEPTOS_DEUDA, CONCEPTO_KIT, ESTADOS_DEUDA, estadoDeudaClase, FILTRO_DEUDAS_ACTIVAS, deudaActiva, isoToday,
  type Debt,
} from "@/lib/operaciones";
import { estadoCuotaClase, type CuotaEstado } from "@/lib/cuotas";
import { useAgendaCobro } from "@/lib/cuotas-datos";
import { AnularPagoDialog, DeudaDialog, PagoDialog } from "@/components/deudas/DeudasDialogs";
import { CalendarioCuotasDialog, ProximaCuota } from "@/components/deudas/CalendarioCuotas";
import { EntregarKitDialog } from "@/components/uniformes/EntregarKitDialog";
import { CobranzaPanel } from "@/components/deudas/CobranzaPanel";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { EstadoVacio } from "@/components/EstadoVacio";
import { KpiCard } from "@/components/panel/Panel";
import { useAuth } from "@/lib/auth";
import { FLOTAS } from "@/lib/flota";
import { formatUSD, formatFecha } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PESTANAS = ["panel", "cobrar", "deudas", "pagos"] as const;
type Pestana = (typeof PESTANAS)[number];
const SIN_FECHAS = "Sin fechas de cobro";

export const Route = createFileRoute("/_authenticated/deudas")({
  validateSearch: (search: Record<string, unknown>): { tab?: Pestana; alerta?: string } =>
    PESTANAS.includes(search["tab"] as Pestana) ? { tab: search["tab"] as Pestana, ...(search["alerta"]==="retirados"?{alerta:"retirados"}:{}) } : {},
  head: () => ({
    meta: [
      { title: "Cobranza — Choppi Operations" },
      { name: "description", content: "Cuotas por cobrar con su fecha, deudas de bolsos, uniformes y adelantos, y pagos de los choppers." },
      { property: "og:title", content: "Cobranza — Choppi Operations" },
      { property: "og:description", content: "Cuotas por cobrar con su fecha, deudas y pagos de los choppers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Cobranza,
});

// Suma días a una fecha ISO (AAAA-MM-DD).
const masDias = (iso: string, dias: number) => {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
};

function Cobranza() {
  const { esAdmin } = useAuth();
  const [entregarKit, setEntregarKit] = useState(false);
  const { tab,alerta } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: deudas } = useDebts();
  const { data: choppers } = useChoppers();
  const [nuevaDeuda, setNuevaDeuda] = useState(false);
  const [abono, setAbono] = useState<{ debtId?: string | undefined } | null>(null);
  const [calendario, setCalendario] = useState<Debt | null>(null);
  const [filtroDeudas, setFiltroDeudas] = useState(alerta==="retirados"?"Retirado con deuda":FILTRO_DEUDAS_ACTIVAS);
  const abrirCalendario = (debtId: string | null) => setCalendario((deudas ?? []).find((d) => d.id === debtId) ?? null);

  const activas = (deudas ?? []).filter((d) => Number(d.saldo) > 0);
  const vencido = activas.reduce((a, d) => a + Number(d.monto_vencido ?? 0), 0);
  const conVencidas = new Set(activas.filter((d) => (d.cuotas_vencidas ?? 0) > 0).map((d) => d.chopper_id)).size;
  const sinFechas = activas.filter((d) => d.numero_cuotas && !d.cuotas_calendario).length;

  return (
    <AppLayout titulo="Cobranza" breadcrumbs={["Inicio", "Cobranza"]}
      acciones={<div className="flex flex-wrap gap-2">
        {esAdmin && <Button variant="outline" size="sm" onClick={() => setEntregarKit(true)}>Entregar kit</Button>}
        <Button variant="outline" size="sm" onClick={() => setAbono({})}><Receipt />Registrar pago</Button>
        <Button size="sm" onClick={() => setNuevaDeuda(true)}><Plus />Nueva deuda</Button>
      </div>}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard titulo="Saldo pendiente" valor={formatUSD(activas.reduce((a, d) => a + Number(d.saldo), 0))} detalle={`${activas.length} deudas con saldo`} />
          <KpiCard titulo="Cuotas vencidas" valor={formatUSD(vencido)} tono={vencido > 0 ? "critico" : "normal"} detalle={`${conVencidas} ${conVencidas === 1 ? "chopper atrasado" : "choppers atrasados"}`} />
          <KpiCard titulo="Retirados con deuda" valor={(deudas ?? []).filter((d) => d.estado_deuda === "Retirado con deuda").length} tono={(deudas ?? []).some((d) => d.estado_deuda === "Retirado con deuda") ? "critico" : "normal"} />
          <button type="button" className="rounded-xl border bg-card p-5 text-left shadow-card transition-colors hover:border-primary/60" onClick={() => { setFiltroDeudas(SIN_FECHAS); navigate({ search: { tab: "deudas" } }); }}>
            <p className="text-sm text-muted-foreground">Deudas sin fechas de cobro</p><p className={`metric-value ${sinFechas ? "text-state-inactivo" : ""}`}>{sinFechas}</p><p className="text-xs text-muted-foreground">Tienen cuotas pero no calendario. Toca para verlas.</p>
          </button>
        </div>

        <Tabs value={tab ?? "panel"} onValueChange={(v) => navigate({ search: { tab: v as Pestana } })}>
          <TabsList>
            <TabsTrigger value="panel"><BarChart3 className="mr-1 h-4 w-4" />Panel</TabsTrigger>
            <TabsTrigger value="cobrar"><CalendarClock className="mr-1 h-4 w-4" />Por cobrar</TabsTrigger>
            <TabsTrigger value="deudas">Deudas</TabsTrigger>
            <TabsTrigger value="pagos">Pagos</TabsTrigger>
          </TabsList>
          <TabsContent value="panel"><CobranzaPanel deudas={deudas} /></TabsContent>
          <TabsContent value="cobrar"><PorCobrar onAbonar={(debtId) => setAbono({ debtId })} onCalendario={abrirCalendario} deudas={deudas} /></TabsContent>
          <TabsContent value="deudas"><TablaDeudas deudas={deudas} filtro={filtroDeudas} onFiltro={setFiltroDeudas} onAbonar={(debtId) => setAbono({ debtId })} onCalendario={setCalendario} /></TabsContent>
          <TabsContent value="pagos"><TablaPagos deudas={deudas} /></TabsContent>
        </Tabs>
      </div>
      {entregarKit && <EntregarKitDialog onCerrar={() => setEntregarKit(false)} />}
      <DeudaDialog abierto={nuevaDeuda} onCerrar={() => setNuevaDeuda(false)} choppers={choppers} />
      <PagoDialog abierto={!!abono} onCerrar={() => setAbono(null)} deudas={deudas} debtId={abono?.debtId} />
      <CalendarioCuotasDialog deuda={calendario && ((deudas ?? []).find((d) => d.id === calendario.id) ?? calendario)} onCerrar={() => setCalendario(null)} />
    </AppLayout>
  );
}

// Agenda de cobro: cuotas vencidas y las que vencen en los próximos días, con acciones para cobrar.
function PorCobrar({ deudas, onAbonar, onCalendario }: { deudas: Debt[] | undefined; onAbonar: (debtId: string) => void; onCalendario: (debtId: string | null) => void }) {
  const enviarWhatsApp = useEnviarWhatsApp();
  const [dias, setDias] = useState("7");
  const hoy = isoToday();
  const { data: cuotas, isLoading, error } = useAgendaCobro(masDias(hoy, Number(dias)));
  const grupos: [string, CuotaEstado[]][] = [
    ["Vencidas", (cuotas ?? []).filter((q) => q.estado === "Vencida")],
    ["Hoy", (cuotas ?? []).filter((q) => q.estado === "Vence hoy")],
    [`Próximos ${dias} días`, (cuotas ?? []).filter((q) => q.estado === "Por cobrar")],
  ];
  const cobrar = (q: CuotaEstado) => {
    const d = (deudas ?? []).find((x) => x.id === q.debt_id);
    enviarWhatsApp({
      telefono: d?.whatsapp ?? null, destinatario: q.chopper_nombre ?? "Chopper", plantilla: "cobro_deuda",
      variables: { nombre: q.chopper_nombre, codigo: q.codigo, concepto: q.concepto, cuotas_pendientes: d?.cuotas_pendientes ?? "", saldo: formatUSD(Number(d?.saldo ?? 0)), proxima_cuota: formatFecha(q.fecha) },
    });
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Cuotas con fecha de cobro. Los abonos se acumulan en orden. Aquí se muestra solo lo que falta por cobrar.</p>
        <Select value={dias} onValueChange={setDias}>
          <SelectTrigger className="w-56" aria-label="Rango de fechas"><SelectValue /></SelectTrigger>
          <SelectContent>{["7", "15", "30"].map((d) => <SelectItem key={d} value={d}>Vencidas y próximos {d} días</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {error && <p role="alert" className="text-destructive">No se pudieron cargar las cuotas.</p>}
      {isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p> : !cuotas?.length ? (
        <EstadoVacio icono={CalendarDays} titulo="Nada por cobrar en este rango" descripcion="No hay cuotas vencidas ni cuotas con fecha en los próximos días. Las deudas sin calendario aparecen en la pestaña Deudas." />
      ) : grupos.filter(([, lista]) => lista.length).map(([titulo, lista]) => (
        <section key={titulo} className="space-y-2">
          <h3 className={`flex items-center gap-2 font-semibold ${titulo === "Vencidas" ? "text-state-error" : ""}`}>
            {titulo === "Vencidas" && <AlertTriangle className="h-4 w-4" />}{titulo} · {lista.length} · {formatUSD(lista.reduce((a, q) => a + Number(q.pendiente), 0))}
          </h3>
          <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-muted"><tr>{["Fecha de cobro", "Chopper", "Deuda", "Cuota", "Por cobrar", "Estado", ""].map((x) => <th key={x} className="p-3">{x}</th>)}</tr></thead>
              <tbody>
                {lista.map((q) => {
                  const total = (deudas ?? []).find((d) => d.id === q.debt_id)?.numero_cuotas;
                  return (
                    <tr key={q.id} className="border-t">
                      <td className="p-3 whitespace-nowrap">{formatFecha(q.fecha)}</td>
                      <td className="p-3 font-semibold"><Link to="/flota/$id" params={{ id: q.chopper_id ?? "" }} className="hover:underline">{q.chopper_nombre}</Link><span className="block text-xs font-normal text-muted-foreground">{q.chopper_codigo}</span></td>
                      <td className="p-3"><span className="font-mono">{q.codigo}</span><span className="block text-xs text-muted-foreground">{q.concepto}</span></td>
                      <td className="p-3 tabular-nums">{q.numero} / {total ?? "—"}</td>
                      <td className="p-3 font-bold tabular-nums">{formatUSD(Number(q.pendiente))}</td>
                      <td className="p-3"><EtiquetaBadge valor={q.estado} clases={estadoCuotaClase} />{q.dias_atraso != null && <span className="block text-xs text-state-error">{q.dias_atraso} {q.dias_atraso === 1 ? "día" : "días"} de atraso</span>}</td>
                      <td className="p-3"><div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => q.debt_id && onAbonar(q.debt_id)}>Abonar</Button>
                        <Button variant="ghost" size="icon" title="Mover fechas" aria-label="Calendario de la deuda" onClick={() => onCalendario(q.debt_id)}><CalendarDays className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" title="Cobrar por WhatsApp" aria-label="Cobrar por WhatsApp" onClick={() => cobrar(q)}><MessageCircle className="h-4 w-4" /></Button>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function TablaDeudas({ deudas, filtro, onFiltro, onAbonar, onCalendario }: { deudas: Debt[] | undefined; filtro: string; onFiltro: (v: string) => void; onAbonar: (debtId: string) => void; onCalendario: (d: Debt) => void }) {
  const { esAdmin } = useAuth();
  const enviarWhatsApp = useEnviarWhatsApp();
  const [flota, setFlota] = useState("Todas");
  const [concepto, setConcepto] = useState("Todos");
  const [busca,setBusca]=useState("");
  const filtradas = (deudas ?? []).filter((d) =>
    [d.chopper_nombre,d.chopper_codigo,d.codigo].join(" ").toLowerCase().includes(busca.trim().toLowerCase()) &&
    (filtro === FILTRO_DEUDAS_ACTIVAS ? deudaActiva(d) : filtro === SIN_FECHAS ? deudaActiva(d) && !!d.numero_cuotas && !d.cuotas_calendario : filtro === "Todas" || d.estado_deuda === filtro)
    && (flota === "Todas" || d.flota === flota) && (concepto === "Todos" || d.concepto === concepto));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Buscar deuda" placeholder="Chopper o código de deuda" className="sm:max-w-64" value={busca} onChange={e=>setBusca(e.target.value)}/>
        <Select value={filtro} onValueChange={onFiltro}><SelectTrigger className="w-52" aria-label="Estado"><SelectValue /></SelectTrigger><SelectContent>{[FILTRO_DEUDAS_ACTIVAS, SIN_FECHAS, "Todas", ...ESTADOS_DEUDA].map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent></Select>
        <Select value={flota} onValueChange={setFlota}><SelectTrigger className="w-44" aria-label="Flota"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Todas">Todas las flotas</SelectItem>{FLOTAS.map((x) => <SelectItem key={x.codigo} value={x.codigo}>{x.nombre}</SelectItem>)}</SelectContent></Select>
        <Select value={concepto} onValueChange={setConcepto}><SelectTrigger className="w-44" aria-label="Concepto"><SelectValue /></SelectTrigger><SelectContent>{["Todos", CONCEPTO_KIT, ...CONCEPTOS_DEUDA].map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent></Select>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => downloadCsv("deudas.csv", filtradas)}><Download />CSV</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-muted"><tr>{["Deuda", "Chopper", "Concepto / bolso", "Cuotas y próxima fecha", "Pagado", "Saldo", "Estado", ""].map((x) => <th key={x} className="p-3">{x}</th>)}</tr></thead>
          <tbody>
            {filtradas.map((d) => (
              <tr key={d.id} className="border-t">
                <td className="p-3 font-mono">{d.codigo}<span className="block text-xs text-muted-foreground">{formatFecha(d.fecha_inicio)}</span></td>
                <td className="p-3 font-semibold"><Link to="/flota/$id" params={{ id: d.chopper_id ?? "" }} className="hover:underline">{d.chopper_nombre}</Link><span className="block text-xs font-normal text-muted-foreground">{d.chopper_codigo} · {d.flota}</span></td>
                <td className="p-3">{d.concepto}{d.estado_bolso && <span className="block text-xs text-muted-foreground">{d.estado_bolso}</span>}</td>
                <td className="p-3">{d.cuotas_pagadas} / {d.numero_cuotas ?? "—"}<AvanceCuota d={d} /><ProximaCuota d={d} /></td>
                <td className="p-3">{formatUSD(d.total_cubierto)}{!!d.cuotas_previas && <span className="block text-xs text-muted-foreground">Incluye {d.cuotas_previas} cuotas previas</span>}</td>
                <td className="p-3 font-bold">{formatUSD(Number(d.saldo))}</td>
                <td className="p-3"><EtiquetaBadge valor={d.estado_deuda} clases={estadoDeudaClase} /></td>
                <td className="p-3"><div className="flex justify-end gap-1">
                  {esAdmin && <ReiniciarAbonos d={d} />}
                  {!!d.numero_cuotas && <Button variant="ghost" size="sm" onClick={() => onCalendario(d)}><CalendarDays className="mr-1 h-4 w-4" />Calendario</Button>}
                  {Number(d.saldo) > 0 && <Button variant="ghost" size="sm" onClick={() => d.id && onAbonar(d.id)}>Abonar</Button>}
                  {Number(d.saldo) > 0 && <Button variant="ghost" size="icon" title="Cobrar por WhatsApp" aria-label="Cobrar por WhatsApp" onClick={() => enviarWhatsApp({ telefono: d.whatsapp, destinatario: d.chopper_nombre ?? "Chopper", plantilla: "cobro_deuda", variables: { nombre: d.chopper_nombre, codigo: d.codigo, concepto: d.concepto, cuotas_pendientes: d.cuotas_pendientes, saldo: formatUSD(Number(d.saldo)), proxima_cuota: d.proxima_cuota ? formatFecha(d.proxima_cuota) : "" } })}><MessageCircle /></Button>}
                </div></td>
              </tr>
            ))}
            {!filtradas.length && <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">{filtro === FILTRO_DEUDAS_ACTIVAS ? "No hay deudas activas. Cambia el filtro a «Todas» para ver las ya saldadas." : "No hay deudas en esta selección."}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TablaPagos({ deudas }: { deudas: Debt[] | undefined }) {
  const { esAdmin } = useAuth();
  const { data: pagos, isLoading, error } = usePayments();
  const [anular, setAnular] = useState<string | null>(null);
  const validos = (pagos ?? []).filter((p) => !p.anulado);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{validos.length} abonos válidos · {formatUSD(validos.reduce((a, p) => a + Number(p.monto), 0))} cobrados · {(pagos ?? []).length - validos.length} anulados</p>
        <Button size="sm" variant="outline" onClick={() => downloadCsv("pagos.csv", pagos ?? [])}><Download />CSV</Button>
      </div>
      {error && <p role="alert" className="text-destructive">No se pudieron cargar los pagos.</p>}
      {isLoading ? <p>Cargando…</p> : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-muted"><tr>{["Fecha", "Deuda / chopper", "Monto", "Método", "Referencia", "Efecto del abono", ""].map((x) => <th className="p-3" key={x}>{x}</th>)}</tr></thead>
            <tbody>
              {pagos?.map((p) => {
                const d = deudas?.find((x) => x.id === p.debt_id);
                return (
                  <tr key={p.id} className={`border-t ${p.anulado ? "text-muted-foreground" : ""}`}>
                    <td className="p-3">{formatFecha(p.fecha)}</td>
                    <td className="p-3">{d?.codigo ?? "—"} · {d ? <Link to="/flota/$id" params={{ id: d.chopper_id ?? "" }} className="hover:underline">{d.chopper_nombre}</Link> : "—"}</td>
                    <td className={`p-3 font-bold ${p.anulado ? "line-through" : ""}`}>{formatUSD(Number(p.monto))}</td>
                    <td className="p-3">{p.metodo}</td>
                    <td className="p-3">{p.referencia || "—"}</td>
                    <td className="p-3"><EfectoAbono p={p} /></td>
                    <td className="p-3">{esAdmin && !p.anulado && <Button variant="ghost" size="sm" onClick={() => setAnular(p.id)}>Anular</Button>}</td>
                  </tr>
                );
              })}
              {!pagos?.length && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Todavía no hay pagos registrados.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <AnularPagoDialog pagoId={anular} onCerrar={() => setAnular(null)} />
    </div>
  );
}
