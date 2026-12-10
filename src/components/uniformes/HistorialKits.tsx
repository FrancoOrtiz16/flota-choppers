import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora, formatUSD } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import { tallaTexto } from "@/lib/uniformes";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const POR_PAGINA = 25;
const TODOS = "todos";

export function HistorialKits({ chopperId }: { chopperId?: string }) {
  const [chopper, setChopper] = useState(TODOS);
  const [pagina, setPagina] = useState(0);
  const { data: choppers, isError: errorChoppers } = useChoppers();
  const filtro = chopperId ?? chopper;
  const { data, isPending, isError } = useQuery({
    queryKey: ["uniformes", "kits", filtro, pagina],
    queryFn: async () => {
      const consulta = supabase
        .from("entregas_kit")
        .select(
          "id, fecha, talla_camisa, talla_chaqueta, nota, chopper_id, chopper:choppers(nombre,codigo), deuda:debts(codigo,monto_total)",
        )
        .order("fecha", { ascending: false })
        .order("id", { ascending: false })
        .range(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
      if (filtro !== TODOS) consulta.eq("chopper_id", filtro);
      const { data, error } = await consulta;
      if (error) throw error;
      return data;
    },
  });

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <h3 className="font-semibold">Entregas de kits</h3>
        {!chopperId && (
          <Select
            value={chopper}
            onValueChange={(id) => {
              setChopper(id);
              setPagina(0);
            }}
          >
            <SelectTrigger aria-label="Filtrar kits por chopper" className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos los choppers</SelectItem>
              {choppers?.map(
                (c) =>
                  c.id && (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nombre} · {c.codigo}
                    </SelectItem>
                  ),
              )}
            </SelectContent>
          </Select>
        )}
      </div>
      {!chopperId && errorChoppers && (
        <p role="alert" className="px-4 pt-3 text-sm text-destructive">
          No se pudo cargar el filtro de choppers.
        </p>
      )}
      {isError ? (
        <p role="alert" className="p-4 text-sm text-destructive">
          No se pudo cargar el historial de kits.
        </p>
      ) : isPending ? (
        <p className="p-4 text-sm text-muted-foreground">Cargando entregas…</p>
      ) : !data.length ? (
        <p className="p-4 text-sm text-muted-foreground">
          No hay entregas de kits en esta selección.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              {!chopperId && <TableHead>Chopper</TableHead>}
              <TableHead>Equipamiento</TableHead>
              <TableHead>Cobro</TableHead>
              <TableHead>Nota</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.slice(0, POR_PAGINA).map((kit) => (
              <TableRow key={kit.id}>
                <TableCell className="whitespace-nowrap">{formatFechaHora(kit.fecha)}</TableCell>
                {!chopperId && (
                  <TableCell>
                    <Link
                      to="/flota/$id"
                      params={{ id: kit.chopper_id }}
                      className="font-medium hover:underline"
                    >
                      {kit.chopper?.nombre} · {kit.chopper?.codigo}
                    </Link>
                  </TableCell>
                )}
                <TableCell>
                  Bolso · Camisa {tallaTexto(kit.talla_camisa)}
                  {kit.talla_chaqueta && ` · Chaqueta ${tallaTexto(kit.talla_chaqueta)}`}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {kit.deuda
                    ? `${kit.deuda.codigo} · ${formatUSD(kit.deuda.monto_total)}`
                    : "Sin cobro"}
                </TableCell>
                <TableCell className="whitespace-pre-wrap">{kit.nota || "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {(pagina > 0 || (data?.length ?? 0) > POR_PAGINA) && (
        <div className="flex items-center justify-end gap-3 border-t p-3">
          <Button
            size="sm"
            variant="outline"
            disabled={!pagina || isPending}
            onClick={() => setPagina(pagina - 1)}
          >
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">Página {pagina + 1}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={(data?.length ?? 0) <= POR_PAGINA}
            onClick={() => setPagina(pagina + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}
    </Card>
  );
}
