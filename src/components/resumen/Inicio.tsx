import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Bike,
  PackageCheck,
  Receipt,
  ShieldAlert,
  Upload,
  UserPlus,
  Gauge,
  Wallet,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useDebts } from "@/lib/operaciones";
import { saludo, fechaLarga, formatFecha, formatUSD } from "@/lib/format";
import { ChopperForm } from "@/components/flota/ChopperForm";
import { PagoDialog } from "@/components/deudas/DeudasDialogs";
import { IncidenciaForm } from "@/components/incidencias/IncidenciaForm";
import { Button } from "@/components/ui/button";
import { KpiCard, ListaAlertas, type Alerta } from "@/components/panel/Panel";
import type { ResumenAreas } from "./PanelEjecutivo";

export function Inicio({
  areas,
  alertas,
  listo,
}: {
  areas: ResumenAreas;
  alertas: Alerta[];
  listo: boolean;
}) {
  const { perfil } = useAuth();
  const { data: deudas } = useDebts();
  const [accion, abrir] = useState("");
  const cerrar = () => abrir("");
  const {
    data: dia,
    isError,
    isLoading,
  } = useQuery({
    queryKey: ["ultima-carga"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("resumen_ultima_carga");
      if (error) throw error;
      return data[0] ?? null;
    },
  });
  const fecha = dia
    ? formatFecha(dia.dia)
    : isLoading
      ? "Cargando…"
      : isError
        ? "Datos no disponibles"
        : "Sin pedidos";
  const nombre = perfil?.nombre?.trim().split(" ")[0];
  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-sidebar px-5 py-6 text-sidebar-foreground md:px-8">
        <p className="text-sm first-letter:uppercase opacity-80">{fechaLarga()}</p>
        <h2 className="my-2 text-2xl font-bold tracking-tight md:text-3xl">
          {saludo()}
          {nombre && `, ${nombre}`}
        </h2>
        <p className="text-sm opacity-85">
          {dia ? `Último día con pedidos válidos · ${fecha}` : fecha}
        </p>
        <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap">
          <Button asChild>
            <Link to="/tiempos">
              <Upload />
              Cargar pedidos
            </Link>
          </Button>
          <Button variant="secondary" disabled={!areas.saldo} onClick={() => abrir("abono")}>
            <Receipt />
            Registrar abono
          </Button>
          <Button variant="secondary" onClick={() => abrir("alta")}>
            <UserPlus />
            Nuevo chopper
          </Button>
          <Button variant="secondary" onClick={() => abrir("caso")}>
            <ShieldAlert />
            Incidencia
          </Button>
        </div>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          titulo="Choppers activos"
          icono={<Bike />}
          valor={listo ? areas.activos : "—"}
          detalle="Flota actual"
          to="/flota"
        />
        <KpiCard
          titulo="Pedidos válidos"
          icono={<PackageCheck />}
          valor={dia?.pedidos ?? "—"}
          detalle={fecha}
          to="/feedback"
        />
        <KpiCard
          titulo="Fill rate"
          icono={<Gauge />}
          valor={dia?.fill_rate == null ? "—" : dia.fill_rate.toLocaleString("es-VE") + " %"}
          detalle={fecha}
          to="/fill-rate"
        />
        <KpiCard
          titulo="Por cobrar"
          icono={<Wallet />}
          valor={listo ? formatUSD(areas.saldo) : "—"}
          detalle={listo ? formatUSD(areas.vencido) + " vencidos" : "Sin datos"}
          to="/deudas"
        />
      </div>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">Requiere tu atención</h2>
        {listo ? <ListaAlertas alertas={alertas} /> : <p>Esperando datos de flota y cobranza…</p>}
      </section>
      {accion === "alta" && <ChopperForm abierto onCerrar={cerrar} />}
      {accion === "abono" && <PagoDialog abierto deudas={deudas} onCerrar={cerrar} />}
      {accion === "caso" && <IncidenciaForm inicial={{}} onCerrar={cerrar} />}
    </div>
  );
}
