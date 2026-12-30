import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clock, Plus, Pencil, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatHora12 } from "@/lib/format";
import { useTurnos, traducirErrorDb, type Turno } from "@/lib/flota";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemandaCobertura } from "@/components/turnos/DemandaCobertura";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/turnos")({
  head: () => ({
    meta: [
      { title: "Turnos — Choppi Operations" },
      { name: "description", content: "Catálogo de turnos y demanda de pedidos frente a la cobertura de la flota." },
      { property: "og:title", content: "Turnos — Choppi Operations" },
      { property: "og:description", content: "Catálogo de turnos con horas, breaks y horas efectivas." },
    ],
  }),
  component: Turnos,
});

type Form = {
  id?: string; codigo: string; nombre: string; aplica_a: string; hora_inicio: string; hora_fin: string;
  break_inicio: string; break_fin: string; color: string; descripcion: string; cuenta_cobertura: boolean;
};
const vacio: Form = { codigo: "", nombre: "", aplica_a: "Ambos", hora_inicio: "", hora_fin: "", break_inicio: "", break_fin: "", color: "#FF7A00", descripcion: "", cuenta_cobertura: true };
const hm = (t: string | null) => (t ? t.slice(0, 5) : "");

function validar(f: Form): string | null {
  if (!/^[A-Z0-9]{1,6}$/.test(f.codigo)) return "El código debe tener de 1 a 6 letras mayúsculas o números.";
  if (f.nombre.trim().length < 2) return "Escribe el nombre del turno.";
  if (!!f.hora_inicio !== !!f.hora_fin) return "Indica inicio y fin, o deja ambos vacíos (turno sin horario).";
  if (f.hora_inicio && f.hora_fin <= f.hora_inicio) return "La hora de fin debe ser mayor que la de inicio.";
  if (!!f.break_inicio !== !!f.break_fin) return "Indica inicio y fin del break, o deja ambos vacíos.";
  if (f.break_inicio) {
    if (!f.hora_inicio) return "Un turno sin horario no puede tener break.";
    if (f.break_fin <= f.break_inicio) return "El fin del break debe ser mayor que su inicio.";
    if (f.break_inicio < f.hora_inicio || f.break_fin > f.hora_fin) return "El break debe quedar dentro del turno.";
  }
  return null;
}

function Turnos() {
  const { esAdmin, cargando } = useAuth();
  const qc = useQueryClient();
  const { data: turnos, isLoading } = useTurnos();
  const [form, setForm] = useState<Form | null>(null);
  const [borrar, setBorrar] = useState<{ t: Turno; uso: number } | null>(null);

  const guardar = useMutation({
    mutationFn: async (f: Form) => {
      const err = validar(f);
      if (err) throw new Error(err);
      const fila = {
        codigo: f.codigo, nombre: f.nombre.trim(), aplica_a: f.aplica_a,
        hora_inicio: f.hora_inicio || null, hora_fin: f.hora_fin || null,
        break_inicio: f.break_inicio || null, break_fin: f.break_fin || null,
        color: f.color, descripcion: f.descripcion, cuenta_cobertura: f.hora_inicio ? f.cuenta_cobertura : false,
      };
      const { error } = f.id ? await supabase.from("turnos").update(fila).eq("id", f.id) : await supabase.from("turnos").insert(fila);
      if (error) throw new Error(traducirErrorDb(error.message));
    },
    onSuccess: () => { toast.success("Turno guardado"); setForm(null); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const pedirBorrar = async (t: Turno) => {
    const { data } = await supabase.rpc("turno_uso", { _codigo: t.codigo });
    setBorrar({ t, uso: data ?? 0 });
  };
  const eliminar = useMutation({
    mutationFn: async (t: Turno) => {
      const { error } = await supabase.from("turnos").delete().eq("id", t.id);
      if (error) throw new Error(traducirErrorDb(error.message));
    },
    onSuccess: () => { toast.success("Turno eliminado"); setBorrar(null); qc.invalidateQueries({ queryKey: ["turnos"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!cargando && !esAdmin) return <Navigate to="/" />;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <AppLayout titulo="Turnos" breadcrumbs={["Inicio", "Turnos"]}
      acciones={<Button onClick={() => setForm(vacio)}><Plus className="mr-1 h-4 w-4" />Nuevo turno</Button>}>
      <Tabs defaultValue="catalogo" className="space-y-4">
      <TabsList><TabsTrigger value="catalogo">Catálogo de turnos</TabsTrigger><TabsTrigger value="demanda">Demanda vs cobertura</TabsTrigger></TabsList>
      <TabsContent value="demanda"><DemandaCobertura /></TabsContent>
      <TabsContent value="catalogo">
      <Card className="overflow-x-auto">
        {isLoading ? <div className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        : !turnos?.length ? <EstadoVacio icono={Clock} titulo="Aún no hay turnos" descripcion="Crea el primer turno del catálogo." accion="Nuevo turno" onAccion={() => setForm(vacio)} />
        : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Código</TableHead><TableHead>Nombre</TableHead><TableHead>Aplica a</TableHead>
              <TableHead>Horario</TableHead><TableHead>Break</TableHead><TableHead className="text-right">Horas efectivas</TableHead>
              <TableHead>Cobertura</TableHead><TableHead className="text-right">Acciones</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {turnos.map((t) => (
                <TableRow key={t.id}>
                  <TableCell><span className="inline-flex items-center gap-2 font-semibold"><span className="h-3 w-3 rounded-full" style={{ background: t.color }} />{t.codigo}</span></TableCell>
                  <TableCell>{t.nombre}{t.descripcion && <p className="text-xs text-muted-foreground">{t.descripcion}</p>}</TableCell>
                  <TableCell><Badge variant="outline">{t.aplica_a}</Badge></TableCell>
                  <TableCell>{t.hora_inicio ? `${formatHora12(t.hora_inicio)} – ${formatHora12(t.hora_fin!)}` : "Sin horario"}</TableCell>
                  <TableCell>{t.break_inicio ? `${formatHora12(t.break_inicio)} – ${formatHora12(t.break_fin!)}` : "—"}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{Number(t.horas_efectivas)} h</TableCell>
                  <TableCell>{t.cuenta_cobertura ? "Sí" : "No"}</TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setForm({ id: t.id, codigo: t.codigo, nombre: t.nombre, aplica_a: t.aplica_a, hora_inicio: hm(t.hora_inicio), hora_fin: hm(t.hora_fin), break_inicio: hm(t.break_inicio), break_fin: hm(t.break_fin), color: t.color, descripcion: t.descripcion, cuenta_cobertura: t.cuenta_cobertura })}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Borrar" onClick={() => pedirBorrar(t)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      </TabsContent>
      </Tabs>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? "Editar turno" : "Nuevo turno"}</DialogTitle></DialogHeader>
          {form && (
            <form className="grid grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); guardar.mutate(form); }}>
              <div className="space-y-2"><Label>Código</Label><Input value={form.codigo} onChange={(e) => set("codigo", e.target.value.toUpperCase())} maxLength={6} /></div>
              <div className="space-y-2"><Label>Nombre</Label><Input value={form.nombre} onChange={(e) => set("nombre", e.target.value)} /></div>
              <div className="space-y-2"><Label>Aplica a</Label>
                <Select value={form.aplica_a} onValueChange={(v) => set("aplica_a", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{["Fijo", "Regular", "Ambos"].map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2"><Label>Color</Label><Input type="color" value={form.color} onChange={(e) => set("color", e.target.value)} className="h-10 p-1" /></div>
              <div className="space-y-2"><Label>Hora de inicio</Label><Input type="time" value={form.hora_inicio} onChange={(e) => set("hora_inicio", e.target.value)} /></div>
              <div className="space-y-2"><Label>Hora de fin</Label><Input type="time" value={form.hora_fin} onChange={(e) => set("hora_fin", e.target.value)} /></div>
              <div className="space-y-2"><Label>Inicio de break (opcional)</Label><Input type="time" value={form.break_inicio} onChange={(e) => set("break_inicio", e.target.value)} /></div>
              <div className="space-y-2"><Label>Fin de break (opcional)</Label><Input type="time" value={form.break_fin} onChange={(e) => set("break_fin", e.target.value)} /></div>
              <div className="col-span-2 space-y-2"><Label>Descripción</Label><Textarea value={form.descripcion} onChange={(e) => set("descripcion", e.target.value)} rows={2} /></div>
              <div className="col-span-2 flex items-center gap-2"><Switch checked={form.cuenta_cobertura} onCheckedChange={(v) => set("cuenta_cobertura", v)} disabled={!form.hora_inicio} /><Label>Cuenta como cobertura en los mapas</Label></div>
              <DialogFooter className="col-span-2">
                <Button type="button" variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
                <Button type="submit" disabled={guardar.isPending}>{guardar.isPending ? "Guardando…" : "Guardar"}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!borrar} onOpenChange={(o) => !o && setBorrar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{borrar?.uso ? "No se puede borrar este turno" : `¿Borrar el turno ${borrar?.t.codigo}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {borrar?.uso
                ? `Está asignado a ${borrar.uso} chopper${borrar.uso === 1 ? "" : "s"}. Cámbiales el turno primero.`
                : "Esta acción no se puede deshacer."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{borrar?.uso ? "Entendido" : "Cancelar"}</AlertDialogCancel>
            {!borrar?.uso && <AlertDialogAction onClick={() => borrar && eliminar.mutate(borrar.t)}>Borrar</AlertDialogAction>}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
