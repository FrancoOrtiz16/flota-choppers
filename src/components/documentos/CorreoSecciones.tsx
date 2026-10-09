import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertCircle, Mail, Paperclip, Pencil, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { esSoloDescarga, useModelos } from "@/lib/documentos";
import {
  esCorreo,
  separarCorreos,
  useCorreosEnviados,
  usePlantillasCorreo,
  type CorreoPlantilla,
} from "@/lib/correo";
import { formatFechaHora } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type FormPlantilla = {
  id?: string;
  nombre: string;
  asunto: string;
  mensaje: string;
  cc: string;
  anexos: string[];
  activo: boolean;
};
const VACIA: FormPlantilla = {
  nombre: "",
  asunto: "",
  mensaje: "",
  cc: "",
  anexos: [],
  activo: true,
};

// Mensajes guardados: asunto y mensaje con llaves, copias fijas y anexos de solo descarga que se adjuntan solos.
export function MensajesGuardados() {
  const { data: plantillas } = usePlantillasCorreo();
  const { data: modelos } = useModelos();
  const anexosDisponibles = (modelos ?? []).filter(esSoloDescarga);
  const [form, setForm] = useState<FormPlantilla | null>(null);

  const guardar = useMutation({
    mutationFn: async (f: FormPlantilla) => {
      const cc = separarCorreos(f.cc);
      const malos = cc.filter((c) => !esCorreo(c));
      if (malos.length) throw new Error(`Correo no válido en CC: ${malos.join(", ")}`);
      const fila = {
        nombre: f.nombre.trim(),
        asunto: f.asunto.trim(),
        mensaje: f.mensaje,
        cc,
        anexos: f.anexos,
        activo: f.activo,
      };
      const { error } = f.id
        ? await supabase.from("correo_plantillas").update(fila).eq("id", f.id)
        : await supabase.from("correo_plantillas").insert(fila);
      if (error)
        throw new Error(
          error.message.includes("row-level security")
            ? "Solo administración puede guardar mensajes."
            : "No se pudo guardar el mensaje.",
        );
    },
    onSuccess: () => {
      toast.success("Mensaje guardado");
      setForm(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const editar = (p: CorreoPlantilla) =>
    setForm({
      id: p.id,
      nombre: p.nombre,
      asunto: p.asunto,
      mensaje: p.mensaje,
      cc: p.cc.join(", "),
      anexos: p.anexos,
      activo: p.activo,
    });
  const nombreAnexo = (id: string) => modelos?.find((m) => m.id === id)?.nombre;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Mensajes guardados</h2>
          <p className="text-sm text-muted-foreground">
            Se cargan en el correo con un clic. Usa llaves como {"{nombre}"} para los datos de la
            persona.
          </p>
        </div>
        <Button variant="outline" onClick={() => setForm(VACIA)}>
          <Plus className="mr-1 h-4 w-4" />
          Nuevo mensaje
        </Button>
      </div>
      {!plantillas?.length ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          Todavía no hay mensajes guardados.
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {plantillas.map((p) => (
            <Card key={p.id} className={`space-y-2 p-5 ${p.activo ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {p.nombre}
                    {!p.activo && " · Desactivado"}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {p.asunto || "Sin asunto"}
                  </p>
                </div>
                <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => editar(p)}>
                  <Pencil className="h-4 w-4" />
                </Button>
              </div>
              {(p.cc.length > 0 || p.anexos.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {p.cc.map((c) => (
                    <Badge key={c} variant="outline" className="font-normal">
                      CC {c}
                    </Badge>
                  ))}
                  {p.anexos.map((id) => (
                    <Badge key={id} variant="outline" className="font-normal">
                      <Paperclip className="mr-1 h-3 w-3" />
                      {nombreAnexo(id) ?? "Anexo eliminado"}
                    </Badge>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!form} onOpenChange={(o) => !o && !guardar.isPending && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar mensaje" : "Nuevo mensaje guardado"}</DialogTitle>
            <DialogDescription>
              Las llaves {"{nombre}"}, {"{cedula}"}, {"{fecha}"}… se llenan con los datos de la
              persona que elijas al enviar.
            </DialogDescription>
          </DialogHeader>
          {form && (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                guardar.mutate(form);
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="plantilla-nombre">Nombre</Label>
                <Input
                  id="plantilla-nombre"
                  required
                  minLength={2}
                  value={form.nombre}
                  placeholder="Bienvenida chopper regular"
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="plantilla-asunto">Asunto</Label>
                <Input
                  id="plantilla-asunto"
                  value={form.asunto}
                  maxLength={300}
                  placeholder="Bienvenido a Choppi, {nombre}"
                  onChange={(e) => setForm({ ...form, asunto: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="plantilla-mensaje">Mensaje</Label>
                <Textarea
                  id="plantilla-mensaje"
                  rows={7}
                  value={form.mensaje}
                  placeholder={"Hola {nombre},\nte enviamos tu contrato y los anexos…"}
                  onChange={(e) => setForm({ ...form, mensaje: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="plantilla-cc">Copias fijas (CC)</Label>
                <Input
                  id="plantilla-cc"
                  value={form.cc}
                  placeholder="rrhh@choppiapp.com, otro@choppiapp.com"
                  onChange={(e) => setForm({ ...form, cc: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Anexos que se adjuntan solos</Label>
                {!anexosDisponibles.length ? (
                  <p className="text-sm text-muted-foreground">
                    Sube los anexos de solo lectura en PDF (Subir modelo) para poder elegirlos aquí.
                  </p>
                ) : (
                  anexosDisponibles.map((m) => (
                    <label key={m.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={form.anexos.includes(m.id)}
                        onCheckedChange={(v) =>
                          setForm({
                            ...form,
                            anexos: v
                              ? [...form.anexos, m.id]
                              : form.anexos.filter((x) => x !== m.id),
                          })
                        }
                      />
                      {m.nombre}
                      {!m.activo && (
                        <span className="text-xs text-muted-foreground">(desactivado)</span>
                      )}
                    </label>
                  ))
                )}
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={form.activo}
                  onCheckedChange={(v) => setForm({ ...form, activo: v })}
                />
                <Label>Activo (aparece al redactar)</Label>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForm(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={guardar.isPending}>
                  {guardar.isPending ? "Guardando…" : "Guardar"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

// Historial de correos enviados (y los que fallaron, con el motivo).
export function CorreosEnviados() {
  const { data: envios } = useCorreosEnviados();
  const { data: personal } = useQuery({
    queryKey: ["profiles", "nombres"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, nombre, email");
      if (error) throw error;
      return data;
    },
  });
  const quien = (id: string | null) => {
    const p = personal?.find((x) => x.id === id);
    return p ? p.nombre || p.email : "";
  };
  const [busca, setBusca] = useState("");
  const t = busca.trim().toLowerCase();
  const lista = (envios ?? []).filter(
    (e) =>
      !t ||
      `${e.destinatario} ${e.asunto} ${e.para.join(" ")} ${e.cc.join(" ")}`
        .toLowerCase()
        .includes(t),
  );
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Correos enviados</h2>
        <Input
          className="max-w-xs"
          placeholder="Buscar por persona, correo o asunto…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>
      <Card className="divide-y">
        {!lista.length ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {envios?.length
              ? "Nada coincide con la búsqueda."
              : "Todavía no se ha enviado ningún correo."}
          </p>
        ) : (
          lista.map((e) => {
            const adjuntos = Array.isArray(e.adjuntos)
              ? (e.adjuntos as { nombre?: string }[]).map((a) => a.nombre).filter(Boolean)
              : [];
            return (
              <div key={e.id} className="flex gap-3 p-4">
                {e.estado === "enviado" ? (
                  <Mail className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                ) : (
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-state-error" />
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium">
                    {e.asunto}
                    {e.estado === "error" && (
                      <span className="ml-2 text-sm font-normal text-state-error">No se envió</span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Para {e.para.join(", ")}
                    {e.cc.length > 0 && ` · CC ${e.cc.join(", ")}`}
                  </p>
                  {adjuntos.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      <Paperclip className="mr-1 inline h-3 w-3" />
                      {adjuntos.join(", ")}
                    </p>
                  )}
                  {e.error && <p className="text-xs text-state-error">{e.error}</p>}
                  <p className="text-xs text-muted-foreground">
                    {formatFechaHora(e.created_at)}
                    {e.destinatario && ` · ${e.destinatario}`}
                    {quien(e.enviado_por) && ` · envió ${quien(e.enviado_por)}`}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </Card>
    </section>
  );
}
