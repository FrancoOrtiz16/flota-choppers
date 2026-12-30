import { AvanceCuota, EfectoAbono, ReiniciarAbonos } from "@/components/deudas/Abonos";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, MessageCircle, Plus, Receipt, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFecha, formatUSD } from "@/lib/format";
import { ESTADOS_BOLSO, estadoDeudaClase, traducirErrorDeuda, type Debt } from "@/lib/operaciones";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { AnularPagoDialog, DeudaDialog, PagoDialog } from "@/components/deudas/DeudasDialogs";
import { CalendarioCuotasDialog, ProximaCuota } from "@/components/deudas/CalendarioCuotas";
import { EntregarKitDialog } from "@/components/uniformes/EntregarKitDialog";
import { HistorialKits } from "@/components/uniformes/HistorialKits";
import { EstadoVacio } from "@/components/EstadoVacio";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Deudas y pagos de un chopper en moto. Saldos, cuotas y estado vienen calculados de debts_resumen.
export function DeudasChopper({
  destacada,
  chopperId,
  vehiculo,
  estado,
}: {
  destacada?: string | undefined;
  chopperId: string;
  vehiculo: string | null;
  estado: string | null;
}) {
  // Los carros no tienen bolso (mochila): sin columna ni selector de estado del bolso.
  const conBolso = vehiculo !== "Carro";
  const { esAdmin } = useAuth();
  const enviarWhatsApp = useEnviarWhatsApp();
  const [entregarKit, setEntregarKit] = useState(false);
  const [nuevaDeuda, setNuevaDeuda] = useState(false);
  const [abono, setAbono] = useState<{ debtId?: string | undefined } | null>(null);
  const [anular, setAnular] = useState<string | null>(null);
  const [calendario, setCalendario] = useState<Debt | null>(null);

  const { data: deudas, isLoading } = useQuery({
    queryKey: ["debts", "chopper", chopperId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("debts_resumen")
        .select("*")
        .eq("chopper_id", chopperId)
        .order("fecha_inicio", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const ids = (deudas ?? []).map((d) => d.id ?? "").filter(Boolean);
  const { data: pagos } = useQuery({
    queryKey: ["payments", "chopper", chopperId, ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("movimientos_abonos")
        .select("*")
        .in("debt_id", ids)
        .order("fecha", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const cambiarBolso = useMutation({
    mutationFn: async ({ id, estado }: { id: string; estado: string }) => {
      const { error } = await supabase.from("debts").update({ estado_bolso: estado }).eq("id", id);
      if (error) throw new Error(traducirErrorDeuda(error.message));
    },
    onSuccess: () => toast.success("Estado del bolso actualizado"),
    onError: (e: Error) => toast.error(e.message),
  });

  const lista = [...(deudas ?? [])].sort((a,b)=>Number(b.codigo===destacada)-Number(a.codigo===destacada));
  const saldo = lista.reduce((a, d) => a + Number(d.saldo ?? 0), 0);
  const pagado = lista.reduce((a, d) => a + Number(d.total_cubierto ?? 0), 0);
  const cuotasPend = lista.reduce((a, d) => a + Number(d.cuotas_pendientes ?? 0), 0);
  const vencido = lista.reduce((a, d) => a + Number(d.monto_vencido ?? 0), 0);
  const proxima = lista.filter((d) => Number(d.saldo) > 0 && d.proxima_cuota).sort((a, b) => (a.proxima_cuota ?? "").localeCompare(b.proxima_cuota ?? ""))[0];
  const codigoDeuda = (id: string) => lista.find((d) => d.id === id)?.codigo ?? "—";

  if (isLoading) return <Card className="p-5 text-sm text-muted-foreground">Cargando deudas…</Card>;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">Saldo pendiente</p>
          <p className={`metric-value ${saldo > 0 ? "text-state-error" : ""}`}>
            {formatUSD(saldo)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">Total cubierto</p>
          <p className="metric-value">{formatUSD(pagado)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">Cuotas pendientes</p>
          <p className="metric-value">{cuotasPend}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted-foreground">Por cobrar</p>
          <p className={`metric-value ${vencido > 0 ? "text-state-error" : ""}`}>{vencido > 0 ? `${formatUSD(vencido)} vencido` : proxima ? formatFecha(proxima.proxima_cuota) : "—"}</p>
          <p className="text-xs text-muted-foreground">
            {proxima ? `Próxima cuota: ${formatFecha(proxima.proxima_cuota)} · ${formatUSD(Number(proxima.proxima_cuota_monto))}` : "Sin cuotas por cobrar con fecha"}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {lista.length} deudas · {(pagos ?? []).filter((p) => !p.anulado).length} abonos válidos
        </p>
        <div className="flex flex-wrap gap-2">
          {esAdmin && (vehiculo === "Moto" || vehiculo === "Ambos") && estado !== "Retirado" && (
            <Button variant="outline" onClick={() => setEntregarKit(true)}>Entregar kit</Button>
          )}
          <Button variant="outline" disabled={saldo <= 0} onClick={() => setAbono({})}>
            <Receipt className="mr-1 h-4 w-4" />
            Registrar abono
          </Button>
          <Button onClick={() => setNuevaDeuda(true)}>
            <Plus className="mr-1 h-4 w-4" />
            Nueva deuda
          </Button>
        </div>
      </div>

      {!lista.length ? (
        <EstadoVacio
          icono={Wallet}
          titulo="Sin deudas"
          descripcion="Registra aquí bolsos, camisas, chaquetas, adelantos, daños a mercancía o merma de stock con su plan de cuotas."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-muted">
              <tr>
                {[
                  "Deuda",
                  "Concepto",
                  ...(conBolso ? ["Estado del bolso"] : []),
                  "Cuotas",
                  "Pagado",
                  "Saldo",
                  "Estado",
                  "",
                ].map((x) => (
                  <th key={x} className="p-3">
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lista.map((d) => (
                <tr key={d.id} className={d.codigo===destacada?"border-t bg-primary/10":"border-t"}>
                  <td className="p-3 font-mono">
                    {d.codigo}
                    <span className="block text-xs text-muted-foreground">
                      {formatFecha(d.fecha_inicio)}
                    </span>
                  </td>
                  <td className="p-3">
                    {d.concepto}
                    {d.notas && (
                      <span
                        className="block max-w-48 truncate text-xs text-muted-foreground"
                        title={d.notas}
                      >
                        {d.notas}
                      </span>
                    )}
                  </td>
                  {conBolso && (
                    <td className="p-3">
                      {/* Las deudas de merma u otros conceptos sin bolso no llevan estado. */}
                      {d.estado_bolso == null && d.concepto !== "Bolso" ? "—" : <Select
                        value={d.estado_bolso ?? ""}
                        onValueChange={(v) => cambiarBolso.mutate({ id: d.id!, estado: v })}
                        disabled={cambiarBolso.isPending}
                      >
                        <SelectTrigger className="h-8 w-44" aria-label="Estado del bolso">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ESTADOS_BOLSO.map((x) => (
                            <SelectItem key={x} value={x}>
                              {x}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>}
                    </td>
                  )}
                  <td className="p-3">
                    {d.cuotas_pagadas} / {d.numero_cuotas ?? "—"}
                    <AvanceCuota d={d} /><ProximaCuota d={d} />
                  </td>
                  <td className="p-3">
                    {formatUSD(d.total_cubierto)}{!!d.cuotas_previas && <span className="block text-xs text-muted-foreground">Incluye {d.cuotas_previas} cuotas previas</span>}
                    <span className="block text-xs text-muted-foreground">
                      de {formatUSD(Number(d.monto_total))}
                    </span>
                  </td>
                  <td className="p-3 font-bold">{formatUSD(Number(d.saldo))}</td>
                  <td className="p-3">
                    <EtiquetaBadge valor={d.estado_deuda} clases={estadoDeudaClase} />
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1">
                      {esAdmin && <ReiniciarAbonos d={d} />}
                      {!!d.numero_cuotas && (
                        <Button variant="ghost" size="sm" onClick={() => setCalendario(d)}>
                          <CalendarDays className="mr-1 h-4 w-4" />
                          Calendario
                        </Button>
                      )}
                      {Number(d.saldo) > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setAbono({ debtId: d.id ?? undefined })}
                        >
                          Abonar
                        </Button>
                      )}
                      {Number(d.saldo) > 0 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Cobrar por WhatsApp"
                          aria-label="Cobrar por WhatsApp"
                          onClick={() =>
                            enviarWhatsApp({
                              telefono: d.whatsapp,
                              destinatario: d.chopper_nombre ?? "Chopper",
                              plantilla: "cobro_deuda",
                              variables: {
                                nombre: d.chopper_nombre,
                                codigo: d.codigo,
                                concepto: d.concepto,
                                cuotas_pendientes: d.cuotas_pendientes,
                                saldo: formatUSD(Number(d.saldo)),
                                proxima_cuota: d.proxima_cuota ? formatFecha(d.proxima_cuota) : "",
                              },
                            })
                          }
                        >
                          <MessageCircle className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!!pagos?.length && (
        <Card>
          <p className="border-b p-4 font-semibold">Pagos y abonos</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  {["Fecha", "Deuda", "Monto", "Método", "Referencia", "Efecto del abono", ""].map((x) => (
                    <th key={x} className="p-3">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagos.map((p) => (
                  <tr key={p.id} className={`border-t ${p.anulado ? "text-muted-foreground" : ""}`}>
                    <td className="p-3">{formatFecha(p.fecha)}</td>
                    <td className="p-3 font-mono">{codigoDeuda(p.debt_id)}</td>
                    <td className={`p-3 font-bold ${p.anulado ? "line-through" : ""}`}>
                      {formatUSD(Number(p.monto))}
                    </td>
                    <td className="p-3">{p.metodo}</td>
                    <td className="p-3">{p.referencia || "—"}</td>
                    <td className="p-3">
                      <EfectoAbono p={p} /></td>
                    <td className="p-3 text-right">
                      {esAdmin && !p.anulado && (
                        <Button variant="ghost" size="sm" onClick={() => setAnular(p.id)}>
                          Anular
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {esAdmin && <HistorialKits chopperId={chopperId} />}
      {entregarKit && <EntregarKitDialog chopperId={chopperId} onCerrar={() => setEntregarKit(false)} />}
      <DeudaDialog
        abierto={nuevaDeuda}
        onCerrar={() => setNuevaDeuda(false)}
        chopperId={chopperId}
        vehiculo={vehiculo}
      />
      <PagoDialog
        abierto={!!abono}
        onCerrar={() => setAbono(null)}
        deudas={deudas}
        debtId={abono?.debtId}
      />
      <AnularPagoDialog pagoId={anular} onCerrar={() => setAnular(null)} />
      <CalendarioCuotasDialog deuda={calendario && (lista.find((d) => d.id === calendario.id) ?? calendario)} onCerrar={() => setCalendario(null)} />
    </div>
  );
}
