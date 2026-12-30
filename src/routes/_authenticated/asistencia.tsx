import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { AsistenciaChopper } from "@/components/flota/AsistenciaChopper";
import { FlotaBadge } from "@/components/flota/Badges";
import { useAuth } from "@/lib/auth";
import { nombreMes } from "@/lib/format";
import { mesActualAsistencia, moverMes, useAsistenciaFijos } from "@/lib/asistencia";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/asistencia")({
  head: () => ({
    meta: [
      { title: "Asistencia — Choppi Operations" },
      {
        name: "description",
        content: "Días trabajados, faltas y compensaciones de los choppers fijos.",
      },
      { property: "og:title", content: "Asistencia — Choppi Operations" },
      {
        property: "og:description",
        content: "Días trabajados, faltas y compensaciones de los choppers fijos.",
      },
    ],
  }),
  component: Asistencia,
});

// Resumen mensual de asistencia de los choppers fijos (solo administración). Al elegir un chopper se abre su calendario
// para marcar faltas, justificadas y compensaciones.
function Asistencia() {
  const { esAdmin, cargando } = useAuth();
  const [mes, setMes] = useState(mesActualAsistencia);
  const [buscar, setBuscar] = useState("");
  const [elegido, setElegido] = useState<string | null>(null);
  const { data, isLoading, error } = useAsistenciaFijos(mes);

  if (!cargando && !esAdmin) return <Navigate to="/" />;
  if (!esAdmin) return null;

  const texto = buscar.trim().toLowerCase();
  const filas = (data ?? []).filter(
    (f) => !texto || `${f.nombre} ${f.codigo}`.toLowerCase().includes(texto),
  );
  const actual = (data ?? []).find((f) => f.chopper_id === elegido);
  const sinPagar = (data ?? []).reduce((a, f) => a + f.pendientes_total, 0);

  return (
    <AppLayout titulo="Asistencia" breadcrumbs={["Inicio", "Asistencia"]}>
      <div className="space-y-6">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Los choppers fijos cuentan como trabajados los días de su horario, salvo los marcados como
          falta. Una falta no se paga hasta compensarla trabajando un día libre. Las justificadas
          (permiso o reposo) se pagan.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Mes anterior"
            onClick={() => setMes(moverMes(mes, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <p className="min-w-40 text-center font-semibold">{nombreMes(mes.slice(0, 7))}</p>
          <Button
            variant="outline"
            size="icon"
            aria-label="Mes siguiente"
            onClick={() => setMes(moverMes(mes, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Input
            className="ml-auto w-64"
            placeholder="Buscar chopper"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
          />
        </div>
        {sinPagar > 0 && (
          <p className="text-sm font-medium text-state-error">
            {sinPagar} {sinPagar === 1 ? "falta sin compensar" : "faltas sin compensar"} en total
            entre todos los fijos.
          </p>
        )}

        {error ? (
          <p role="alert" className="text-destructive">
            No se pudo cargar la asistencia.
          </p>
        ) : isLoading ? (
          <Skeleton className="h-64" />
        ) : !filas.length ? (
          <EstadoVacio
            icono={CalendarCheck}
            titulo="Sin choppers fijos"
            descripcion="Aquí aparecen los choppers fijos activos."
          />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-muted">
                <tr>
                  {[
                    "Chopper",
                    "Flota",
                    "Días del horario",
                    "Trabajados",
                    "Faltas",
                    "Justificadas",
                    "Compensaciones",
                    "Sin pagar",
                  ].map((t) => (
                    <th key={t} className="p-3">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr
                    key={f.chopper_id}
                    onClick={() => setElegido(f.chopper_id === elegido ? null : f.chopper_id)}
                    className={`cursor-pointer border-t hover:bg-muted ${f.chopper_id === elegido ? "bg-muted" : ""}`}
                  >
                    <td className="p-3">
                      <span className="font-medium">{f.nombre}</span>{" "}
                      <span className="font-mono text-xs text-muted-foreground">{f.codigo}</span>
                      {f.estado !== "Activo" && (
                        <span className="ml-2 text-xs text-muted-foreground">({f.estado})</span>
                      )}
                    </td>
                    <td className="p-3">
                      <FlotaBadge flota={f.flota} />
                    </td>
                    <td className="p-3 tabular-nums">{f.programados}</td>
                    <td className="p-3 tabular-nums">{f.trabajados}</td>
                    <td
                      className={`p-3 tabular-nums ${f.faltas ? "font-semibold text-state-error" : ""}`}
                    >
                      {f.faltas}
                    </td>
                    <td className="p-3 tabular-nums">{f.justificadas}</td>
                    <td className="p-3 tabular-nums">{f.compensaciones}</td>
                    <td
                      className={`p-3 tabular-nums ${f.pendientes_total ? "font-bold text-state-error" : "text-muted-foreground"}`}
                    >
                      {f.pendientes_total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        {actual && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xl font-bold">{actual.nombre}</h3>
              <Link
                to="/flota/$id"
                params={{ id: actual.chopper_id }}
                className="text-sm text-primary hover:underline"
              >
                Ver ficha
              </Link>
            </div>
            <AsistenciaChopper
              key={`${actual.chopper_id}-${mes}`}
              mesInicial={mes}
              chopperId={actual.chopper_id}
              nombre={actual.nombre}
            />
          </section>
        )}
      </div>
    </AppLayout>
  );
}
