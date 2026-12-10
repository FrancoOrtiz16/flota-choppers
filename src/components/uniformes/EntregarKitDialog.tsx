import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useChoppers } from "@/lib/operaciones";
import { TALLAS, tallaTexto, useUniformesStock, traducirErrorUniformes } from "@/lib/uniformes";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const SIN_CHAQUETA = "sin-chaqueta";

// Mount when opened so each delivery gets a fresh form and request ID.
export function EntregarKitDialog({
  onCerrar,
  chopperId,
}: {
  onCerrar: () => void;
  chopperId?: string;
}) {
  const qc = useQueryClient();
  const choppers = useChoppers();
  const stock = useUniformesStock();
  const [chopper, setChopper] = useState(chopperId ?? "");
  const [camisa, setCamisa] = useState("");
  const [chaqueta, setChaqueta] = useState(SIN_CHAQUETA);
  const [monto, setMonto] = useState("");
  const [cuotas, setCuotas] = useState("");
  const [nota, setNota] = useState("");
  const [id] = useState(() => crypto.randomUUID());
  const elegibles = (choppers.data ?? []).filter(
    (c) => c.id && c.estado !== "Retirado" && (c.vehiculo === "Moto" || c.vehiculo === "Ambos"),
  );
  const elegido = elegibles.find((c) => c.id === chopper);
  const disponible = (prenda: string, talla: string) =>
    stock.data?.find((s) => s.prenda === prenda && s.talla === talla)?.disponible ?? 0;
  const bolsosDisponibles = disponible("Bolso", "Única");
  const listo =
    !!elegido &&
    bolsosDisponibles > 0 &&
    disponible("Camisa", camisa) > 0 &&
    (chaqueta === SIN_CHAQUETA || disponible("Chaqueta", chaqueta) > 0) &&
    !stock.isError &&
    !choppers.isError;

  const guardar = useMutation({
    mutationFn: async () => {
      if (!listo) throw new Error("Selecciona un chopper y las tallas disponibles.");
      const { error } = await supabase.rpc("entregar_kit_chopper", {
        _id: id,
        _chopper_id: chopper,
        _talla_camisa: camisa,
        ...(chaqueta !== SIN_CHAQUETA ? { _talla_chaqueta: chaqueta } : {}),
        _monto: Number(monto),
        ...(Number(monto) > 0 && cuotas ? { _numero_cuotas: Number(cuotas) } : {}),
        _nota: nota.trim(),
      });
      if (error) {
        const mensaje = /^(Solo administración|Selecciona |Ingresa |Ya se registró )/.test(
          error.message,
        )
          ? error.message
          : traducirErrorUniformes(error.message);
        throw new Error(mensaje);
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["uniformes"] });
      void qc.invalidateQueries({ queryKey: ["debts"] });
      void qc.invalidateQueries({ queryKey: ["choppers"] });
      toast.success("Kit entregado");
      onCerrar();
    },
    onError: (error) => {
      if (error.message.startsWith("Stock insuficiente")) {
        void qc.invalidateQueries({ queryKey: ["uniformes", "stock"] });
      }
      toast.error(error.message);
    },
  });

  function selectorTalla(
    prenda: "Camisa" | "Chaqueta",
    valor: string,
    cambiar: (v: string) => void,
  ) {
    return (
      <Select value={valor} onValueChange={cambiar} disabled={guardar.isPending || !stock.data}>
        <SelectTrigger id={`kit-${prenda}`}>
          <SelectValue placeholder="Seleccionar talla" />
        </SelectTrigger>
        <SelectContent>
          {prenda === "Chaqueta" && <SelectItem value={SIN_CHAQUETA}>Sin chaqueta</SelectItem>}
          {TALLAS.map((talla) => (
            <SelectItem key={talla} value={talla} disabled={disponible(prenda, talla) <= 0}>
              {tallaTexto(talla)} · {disponible(prenda, talla)} disponibles
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !guardar.isPending) onCerrar();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Entregar kit de equipamiento</DialogTitle>
          <DialogDescription>
            Incluye un bolso nuevo y una camisa. Puedes añadir una chaqueta.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (listo && !guardar.isPending) guardar.mutate();
          }}
        >
          <div className="grid gap-1">
            <Label htmlFor="kit-chopper">Chopper</Label>
            {chopperId ? (
              <p id="kit-chopper" className="text-sm">
                {elegido
                  ? `${elegido.nombre} · ${elegido.codigo}`
                  : "Chopper sin disponibilidad para recibir un kit"}
              </p>
            ) : (
              <Select
                value={chopper}
                onValueChange={setChopper}
                disabled={guardar.isPending || !elegibles.length}
              >
                <SelectTrigger id="kit-chopper">
                  <SelectValue placeholder="Seleccionar chopper" />
                </SelectTrigger>
                <SelectContent>
                  {elegibles.map(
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
          {(stock.isPending || choppers.isPending) && (
            <p className="text-sm text-muted-foreground">Cargando choppers y existencias…</p>
          )}
          {(stock.isError || choppers.isError) && (
            <p role="alert" className="text-sm text-destructive">
              No se pudieron cargar los choppers o las existencias.
            </p>
          )}
          {choppers.isSuccess && !chopperId && !elegibles.length && (
            <p className="text-sm text-muted-foreground">
              No hay choppers disponibles que usen moto.
            </p>
          )}
          {stock.isSuccess && (
            <p
              className={
                bolsosDisponibles > 0 ? "text-sm text-muted-foreground" : "text-sm text-destructive"
              }
            >
              {bolsosDisponibles > 0
                ? `Bolsos disponibles en sede: ${bolsosDisponibles}`
                : "No hay bolsos disponibles en sede."}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <Label htmlFor="kit-Camisa">Talla de camisa</Label>
              {selectorTalla("Camisa", camisa, setCamisa)}
            </div>
            <div className="grid gap-1">
              <Label htmlFor="kit-Chaqueta">Talla de chaqueta</Label>
              {selectorTalla("Chaqueta", chaqueta, setChaqueta)}
            </div>
          </div>
          <fieldset disabled={guardar.isPending} className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <Label htmlFor="kit-monto">Monto total (USD)</Label>
              <Input
                id="kit-monto"
                type="number"
                min="0"
                max="9999999999.99"
                step="0.01"
                placeholder="0.00"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Deja en blanco o en 0 para entregar sin cobro.
              </p>
            </div>
            {Number(monto) > 0 && (
              <div className="grid content-start gap-1">
                <Label htmlFor="kit-cuotas">Cuotas (opcional)</Label>
                <Input
                  id="kit-cuotas"
                  type="number"
                  min="1"
                  max="2147483647"
                  step="1"
                  value={cuotas}
                  onChange={(e) => setCuotas(e.target.value)}
                />
              </div>
            )}
          </fieldset>
          <div className="grid gap-1">
            <Label htmlFor="kit-nota">Nota (opcional)</Label>
            <Textarea
              id="kit-nota"
              value={nota}
              rows={2}
              disabled={guardar.isPending}
              onChange={(e) => setNota(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={guardar.isPending} onClick={onCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!listo || guardar.isPending}>
              {guardar.isPending ? "Registrando…" : "Confirmar entrega"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
