import { AvanceCuota } from "./Abonos";
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  CONCEPTOS_DEUDA,
  ESTADOS_BOLSO,
  conceptosPara,
  METODOS_PAGO,
  isoToday,
  traducirErrorDeuda,
  type Debt,
} from "@/lib/operaciones";
import { formatFecha, formatUSD } from "@/lib/format";
import { FRECUENCIAS_CUOTA, previsualizarCuotas, primeraCuotaSugerida, type FrecuenciaCuota } from "@/lib/cuotas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ChopperOpcion = {
  id: string | null;
  nombre: string | null;
  codigo: string | null;
  estado: string | null;
  vehiculo: string | null;
};

const deudaNueva = (chopperId = "") => ({
  chopper_id: chopperId,
  concepto: "Bolso" as (typeof CONCEPTOS_DEUDA)[number],
  estado_bolso: "Dar bolso nuevo" as (typeof ESTADOS_BOLSO)[number],
  fecha_inicio: isoToday(),
  monto_total: "",
  numero_cuotas: "",
  cuotas_previas: "0",
  frecuencia_cuotas: "semanal" as FrecuenciaCuota,
  fecha_primera_cuota: primeraCuotaSugerida(isoToday()),
  notas: "",
});

// Registrar deuda. Con chopperId fijo (ficha del chopper) no se muestra el selector y se pasa su vehículo.
export function DeudaDialog({
  abierto,
  onCerrar,
  chopperId,
  vehiculo,
  choppers,
}: {
  abierto: boolean;
  onCerrar: () => void;
  chopperId?: string | undefined;
  vehiculo?: string | null | undefined;
  choppers?: ChopperOpcion[] | undefined;
}) {
  const [form, setForm] = useState(() => deudaNueva(chopperId));
  useEffect(() => {
    if (abierto)
      setForm({
        ...deudaNueva(chopperId),
        ...(vehiculo === "Carro" ? { concepto: "Camisa" as const } : {}),
      });
  }, [abierto, chopperId, vehiculo]);
  const esCarro =
    (chopperId ? vehiculo : choppers?.find((c) => c.id === form.chopper_id)?.vehiculo) === "Carro";

  const guardar = useMutation({
    mutationFn: async () => {
      if (!form.chopper_id) throw Error("Selecciona un chopper.");
      const { error } = await supabase.from("debts").insert({
        codigo: "PENDIENTE",
        chopper_id: form.chopper_id,
        concepto: form.concepto,
        estado_bolso: esCarro ? null : form.estado_bolso,
        fecha_inicio: form.fecha_inicio,
        monto_total: Number(form.monto_total),
        numero_cuotas: form.numero_cuotas ? Number(form.numero_cuotas) : null,
        cuotas_previas: Number(form.cuotas_previas),
        // Con cuotas, la base genera el calendario de cobro con la 1.ª fecha y la frecuencia.
        frecuencia_cuotas: form.numero_cuotas ? form.frecuencia_cuotas : null,
        fecha_primera_cuota: form.numero_cuotas ? form.fecha_primera_cuota || null : null,
        notas: form.notas,
      });
      if (error) throw new Error(traducirErrorDeuda(error.message));
    },
    onSuccess: () => {
      onCerrar();
      toast.success("Deuda registrada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar deuda</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar.mutate();
          }}
        >
          {!chopperId && (
            <div>
              <Label>Chopper</Label>
              <Select
                value={form.chopper_id}
                onValueChange={(v) => {
                  const carro = choppers?.find((c) => c.id === v)?.vehiculo === "Carro";
                  setForm({
                    ...form,
                    chopper_id: v,
                    ...(carro && form.concepto === "Bolso" ? { concepto: "Camisa" as const } : {}),
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar chopper" />
                </SelectTrigger>
                <SelectContent>
                  {choppers?.map((c) => (
                    <SelectItem key={c.id} value={c.id ?? ""}>
                      {c.nombre} · {c.codigo} · {c.vehiculo} · {c.estado}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Concepto</Label>
              <Select
                value={form.concepto}
                onValueChange={(v) => setForm({ ...form, concepto: v as typeof form.concepto })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {conceptosPara(esCarro ? "Carro" : null).map((x) => (
                    <SelectItem key={x} value={x}>
                      {x}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!esCarro && (
              <div>
                <Label>Estado del bolso</Label>
                <Select
                  value={form.estado_bolso}
                  onValueChange={(v) =>
                    setForm({ ...form, estado_bolso: v as typeof form.estado_bolso })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ESTADOS_BOLSO.map((x) => (
                      <SelectItem key={x} value={x}>
                        {x}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Fecha de inicio</Label>
              <Input
                type="date"
                required
                value={form.fecha_inicio}
                onChange={(e) =>
                  setForm({
                    ...form,
                    fecha_inicio: e.target.value,
                    // La 1.ª cuota sigue al inicio mientras no se haya elegido otra a mano.
                    ...(form.fecha_primera_cuota === primeraCuotaSugerida(form.fecha_inicio) && e.target.value
                      ? { fecha_primera_cuota: primeraCuotaSugerida(e.target.value) }
                      : {}),
                  })
                }
              />
            </div>
            <div>
              <Label>Monto total (USD)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.monto_total}
                onChange={(e) => setForm({ ...form, monto_total: e.target.value })}
              />
            </div>
            <div>
              <Label>Número de cuotas</Label>
              <Input
                type="number"
                min="1"
                value={form.numero_cuotas}
                onChange={(e) => setForm({ ...form, numero_cuotas: e.target.value })}
              />
            </div>
            <div>
              <Label>Cuotas pagadas antes</Label>
              <Input
                type="number"
                min="0"
                value={form.cuotas_previas}
                onChange={(e) => setForm({ ...form, cuotas_previas: e.target.value })}
              />
            </div>
          </div>
          {!!Number(form.numero_cuotas) && (
            <div className="space-y-3 rounded-lg border p-3">
              <p className="text-sm font-semibold">Calendario de cobro</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Frecuencia</Label>
                  <Select
                    value={form.frecuencia_cuotas}
                    onValueChange={(v) => setForm({ ...form, frecuencia_cuotas: v as FrecuenciaCuota })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FRECUENCIAS_CUOTA.map((f) => (
                        <SelectItem key={f.valor} value={f.valor}>
                          {f.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Fecha de la 1.ª cuota</Label>
                  <Input
                    type="date"
                    required
                    value={form.fecha_primera_cuota}
                    onChange={(e) => setForm({ ...form, fecha_primera_cuota: e.target.value })}
                  />
                </div>
              </div>
              {(() => {
                const vista = previsualizarCuotas(
                  Number(form.monto_total) || 0,
                  Number(form.numero_cuotas),
                  form.fecha_primera_cuota,
                  form.frecuencia_cuotas,
                );
                return vista.length ? (
                  <p className="text-xs text-muted-foreground">
                    {vista
                      .slice(0, 6)
                      .map((q) => `${q.numero}.ª ${formatFecha(q.fecha)} · ${formatUSD(q.monto)}`)
                      .join(" — ")}
                    {vista.length > 6 ? ` — … última ${formatFecha(vista.at(-1)!.fecha)}` : ""}. Después podrás mover cada fecha en
                    «Calendario».
                  </p>
                ) : null;
              })()}
            </div>
          )}
          <div>
            <Label>Notas</Label>
            <Textarea
              value={form.notas}
              onChange={(e) => setForm({ ...form, notas: e.target.value })}
            />
          </div>
          <Button type="submit" disabled={guardar.isPending || !form.chopper_id}>
            Guardar deuda
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const pagoNuevo = (debtId = "") => ({
  debt_id: debtId,
  fecha: isoToday(),
  monto: "",
  metodo: "Pago Móvil" as (typeof METODOS_PAGO)[number],
  referencia: "",
  nota: "",
});

// Registrar abono sobre una deuda con saldo. debtId lo deja preseleccionado.
export function PagoDialog({
  abierto,
  onCerrar,
  deudas,
  debtId,
}: {
  abierto: boolean;
  onCerrar: () => void;
  deudas: Debt[] | undefined;
  debtId?: string | undefined;
}) {
  const [buscar,setBuscar]=useState("");
  const [form, setForm] = useState(() => pagoNuevo(debtId));
  useEffect(() => {
    if (abierto) { setForm(pagoNuevo(debtId));setBuscar(""); }
  }, [abierto, debtId]);
  const conSaldo = (deudas ?? []).filter((d) => Number(d.saldo) > 0);
  const seleccion = conSaldo.find((d) => d.id === form.debt_id);

  const guardar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("payments")
        .insert({ ...form, monto: Number(form.monto) });
      if (error) throw new Error(traducirErrorDeuda(error.message));
    },
    onSuccess: () => {
      onCerrar();
      toast.success("Pago registrado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nuevo abono</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar.mutate();
          }}
        >
          <div>
            {conSaldo.length>5&&<Input className="mb-2" aria-label="Buscar chopper o deuda" placeholder="Buscar chopper o código de deuda" value={buscar} onChange={e=>{setBuscar(e.target.value); setForm({...form,debt_id:"",monto:""})}}/>}
            <Label>Deuda</Label>
            <Select value={form.debt_id} onValueChange={(v) => setForm({ ...form, debt_id: v, monto: "" })}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccionar deuda" />
              </SelectTrigger>
              <SelectContent>
                {conSaldo.filter(d=>[d.codigo,d.chopper_nombre,d.chopper_codigo].join(" ").toLowerCase().includes(buscar.trim().toLowerCase())).map((d) => (
                  <SelectItem key={d.id} value={d.id ?? ""}>
                    {d.codigo} · {d.chopper_nombre} · {d.concepto} · {formatUSD(Number(d.saldo))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {seleccion && (
            <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
              <p>Saldo de la deuda · <strong>{formatUSD(seleccion.saldo)}</strong></p>
              <AvanceCuota d={seleccion} />
              {seleccion.falta_cuota != null && <>
                <p className="text-xs">Un abono menor se acumula sin completar la cuota. El excedente pasa a la siguiente.</p>
                <Button type="button" size="sm" variant="outline" onClick={() => setForm({ ...form, monto: String(seleccion.falta_cuota) })}>
                  Completar cuota · {formatUSD(seleccion.falta_cuota)}
                </Button>
              </>}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Fecha</Label>
              <Input
                type="date"
                required
                value={form.fecha}
                onChange={(e) => setForm({ ...form, fecha: e.target.value })}
              />
            </div>
            <div>
              <Label>Monto (USD)</Label>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                required
                max={seleccion?.saldo ?? undefined}
                value={form.monto}
                onChange={(e) => setForm({ ...form, monto: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label>Método</Label>
            <Select
              value={form.metodo}
              onValueChange={(v) => setForm({ ...form, metodo: v as typeof form.metodo })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METODOS_PAGO.map((x) => (
                  <SelectItem key={x} value={x}>
                    {x}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Referencia</Label>
            <Input
              value={form.referencia}
              onChange={(e) => setForm({ ...form, referencia: e.target.value })}
            />
          </div>
          <div>
            <Label>Nota</Label>
            <Textarea
              value={form.nota}
              onChange={(e) => setForm({ ...form, nota: e.target.value })}
            />
          </div>
          <Button type="submit" disabled={guardar.isPending || !seleccion}>
            Registrar abono
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Anular un pago: solo admin (la RLS y guard_payments lo exigen) y con motivo obligatorio.
export function AnularPagoDialog({
  pagoId,
  onCerrar,
}: {
  pagoId: string | null;
  onCerrar: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  useEffect(() => {
    if (pagoId) setMotivo("");
  }, [pagoId]);
  const anular = useMutation({
    mutationFn: async () => {
      if (!pagoId || !motivo.trim()) throw Error("Indica el motivo de la anulación.");
      const { error } = await supabase
        .from("payments")
        .update({ anulado: true, motivo_anulacion: motivo.trim() })
        .eq("id", pagoId);
      if (error) throw new Error(traducirErrorDeuda(error.message));
    },
    onSuccess: () => {
      onCerrar();
      toast.success("Pago anulado");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={!!pagoId} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Anular pago</DialogTitle>
          <DialogDescription>
            El abono deja de contar en el saldo de la deuda. No se puede deshacer.
          </DialogDescription>
        </DialogHeader>
        <Label htmlFor="motivo-anulacion">Motivo de anulación</Label>
        <Textarea
          id="motivo-anulacion"
          required
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <Button
          variant="destructive"
          onClick={() => anular.mutate()}
          disabled={!motivo.trim() || anular.isPending}
        >
          Confirmar anulación
        </Button>
      </DialogContent>
    </Dialog>
  );
}
