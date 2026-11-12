import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { diaCaracas, formatFecha, formatUSD } from "@/lib/format";
import { DIAS, FLOTAS, ROTATIVO_CADA, turnoTexto, traducirErrorDb, useTurnos, type Chopper } from "@/lib/flota";
import { tallaTexto, useUniformesStock } from "@/lib/uniformes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SIN = "__sin";
// «Por completar»: chopper creado por la importación de pedidos; mientras siga así puede tener flota «PC»,
// cédula provisional y WhatsApp vacío (la base exige los datos reales para pasarlo a otro estado).
const POR_COMPLETAR = "Por completar";
const esquema = z.object({
  nombre: z.string().trim().min(3, "Escribe el nombre completo"),
  cedula: z.string(),
  correo: z.string().trim().email("Correo no válido").or(z.literal("")),
  whatsapp: z.string(),
  flota: z.enum(["CC", "MC", "CG", "MG", "PC"]),
  vehiculo: z.enum(["Carro", "Moto", "Ambos"]),
  tipo: z.enum(["Fijo", "Regular"]),
  estado: z.enum(["Activo", "Inactivo", "Retirado", POR_COMPLETAR]),
  tiene_camisa: z.boolean(),
  firmo_contrato: z.boolean(),
  comentarios: z.string(),
  id_sistema: z.string().trim(),
  lun: z.string(), mar: z.string(), mie: z.string(), jue: z.string(), vie: z.string(), sab: z.string(), dom: z.string(),
  // Rotativo: trabaja «rotativo_turno» cada «rotativo_cada» días a partir de «rotativo_desde» (la base calcula cada día).
  rotativo: z.boolean(), rotativo_turno: z.string(), rotativo_cada: z.string(), rotativo_desde: z.string(),
}).superRefine((v, ctx) => {
  if (v.rotativo) {
    if (v.rotativo_turno === SIN) ctx.addIssue({ code: "custom", path: ["rotativo_turno"], message: "Elige el turno que trabaja" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.rotativo_desde)) ctx.addIssue({ code: "custom", path: ["rotativo_desde"], message: "Elige un día en que le toque trabajar" });
  }
  const pendiente = v.estado === POR_COMPLETAR;
  if (!/^[0-9]{5,10}$/.test(v.cedula) && !(pendiente && v.cedula.startsWith("PC-"))) ctx.addIssue({ code: "custom", path: ["cedula"], message: "La cédula debe ser numérica (5 a 10 dígitos)" });
  if (!/^04[0-9]{9}$/.test(v.whatsapp) && !(pendiente && v.whatsapp === "")) ctx.addIssue({ code: "custom", path: ["whatsapp"], message: "11 dígitos y empieza por 04 (ej. 04141234567)" });
  if (!pendiente && v.flota === "PC") ctx.addIssue({ code: "custom", path: ["flota"], message: "Elige la flota" });
});
type Valores = z.infer<typeof esquema>;

// Entrega de camisa al encender «¿Tiene camisa?»: talla del stock de Uniformes y deuda a cargar (0 = sin deuda).
const entregaVacia = { yaLaTenia: false, talla: "", monto: "", cuotas: "" };

const porDefecto: Valores = {
  nombre: "", cedula: "", correo: "", whatsapp: "", flota: "CC", vehiculo: "Carro", tipo: "Regular", estado: "Activo",
  tiene_camisa: false, firmo_contrato: false, comentarios: "", id_sistema: "",
  lun: SIN, mar: SIN, mie: SIN, jue: SIN, vie: SIN, sab: SIN, dom: SIN,
  rotativo: false, rotativo_turno: SIN, rotativo_cada: "2", rotativo_desde: "",
};

// Con «inicial» (sin chopper) el formulario de alta llega ya rellenado, p. ej. con los datos de un candidato aprobado.
function traducirErrorCamisa(msg: string): string {
  if (msg.includes("Stock insuficiente")) return "no quedan camisas de esa talla.";
  if (msg.includes("row-level security")) return "no tienes permiso para entregar uniformes (solo administración).";
  const propio = ["Elige la talla", "El monto", "El número de cuotas"].find((m) => msg.includes(m));
  if (propio) return msg.slice(msg.indexOf(propio)) + ".";
  return "revisa los datos e intenta de nuevo.";
}

export function ChopperForm({ abierto, onCerrar, chopper, inicial }: { abierto: boolean; onCerrar: () => void; chopper?: Chopper | null; inicial?: Partial<Valores> | undefined }) {
  const qc = useQueryClient();
  const { data: turnos } = useTurnos();
  const { register, handleSubmit, control, reset, watch, formState: { errors } } = useForm<Valores>({ resolver: zodResolver(esquema), defaultValues: porDefecto });
  const { data: stockUniformes } = useUniformesStock();
  const camisas = (stockUniformes ?? []).filter((s) => s.prenda === "Camisa");
  const [entrega, setEntrega] = useState(entregaVacia);

  useEffect(() => {
    if (!abierto) return;
    if (chopper) {
      reset({
        nombre: chopper.nombre ?? "", cedula: chopper.cedula ?? "", correo: chopper.correo ?? "", whatsapp: chopper.whatsapp ?? "",
        flota: chopper.flota as Valores["flota"], vehiculo: chopper.vehiculo as Valores["vehiculo"], tipo: chopper.tipo as Valores["tipo"],
        estado: chopper.estado as Valores["estado"], tiene_camisa: !!chopper.tiene_camisa, firmo_contrato: !!chopper.firmo_contrato,
        comentarios: chopper.comentarios ?? "", id_sistema: chopper.id_sistema ?? "",
        lun: chopper.lun ?? SIN, mar: chopper.mar ?? SIN, mie: chopper.mie ?? SIN, jue: chopper.jue ?? SIN, vie: chopper.vie ?? SIN, sab: chopper.sab ?? SIN, dom: chopper.dom ?? SIN,
        rotativo: !!chopper.rotativo_turno, rotativo_turno: chopper.rotativo_turno ?? SIN,
        rotativo_cada: String(chopper.rotativo_cada ?? 2), rotativo_desde: chopper.rotativo_desde ?? diaCaracas(new Date().toISOString()),
      });
    } else reset({ ...porDefecto, rotativo_desde: diaCaracas(new Date().toISOString()), ...inicial });
    setEntrega(entregaVacia);
  }, [abierto, chopper, inicial, reset]);

  const navigate = useNavigate();
  const guardar = useMutation({
    mutationFn: async (v: Valores) => {
      const dia = (x: string) => (x === SIN ? null : x);
      // Si se le entrega camisa ahora, la base marca tiene_camisa al registrar la entrega (así no queda marcado sin entrega).
      const entregar = v.tiene_camisa && !chopper?.tiene_camisa && !entrega.yaLaTenia;
      if (entregar) {
        if (!entrega.talla) throw new Error("Elige la talla de la camisa que se le entrega.");
        if (!(Number(camisas.find((c) => c.talla === entrega.talla)?.disponible) > 0)) throw new Error(`No quedan camisas talla ${entrega.talla} en la sede.`);
        if (entrega.monto === "" || Number(entrega.monto) < 0) throw new Error("Indica la deuda a cargar por la camisa (0 si no se le cobra).");
      }
      const { rotativo, rotativo_turno, rotativo_cada, rotativo_desde, ...datos } = v;
      const fila = {
        ...datos, tiene_camisa: entregar ? false : v.tiene_camisa, correo: v.correo || null, id_sistema: v.id_sistema || null,
        lun: dia(v.lun), mar: dia(v.mar), mie: dia(v.mie), jue: dia(v.jue), vie: dia(v.vie), sab: dia(v.sab), dom: dia(v.dom),
        rotativo_turno: rotativo ? rotativo_turno : null, rotativo_cada: rotativo ? Number(rotativo_cada) : null, rotativo_desde: rotativo ? rotativo_desde : null,
      };
      const { data, error } = chopper?.id
        ? await supabase.from("choppers").update(fila).eq("id", chopper.id).select("id").single()
        : await supabase.from("choppers").insert({ ...fila, codigo: "" }).select("id").single();
      if (error) throw new Error(traducirErrorDb(error.message));
      let camisa: { ok: boolean; deuda: string | null; error?: string } | null = null;
      if (entregar) {
        const { data: deuda, error: e2 } = await supabase.rpc("entregar_camisa_chopper", {
          _chopper_id: data.id, _talla: entrega.talla, _monto: Number(entrega.monto),
          ...(entrega.cuotas ? { _numero_cuotas: Number(entrega.cuotas) } : {}),
        });
        camisa = e2 ? { ok: false, deuda: null, error: traducirErrorCamisa(e2.message) } : { ok: true, deuda };
      }
      // Al darlo de alta, o al pasar de Regular a Fijo (tope mayor), se sugiere entregarle stock hasta su tope.
      return { id: data.id, camisa, sugerirStock: v.estado === "Activo" && (!chopper?.id || (chopper.tipo === "Regular" && v.tipo === "Fijo")) };
    },
    onSuccess: (r) => {
      const irAStock = { label: "Ir a su stock", onClick: () => navigate({ to: "/flota/$id", params: { id: r.id } }) };
      toast.success(chopper ? "Chopper actualizado" : "Chopper registrado", r.sugerirStock ? { description: "Entrégale su stock hasta el tope en la pestaña Stock de su ficha.", action: irAStock, duration: 10000 } : undefined);
      if (r.camisa?.ok) toast.success(`Camisa talla ${entrega.talla} entregada y descontada del stock`, { description: r.camisa.deuda ? `Deuda ${r.camisa.deuda} cargada por ${formatUSD(Number(entrega.monto))}.` : "Sin deuda." });
      else if (r.camisa) toast.error(`El chopper se guardó, pero la camisa no se entregó: ${r.camisa.error}`, { description: "Quedó sin camisa. Vuelve a editarlo y enciende «¿Tiene camisa?» para intentarlo de nuevo.", duration: 12000 });
      qc.invalidateQueries({ queryKey: ["choppers"] }); qc.invalidateQueries({ queryKey: ["uniformes"] }); qc.invalidateQueries({ queryKey: ["debts"] }); onCerrar();
    },
    onError: (e: Error) => toast.error(e.message, e.message.includes("No se puede retirar") && chopper?.id ? { action: { label: "Ir a su stock", onClick: () => navigate({ to: "/flota/$id", params: { id: chopper.id! } }) }, duration: 10000 } : undefined),
  });

  const tipo = watch("tipo");
  const pideEntrega = watch("tiene_camisa") && !chopper?.tiene_camisa;
  // La flota provisional se elige al completar el chopper (después ya no se cambia).
  const porCompletar = chopper?.estado === POR_COMPLETAR;
  const semana = watch(["lun", "mar", "mie", "jue", "vie", "sab", "dom"]);
  const horas = semana.reduce((s, c) => s + Number(turnos?.find((t) => t.codigo === c)?.horas_efectivas ?? 0), 0);
  const turnosDisp = (turnos ?? []).filter((t) => t.aplica_a === "Ambos" || t.aplica_a === tipo);
  const rotativo = watch("rotativo");
  const [rotTurno, rotCada, rotDesde] = watch(["rotativo_turno", "rotativo_cada", "rotativo_desde"]);
  // Promedio semanal del rotativo: horas del turno × 7 ÷ cada cuántos días.
  const horasRotativo = Math.round((Number(turnos?.find((t) => t.codigo === rotTurno)?.horas_efectivas ?? 0) * 7 / Number(rotCada)) * 10) / 10;
  const err = (k: keyof Valores) => errors[k] && <p className="text-xs text-destructive">{errors[k]?.message as string}</p>;
  const sel = (name: "flota" | "vehiculo" | "tipo" | "estado", opciones: { v: string; l: string }[]) => (
    <Controller control={control} name={name} render={({ field }) => (
      <Select value={field.value} onValueChange={field.onChange} disabled={name === "flota" && !!chopper && !porCompletar}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>{opciones.map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
      </Select>
    )} />
  );

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{chopper ? `Editar ${chopper.codigo}` : "Nuevo chopper"}</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit((v) => guardar.mutate(v))} className="space-y-6">
          {porCompletar && (
            <Alert><Info className="h-4 w-4" /><AlertDescription>Lo creó la importación de pedidos porque su ID del sistema o su cédula no estaban en la flota. Completa nombre, cédula, WhatsApp, flota, tipo y vehículo y pásalo a Activo o Inactivo.</AlertDescription></Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2"><Label>Nombre completo</Label><Input {...register("nombre")} />{err("nombre")}</div>
            <div className="space-y-1"><Label>Cédula</Label><Input inputMode="numeric" {...register("cedula")} />{err("cedula")}</div>
            <div className="space-y-1"><Label>WhatsApp</Label><Input inputMode="numeric" placeholder="04141234567" {...register("whatsapp")} />{err("whatsapp")}</div>
            <div className="space-y-1"><Label>Correo (opcional)</Label><Input type="email" {...register("correo")} />{err("correo")}</div>
            <div className="space-y-1"><Label>ID en el sistema de pedidos (opcional)</Label><Input {...register("id_sistema")} /></div>
            <div className="space-y-1"><Label>Flota{chopper && !porCompletar && " (no editable)"}</Label>{sel("flota", [...(porCompletar ? [{ v: "PC", l: "Por elegir" }] : []), ...FLOTAS.map((f) => ({ v: f.codigo, l: `${f.codigo} · ${f.nombre}` }))])}{err("flota")}</div>
            <div className="space-y-1"><Label>Vehículo</Label>{sel("vehiculo", ["Carro", "Moto", "Ambos"].map((x) => ({ v: x, l: x })))}</div>
            <div className="space-y-1"><Label>Tipo</Label>{sel("tipo", ["Fijo", "Regular"].map((x) => ({ v: x, l: x })))}</div>
            <div className="space-y-1"><Label>Estado</Label>{sel("estado", [...(porCompletar ? [POR_COMPLETAR] : []), "Activo", "Inactivo", "Retirado"].map((x) => ({ v: x, l: x })))}</div>
            <Controller control={control} name="tiene_camisa" render={({ field }) => (
              <div className="flex items-center gap-2"><Switch checked={field.value} onCheckedChange={field.onChange} /><Label>¿Tiene camisa?</Label></div>)} />
            <Controller control={control} name="firmo_contrato" render={({ field }) => (
              <div className="flex items-center gap-2"><Switch checked={field.value} onCheckedChange={field.onChange} /><Label>¿Firmó contrato?</Label></div>)} />
            {pideEntrega && (
              <div className="space-y-3 rounded-md border bg-muted/40 p-3 sm:col-span-2">
                <div className="flex items-center gap-2">
                  <Switch checked={entrega.yaLaTenia} onCheckedChange={(x) => setEntrega({ ...entrega, yaLaTenia: x })} />
                  <Label>Ya la tenía (no descontar stock ni cargar deuda)</Label>
                </div>
                {!entrega.yaLaTenia && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label>Camisa entregada</Label>
                      <Select value={entrega.talla} onValueChange={(t) => setEntrega({ ...entrega, talla: t })}>
                        <SelectTrigger><SelectValue placeholder="Elegir talla" /></SelectTrigger>
                        <SelectContent>
                          {camisas.map((c) => (
                            <SelectItem key={c.talla} value={c.talla ?? ""} disabled={!(Number(c.disponible) > 0)}>
                              {tallaTexto(c.talla)} · {Number(c.disponible) > 0 ? `${c.disponible} en sede` : "agotada"}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Deuda a cargar (USD)</Label>
                      <Input type="number" min="0" step="0.01" placeholder="0 = sin deuda" value={entrega.monto} onChange={(e) => setEntrega({ ...entrega, monto: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label>Cuotas (opcional)</Label>
                      <Input type="number" min="1" step="1" value={entrega.cuotas} onChange={(e) => setEntrega({ ...entrega, cuotas: e.target.value })} />
                    </div>
                    <p className="text-xs text-muted-foreground sm:col-span-3">Al guardar se descuenta 1 camisa de esa talla del stock de Uniformes y se carga la deuda «Camisa» en su ficha.</p>
                  </div>
                )}
              </div>
            )}
            <div className="space-y-1 sm:col-span-2"><Label>Comentarios</Label><Textarea rows={2} {...register("comentarios")} /></div>
          </div>

          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold">{rotativo ? "Horario rotativo" : "Horario semanal"}</h3>
              <span className="text-sm text-muted-foreground">{rotativo ? <>Promedio: <b className="text-foreground">{horasRotativo} h</b> por semana</> : <>Total: <b className="text-foreground">{horas} h</b> por semana</>}</span>
            </div>
            {tipo === "Regular" && (
              <Alert><Info className="h-4 w-4" /><AlertDescription>El horario del chopper Regular es una preferencia de disponibilidad, no un turno obligatorio.</AlertDescription></Alert>
            )}
            <Controller control={control} name="rotativo" render={({ field }) => (
              <div className="flex items-center gap-2"><Switch checked={field.value} onCheckedChange={field.onChange} /><Label>Trabaja cada cierto número de días (p. ej. día por medio)</Label></div>)} />
            {rotativo && (
              <div className="space-y-3 rounded-md border bg-muted/40 p-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label>Turno que trabaja</Label>
                    <Controller control={control} name="rotativo_turno" render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger><SelectValue placeholder="Elegir turno" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={SIN}>Elegir turno</SelectItem>
                          {turnosDisp.filter((t) => t.hora_inicio).map((t) => <SelectItem key={t.codigo} value={t.codigo}>{t.codigo} · {t.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )} />
                    {err("rotativo_turno")}
                  </div>
                  <div className="space-y-1">
                    <Label>Frecuencia</Label>
                    <Controller control={control} name="rotativo_cada" render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {ROTATIVO_CADA.map((n) => <SelectItem key={n} value={String(n)}>{n === 2 ? "Día por medio (1 sí, 1 no)" : `Cada ${n} días`}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )} />
                  </div>
                  <div className="space-y-1">
                    <Label>Un día en que le toca</Label>
                    <Input type="date" {...register("rotativo_desde")} />
                    {err("rotativo_desde")}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {rotDesde && rotTurno !== SIN ? `Trabaja ${turnoTexto(rotTurno, turnos)} el ${formatFecha(rotDesde)} y luego ${rotCada === "2" ? "un día sí y uno no" : `cada ${rotCada} días`}; los días en medio quedan Libre. ` : ""}
                  Se actualiza solo cada día. Si un día puntual no puede o cambia, cárgalo en su ficha → Horario → Cambios por fecha. Antes de esa fecha rige el horario semanal.
                </p>
              </div>
            )}
            <div className={`grid gap-2 sm:grid-cols-7 ${rotativo ? "hidden" : ""}`}>
              {DIAS.map((d, i) => (
                <div key={d.campo} className="space-y-1">
                  <Label className="text-xs">{d.largo}</Label>
                  <Controller control={control} name={d.campo} render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="px-2"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={SIN}>Sin asignar</SelectItem>
                        {turnosDisp.map((t) => <SelectItem key={t.codigo} value={t.codigo}>{t.codigo} · {t.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )} />
                  <p className={`text-[11px] leading-tight ${semana[i] === SIN ? "text-destructive" : "text-muted-foreground"}`}>{turnoTexto(semana[i] === SIN ? null : semana[i], turnos)}</p>
                </div>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar}>Cancelar</Button>
            <Button type="submit" disabled={guardar.isPending}>{guardar.isPending ? "Guardando…" : "Guardar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
