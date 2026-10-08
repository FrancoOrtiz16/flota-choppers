import { useState } from "react";
import { PackagePlus, Truck, Warehouse } from "lucide-react";
import { estadoSedeClase, useStockSede, useUbicaciones, type TipoMovimiento } from "@/lib/stock";
import {
  MovimientoStockDialog,
  type MovimientoInicial,
} from "@/components/stock/MovimientoStockDialog";
import { ConteoStockDialog } from "@/components/stock/ConteoStockDialog";
import { EstadoVacio } from "@/components/EstadoVacio";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const TIPOS_SEDE: TipoMovimiento[] = [
  "Ingreso de proveedor",
  "Entrega a chopper",
  "Traslado",
  "Merma",
  "Ajuste",
];

// Sede: saldo de cada producto frente a su mínimo y máximo, y cuántas semanas alcanza al ritmo de consumo actual.
export function SedeStock() {
  const { data: sede, isLoading } = useStockSede();
  const { data: ubicaciones } = useUbicaciones();
  const [mov, setMov] = useState<MovimientoInicial | null>(null);
  const [conteo, setConteo] = useState<string | null>(null);
  const idSede = ubicaciones?.find((u) => u.tipo === "Sede")?.id;
  const puntoActivo = ubicaciones?.some((u) => u.tipo === "Punto" && u.activo);
  const productos = (sede ?? []).filter((s) => s.producto_activo);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          La sede recibe del proveedor y entrega a los choppers. La <b>cobertura</b> son las semanas
          que alcanza el saldo al ritmo de consumo de las últimas 4 semanas.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setMov({ tipo: "Merma", ...(idSede ? { origen_id: idSede } : {}) })}
          >
            Merma / Ajuste
          </Button>
          <Button variant="outline" disabled={!idSede} onClick={() => setConteo("")}>
            Conteo
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              setMov({ tipo: "Entrega a chopper", ...(idSede ? { origen_id: idSede } : {}) })
            }
          >
            <Truck className="mr-1 h-4 w-4" />
            Entregar a chopper
          </Button>
          <Button
            onClick={() =>
              setMov({ tipo: "Ingreso de proveedor", ...(idSede ? { destino_id: idSede } : {}) })
            }
          >
            <PackagePlus className="mr-1 h-4 w-4" />
            Ingreso de proveedor
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : !productos.length ? (
        <EstadoVacio
          icono={Warehouse}
          titulo="Sin productos activos"
          descripcion="Administración crea los productos en la pestaña Productos."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {productos.map((s) => {
            const saldo = Number(s.saldo_sede ?? 0);
            const max = Math.max(Number(s.sede_maximo ?? 0), 1);
            return (
              <Card key={s.producto_id} className="space-y-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{s.producto_nombre}</p>
                    <p className="font-mono text-xs text-muted-foreground">{s.producto_codigo}</p>
                  </div>
                  <EtiquetaBadge valor={s.estado_sede} clases={estadoSedeClase} />
                </div>
                <p
                  className={`metric-value text-3xl ${s.estado_sede === "Bajo mínimo" ? "text-state-error" : ""}`}
                >
                  {saldo}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    {s.unidad} en sede
                  </span>
                </p>
                <div className="relative h-2 rounded-full bg-muted" aria-hidden>
                  <div
                    className={`h-2 rounded-full ${s.estado_sede === "Bajo mínimo" ? "bg-state-error" : "bg-state-activo"}`}
                    style={{ width: `${Math.min(100, (saldo / max) * 100)}%` }}
                  />
                  <div
                    className="absolute top-[-3px] h-3.5 w-0.5 bg-foreground/60"
                    style={{ left: `${Math.min(100, (Number(s.sede_minimo) / max) * 100)}%` }}
                    title="Mínimo"
                  />
                </div>
                <p className="text-sm text-muted-foreground">
                  Mínimo {s.sede_minimo} · Máximo {s.sede_maximo}
                </p>
                {!!s.pedir_proveedor && (
                  <p className="rounded bg-state-error/10 px-2 py-1 text-sm font-medium text-state-error">
                    Pedir al proveedor: faltan {s.pedir_proveedor} para el máximo
                  </p>
                )}
                <dl className="grid grid-cols-3 gap-2 border-t pt-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">Consumo / semana</dt>
                    <dd className="font-medium tabular-nums">{s.consumo_semanal}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Cobertura</dt>
                    <dd className="font-medium tabular-nums">
                      {s.cobertura_semanas != null ? `${s.cobertura_semanas} sem.` : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">En choppers</dt>
                    <dd className="font-medium tabular-nums">{s.en_choppers}</dd>
                  </div>
                  {puntoActivo && (
                    <div>
                      <dt className="text-xs text-muted-foreground">En el punto</dt>
                      <dd className="font-medium tabular-nums">{s.saldo_punto}</dd>
                    </div>
                  )}
                </dl>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setMov({
                      tipo: "Ingreso de proveedor",
                      producto_id: s.producto_id!,
                      ...(idSede ? { destino_id: idSede } : {}),
                      ...(s.pedir_proveedor ? { cantidad: s.pedir_proveedor } : {}),
                    })
                  }
                >
                  Registrar ingreso
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      <ConteoStockDialog
        abierto={conteo !== null}
        onCerrar={() => setConteo(null)}
        ubicacion={idSede ? { id: idSede, nombre: "Sede", tipo: "Sede" } : null}
        productoId={conteo || undefined}
      />
      <MovimientoStockDialog
        abierto={!!mov}
        onCerrar={() => setMov(null)}
        inicial={mov ?? undefined}
        tipos={TIPOS_SEDE.filter((t) => t !== "Traslado" || puntoActivo)}
      />
    </div>
  );
}
