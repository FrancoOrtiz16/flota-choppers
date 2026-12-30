import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Settings2, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useChoppers } from "@/lib/operaciones";
import { useProductos, useUbicacionChopper, type StockChopper } from "@/lib/stock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { MovimientoStockDialog } from "./MovimientoStockDialog";
import { ConteoStockDialog } from "./ConteoStockDialog";

type Regla = {
  id: string;
  nombre: string;
  producto: string;
  nombreProducto: string;
  tope: number;
  pct: number;
  individual: boolean;
  disponible: number;
};
function Ajustar({ r, cerrar }: { r: Regla; cerrar: () => void }) {
  const [tope, setTope] = useState(String(r.tope));
  const [pct, setPct] = useState(String(r.pct));
  const guardar = useMutation({
    mutationFn: async (restablecer: boolean) => {
      const tabla = supabase.from("stock_topes_individuales");
      const { error } = restablecer
        ? await tabla
            .delete()
            .eq("chopper_id", r.id)
            .eq("producto_id", r.producto)
            .select("id")
            .single()
        : await tabla
            .upsert(
              {
                chopper_id: r.id,
                producto_id: r.producto,
                tope: Number(tope),
                minimo_pct: Number(pct),
              },
              { onConflict: "chopper_id,producto_id" },
            )
            .select("id")
            .single();
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Regla de reposición actualizada");
      cerrar();
    },
    onError: () =>
      toast.error("No se pudo guardar el tope. Revisa los permisos y la migración 0052."),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && cerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reposición de {r.nombre}</DialogTitle>
          <DialogDescription>
            {r.nombreProducto} · {r.disponible} disponibles. Cambiar el tope conserva el saldo
            actual.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar.mutate(false);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label>
              Tope individual
              <Input
                required
                type="number"
                min={0}
                max={1000000}
                step={1}
                value={tope}
                onChange={(e) => setTope(e.target.value)}
              />
            </label>
            <label>
              Alerta (%)
              <Input
                required
                type="number"
                min={0}
                max={100}
                step={1}
                value={pct}
                onChange={(e) => setPct(e.target.value)}
              />
            </label>
          </div>
          <p className="rounded-xl bg-muted p-3 text-sm">
            {Number(tope) > 0
              ? `Avisar con ${Math.ceil((Number(tope) * Number(pct)) / 100)} unidades o menos. Para llegar al tope faltan ${Math.max(0, Number(tope) - r.disponible)}.`
              : "Sin reposición automática sugerida."}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {r.individual && (
              <Button
                type="button"
                variant="outline"
                disabled={guardar.isPending}
                onClick={() => guardar.mutate(true)}
              >
                Usar valores generales
              </Button>
            )}
            <Button disabled={guardar.isPending}>Guardar tope</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Accion({ regla: r, modo, cerrar }: { regla: Regla; modo: string; cerrar: () => void }) {
  const { data: u, isLoading } = useUbicacionChopper(r.id);
  if (modo === "ajuste") return <Ajustar r={r} cerrar={cerrar} />;
  if (!u)
    return (
      <Dialog open onOpenChange={() => cerrar()}>
        <DialogContent>
          <DialogTitle>
            {isLoading ? "Buscando ubicación…" : "No se encontró la ubicación del chopper"}
          </DialogTitle>
        </DialogContent>
      </Dialog>
    );
  if (modo === "contar")
    return (
      <ConteoStockDialog
        abierto
        onCerrar={cerrar}
        productoId={r.producto}
        ubicacion={{ id: u.id, nombre: r.nombre, tipo: "Chopper" }}
      />
    );
  return (
    <MovimientoStockDialog
      abierto
      onCerrar={cerrar}
      tipos={["Entrega a chopper"]}
      chopper={{ ubicacionId: u.id, nombre: r.nombre }}
      inicial={{
        tipo: "Entrega a chopper",
        producto_id: r.producto,
        ...(r.tope > r.disponible ? { cantidad: r.tope - r.disponible } : {}),
      }}
    />
  );
}

export function Bolsas({ chopperId }: { chopperId?: string }) {
  const { esAdmin } = useAuth();
  const { data: productos, isError: errP } = useProductos();
  const { data: choppers, isError: errC } = useChoppers();
  const [buscar, setBuscar] = useState("");
  const [soloBajo, setSoloBajo] = useState(false);
  const [accion, abrir] = useState<{ regla: Regla; modo: string } | null>(null);
  const bolsa = productos?.find((p) => p.bolsas_json && p.activo);
  const { data: stock, isError } = useQuery({
    queryKey: ["stock", "bolsas", bolsa?.id, chopperId],
    enabled: !!bolsa,
    queryFn: async () => {
      const rows: StockChopper[] = [];
      for (let i = 0; ; i += 500) {
        let q = supabase
          .from("stock_choppers")
          .select("*")
          .eq("producto_id", bolsa!.id)
          .order("chopper_id")
          .range(i, i + 499);
        if (chopperId) q = q.eq("chopper_id", chopperId);
        const { data, error } = await q;
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    },
  });
  if (errP || errC || isError)
    return <p role="alert">No se pudo cargar el inventario de bolsas.</p>;
  if (productos && !bolsa)
    return (
      <p className="p-4 text-sm">
        En Productos, activa la bolsa que usa el JSON de pedidos para gestionar su reposición.
      </p>
    );
  if (!choppers || !bolsa || !stock) return <p>Cargando bolsas…</p>;
  const porId = new Map(stock.map((s) => [s.chopper_id, s]));
  const filas = choppers
    .filter((c) => c.id && (chopperId ? c.id === chopperId : c.estado === "Activo"))
    .map((c) => {
      const s = porId.get(c.id);
      const tope = s?.tope ?? (c.tipo === "Regular" ? bolsa.tope_regular : bolsa.tope_fijo);
      const pct =
        s?.minimo_pct ?? (c.flota?.endsWith("G") ? bolsa.minimo_pct_gg : bolsa.minimo_pct);
      const disponible = s?.disponible ?? 0;
      const regla = {
        id: c.id!,
        nombre: c.nombre ?? "",
        producto: bolsa.id,
        nombreProducto: bolsa.nombre,
        tope,
        pct,
        disponible,
        individual: !!s?.personalizado,
      };
      return {
        regla,
        c,
        bajo: disponible < 0 || (tope > 0 && disponible <= Math.ceil((tope * pct) / 100)),
      };
    })
    .filter(
      ({ c, bajo }) =>
        (!soloBajo || bajo) &&
        [c.nombre, c.codigo, c.flota].join(" ").toLowerCase().includes(buscar.trim().toLowerCase()),
    )
    .sort(
      (a, b) => Number(b.bajo) - Number(a.bajo) || a.regla.nombre.localeCompare(b.regla.nombre),
    );
  return (
    <section className="rounded-2xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <ShoppingBag className="text-primary" />
        <div className="mr-auto">
          <h2 className="font-bold">Bolsas por chopper</h2>
          <p className="text-sm text-muted-foreground">
            {bolsa.nombre} · El conteo corrige el saldo. La entrega descuenta de sede.
          </p>
        </div>
        {!chopperId && (
          <>
            <Input
              className="max-w-64"
              placeholder="Nombre, código o flota"
              aria-label="Buscar chopper"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
            />
            <Button
              variant={soloBajo ? "default" : "outline"}
              aria-pressed={soloBajo}
              onClick={() => setSoloBajo(!soloBajo)}
            >
              Solo stock bajo
            </Button>
          </>
        )}
      </div>
      {!filas.length && <p className="border-t p-5">Sin coincidencias.</p>}
      {filas.map(({ regla: r, c, bajo }) => (
        <div
          key={r.id}
          className="grid items-center gap-4 border-t p-4 lg:grid-cols-[1fr_1fr_auto]"
        >
          <div>
            <strong>{r.nombre}</strong>
            <p className="text-xs text-muted-foreground">
              {c.codigo} · {c.flota} · {r.individual ? "Tope individual" : "Tope general"}
            </p>
          </div>
          <div>
            <div className="flex justify-between gap-2 text-sm">
              <strong className={bajo ? "text-state-error" : ""}>{r.disponible} disponibles</strong>
              <span>Tope {r.tope}</span>
            </div>
            <div className="my-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={bajo ? "h-full bg-state-error" : "h-full bg-state-activo"}
                style={{
                  width:
                    Math.min(100, (Math.max(0, r.disponible) / Math.max(1, r.tope)) * 100) + "%",
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {r.tope
                ? `Alerta en ${Math.ceil((r.tope * r.pct) / 100)} · Faltan ${Math.max(0, r.tope - r.disponible)} para el tope`
                : "Sin tope de reposición"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {esAdmin && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => abrir({ regla: r, modo: "ajuste" })}
              >
                <Settings2 />
                Tope
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => abrir({ regla: r, modo: "contar" })}>
              Contar
            </Button>
            {c.estado === "Activo" && (
              <Button size="sm" onClick={() => abrir({ regla: r, modo: "entrega" })}>
                Entregar
              </Button>
            )}
          </div>
        </div>
      ))}
      {accion && <Accion {...accion} cerrar={() => abrir(null)} />}
    </section>
  );
}
