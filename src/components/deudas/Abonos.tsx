import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { Debt } from "@/lib/operaciones";
import { formatUSD } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function AvanceCuota({ d }: { d: Debt }) {
  if (d.falta_cuota == null) return null;
  return (
    <span className="block text-xs tabular-nums">
      Cuota {(d.cuotas_pagadas ?? 0) + 1} · abonado {formatUSD(d.abono_actual)} de{" "}
      {formatUSD((d.abono_actual ?? 0) + d.falta_cuota)}
      <strong className="block">Faltan {formatUSD(d.falta_cuota)}</strong>
    </span>
  );
}

type Movimiento = Database["public"]["Views"]["movimientos_abonos"]["Row"];

export function EfectoAbono({ p }: { p: Movimiento }) {
  if (p.anulado) return <span className="text-destructive">Anulado · {p.motivo_anulacion}</span>;
  return (
    <div className="text-sm">
      {!p.numero_cuotas
        ? "Abono"
        : p.completas === p.anteriores
          ? `Abono parcial · cuota ${p.anteriores + 1}`
          : p.completas === p.anteriores + 1
            ? `Completó la cuota ${p.completas}`
            : `Completó las cuotas ${p.anteriores + 1} a ${p.completas}`}
      <span className="block text-xs text-muted-foreground">
        Saldo {formatUSD(p.saldo_anterior)} → {formatUSD(p.saldo_posterior)} · Acumulado{" "}
        {formatUSD(p.acumulado)}
      </span>
    </div>
  );
}

export function ReiniciarAbonos({ d }: { d: Debt }) {
  const [open, setOpen] = useState(false);
  const [motivo, setMotivo] = useState("");
  const reiniciar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("reiniciar_abonos", {
        deuda: d.id!,
        cantidad: d.pagos_registrados!,
        cubierto: d.total_cubierto!,
        motivo: motivo.trim(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setOpen(false);
      toast.success("Conteo reiniciado. Ya puedes registrar los importes correctos.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if ((!d.cuotas_previas && !d.pagos_registrados) || d.estado_deuda === "Saldada por devolución")
    return null;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!reiniciar.isPending) {
          setOpen(v);
          setMotivo("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive">
          Reiniciar conteo
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Volver a cero en {d.codigo}?</DialogTitle>
          <DialogDescription>
            {d.chopper_nombre} · {d.concepto}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm">
          Se anularán {d.pagos_registrados} abonos por {formatUSD(d.monto_pagado)} y se quitarán{" "}
          {d.cuotas_previas} cuotas previas. El saldo pasará de {formatUSD(d.saldo)} a{" "}
          <strong>{formatUSD(d.monto_total)}</strong>.
        </p>
        <p className="text-sm">
          El plan y las fechas se conservan. Los abonos seguirán visibles como anulados. Si solo hay
          un error, puedes anular ese movimiento en Pagos.
        </p>
        <label className="text-sm">
          Motivo del reinicio
          <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={reiniciar.isPending} onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={!motivo.trim() || reiniciar.isPending}
            onClick={() => reiniciar.mutate()}
          >
            Confirmar reinicio
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
