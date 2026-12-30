import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/historial")({
  head: () => ({
    meta: [
      { title: "Historial — Choppi Operations" },
      { name: "description", content: "Historial de cambios realizados en el panel." },
      { property: "og:title", content: "Historial — Choppi Operations" },
      { property: "og:description", content: "Historial de cambios realizados en el panel." },
    ],
  }),
  component: HistorialPage,
});

// Valor guardado en audit_log.tabla → nombre visible.
const TABLAS: Record<string, string> = {
  usuarios: "Usuarios", choppers: "Choppers", turnos: "Turnos", debts: "Deudas", payments: "Pagos", feedbacks: "Feedbacks", incidencias: "Incidencias",
  orders: "Pedidos", productos: "Productos", inventario_movimientos: "Movimientos de stock", stock_ubicaciones: "Ubicaciones de stock",
  uniforme_movimientos: "Uniformes", candidatos: "Candidatos", stock_conteos: "Conteos de stock",
  documento_modelos: "Modelos de documentos", chopper_documentos: "Documentos de choppers",
  justificaciones: "Justificaciones de tardanzas", motivos_demora: "Motivos de demora",
  ajustes_puntualidad: "Puntualidad de programados", query_pedidos: "Query de pedidos",
  comercios: "Comercios", ajustes_operacion: "Ajustes de comercios y capacidad",
  tipos_incidencia: "Tipos de incidencia", consecuencias_incidencia: "Consecuencias de incidencias", motivos_pedido: "Motivos de reasignación y cancelación",
  zonas_encuestas: "Encuestas de zona operativa",
  temas_comentario: "Temas de comentarios", casos_calificacion: "Casos de calificación baja", planes_mejora: "Planes de mejora", reconocimientos: "Reconocimientos G10",
};

function HistorialPage() {
  const [tabla, setTabla] = useState<string>("todas");
  const [desde, setDesde] = useState<string>("");

  const { data, isLoading } = useQuery({
    queryKey: ["historial", tabla, desde],
    queryFn: async () => {
      let q = supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(200);
      if (tabla !== "todas") q = q.eq("tabla", tabla);
      if (desde) q = q.gte("created_at", new Date(desde).toISOString());
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppLayout titulo="Historial" breadcrumbs={["Inicio", "Historial"]}>
      <div className="space-y-4">
        <Card className="flex flex-wrap items-end gap-4 p-4">
          <div className="space-y-2">
            <Label htmlFor="tabla">Tipo de registro</Label>
            <Select value={tabla} onValueChange={setTabla}>
              <SelectTrigger id="tabla" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todos</SelectItem>
                {Object.entries(TABLAS).map(([valor, nombre]) => (
                  <SelectItem key={valor} value={valor}>
                    {nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="desde">Desde</Label>
            <Input id="desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </div>
        </Card>

        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : (data?.length ?? 0) === 0 ? (
          <EstadoVacio
            icono={History}
            titulo="Aún no hay cambios registrados"
            descripcion="Cada creación, edición o borrado aparecerá aquí con su autor y su fecha."
          />
        ) : (
          <Card className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Usuario</TableHead>
                  <TableHead>Acción</TableHead>
                  <TableHead>Registro</TableHead>
                  <TableHead>Detalle</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.map((fila) => (
                  <TableRow key={fila.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatFechaHora(fila.created_at)}
                    </TableCell>
                    <TableCell>{fila.user_email ?? "—"}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {fila.accion}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <span className="capitalize">{TABLAS[fila.tabla] ?? fila.tabla}</span>
                      <span className="block text-xs lowercase text-muted-foreground">
                        {fila.registro_id}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-sm truncate text-xs text-muted-foreground">
                      {JSON.stringify(fila.valor_nuevo ?? {})}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
