import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

export function AvisoSalida() {
  const { esAdmin } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["aviso-salida"],
    enabled: esAdmin,
    queryFn: async () => {
      const [c, h] = await Promise.all([
        supabase.from("aviso_salida_config").select("mensaje, activo").eq("id", 1).single(),
        supabase.from("aviso_salida_horarios").select("dia, hora").order("dia"),
      ]);
      if (c.error) throw c.error;
      if (h.error) throw h.error;
      return { config: c.data, horarios: h.data };
    },
  });
  const [mensaje, setMensaje] = useState("");
  const [activo, setActivo] = useState(false);
  const [horas, setHoras] = useState<Record<number, string>>({});
  useEffect(() => {
    if (!data) return;
    setMensaje(data.config.mensaje);
    setActivo(data.config.activo);
    setHoras(Object.fromEntries(data.horarios.map((h) => [h.dia, h.hora?.slice(0, 5) ?? ""])));
  }, [data]);

  const guardar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("aviso_salida_config").update({ mensaje: mensaje.trim(), activo, updated_at: new Date().toISOString() }).eq("id", 1);
      if (error) throw new Error("No se pudo guardar el mensaje (entre 5 y 2000 caracteres).");
      for (let d = 1; d <= 7; d++) {
        const { error: e } = await supabase.from("aviso_salida_horarios").update({ hora: horas[d] || null }).eq("dia", d);
        if (e) throw new Error("No se pudieron guardar los horarios.");
      }
    },
    onSuccess: () => { toast.success("Aviso de salida guardado"); qc.invalidateQueries({ queryKey: ["aviso-salida"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!esAdmin) return <p className="rounded-lg bg-muted p-3 text-sm">Solo Administración puede ver y configurar el aviso de salida.</p>;
  if (isLoading || !data) return <Skeleton className="h-80 max-w-3xl" />;

  return (
    <Card className="max-w-3xl space-y-5 p-5">
      <div>
        <h3 className="font-semibold">Aviso de salida por Slack</h3>
        <p className="text-sm text-muted-foreground">A la hora indicada de cada día (hora de Caracas) se envía a Slack el mensaje que escribas aquí, una sola vez por día. Deja vacío un día para no enviar nada.</p>
      </div>
      <div className="flex items-center gap-3">
        <Switch id="aviso-activo" checked={activo} onCheckedChange={setActivo} />
        <Label htmlFor="aviso-activo">{activo ? "Envío automático activado" : "Envío automático pausado"}</Label>
      </div>
      <div className="space-y-1">
        <Label htmlFor="aviso-msg">Mensaje</Label>
        <Textarea id="aviso-msg" rows={3} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {DIAS.map((nombre, i) => (
          <div key={nombre} className="flex items-center gap-2">
            <Label htmlFor={`aviso-dia-${i + 1}`} className="w-24">{nombre}</Label>
            <Input id={`aviso-dia-${i + 1}`} type="time" className="w-36" value={horas[i + 1] ?? ""} onChange={(e) => setHoras({ ...horas, [i + 1]: e.target.value })} />
            {horas[i + 1] && <Button type="button" size="sm" variant="ghost" onClick={() => setHoras({ ...horas, [i + 1]: "" })}>Quitar</Button>}
          </div>
        ))}
      </div>
      <Button onClick={() => guardar.mutate()} disabled={guardar.isPending || mensaje.trim().length < 5}>{guardar.isPending ? "Guardando…" : "Guardar"}</Button>
    </Card>
  );
}
