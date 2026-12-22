import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { descargarCsv } from "@/lib/feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const porcentaje = (n: number | null) =>
  n == null ? "—" : n.toLocaleString("es-VE", { maximumFractionDigits: 1 }) + " %";

export function FillChoppers({
  mes,
  zona,
  minimo,
}: {
  mes: string;
  zona: string | null;
  minimo: number;
}) {
  const [buscar, setBuscar] = useState("");
  const {
    data = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["fill-choppers", mes, zona],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("metricas_fill_choppers", {
        _mes: mes + "-01",
        ...(zona ? { _zona: zona } : {}),
      });
      if (error) throw error;
      return data;
    },
  });
  const filas = data.filter((c) =>
    `${c.nombre} ${c.codigo}`.toLowerCase().includes(buscar.trim().toLowerCase()),
  );
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-xl font-bold">Fill rate por chopper</h2>
        <Input
          className="max-w-xs"
          aria-label="Buscar chopper"
          placeholder="Buscar por nombre o código"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
        />
        <Button
          variant="outline"
          disabled={!filas.length}
          onClick={() =>
            descargarCsv(
              `fill_rate_choppers_${mes}.csv`,
              [
                "codigo",
                "nombre",
                "pedidos",
                "fill_rate",
                "productos_surtidos",
                "productos_pedidos",
                "pedidos_anterior",
                "fill_rate_anterior",
              ],
              filas,
            )
          }
        >
          <Download />
          CSV
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Solo pedidos asignados con comercio y fill rate registrado. La zona corresponde al comercio.
        Cada pedido pesa lo mismo en el promedio.
      </p>
      {isError ? (
        <p role="alert" className="text-destructive">
          No se pudo cargar el fill rate por chopper.
        </p>
      ) : isLoading ? (
        <p>Cargando…</p>
      ) : !filas.length ? (
        <p>
          {data.length
            ? "No hay coincidencias."
            : "No hay pedidos con fill rate para este mes y zona."}
        </p>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                {[
                  "Chopper",
                  "Fill rate",
                  "Pedidos",
                  "Surtidos / solicitados",
                  "Mes anterior",
                  "Cambio",
                ].map((t) => (
                  <TableHead key={t}>{t}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((c) => {
                const cambio =
                  c.fill_rate_anterior == null
                    ? null
                    : Math.round((c.fill_rate - c.fill_rate_anterior) * 10) / 10;
                return (
                  <TableRow key={c.chopper_id} className="tabular-nums">
                    <TableCell>
                      <Link
                        to="/flota/$id"
                        params={{ id: c.chopper_id }}
                        className="font-semibold hover:underline"
                      >
                        {c.nombre}
                      </Link>
                      <span className="block text-xs text-muted-foreground">{c.codigo}</span>
                    </TableCell>
                    <TableCell className="font-bold">
                      {porcentaje(c.fill_rate)}
                      {c.fill_rate < minimo && (
                        <span className="block text-xs text-state-error">Bajo el mínimo</span>
                      )}
                    </TableCell>
                    <TableCell>{c.pedidos}</TableCell>
                    <TableCell>
                      {c.productos_surtidos ?? "—"} / {c.productos_pedidos ?? "—"}
                    </TableCell>
                    <TableCell>
                      {porcentaje(c.fill_rate_anterior)}
                      {!!c.pedidos_anterior && (
                        <span className="block text-xs text-muted-foreground">
                          {c.pedidos_anterior} pedidos
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {cambio == null
                        ? "—"
                        : `${cambio > 0 ? "+" : ""}${cambio.toLocaleString("es-VE")} pts`}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </section>
  );
}
