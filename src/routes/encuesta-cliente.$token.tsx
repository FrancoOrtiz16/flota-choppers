import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { ThemeToggle } from "@/lib/theme";
import { leerEncuestaCliente, responderEncuestaCliente } from "@/lib/investigacion-clientes.functions";
import { FALTANTES, INTENCION, MOTIVOS, respuestaClienteSchema } from "@/lib/investigacion-clientes";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// Encuesta pública para clientes que no han comprado: motivo real, qué les falta e intención de compra.
export const Route = createFileRoute("/encuesta-cliente/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Cuéntanos tu experiencia — Choppi" },
      { name: "description", content: "Tres preguntas rápidas para mejorar Choppi." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: EncuestaCliente,
});

const opcion = (activa: boolean) => cn(
  "w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
  activa ? "border-primary bg-primary/10 font-medium text-primary" : "bg-card hover:bg-muted",
);

function EncuestaCliente() {
  const { token } = Route.useParams();
  const leer = useServerFn(leerEncuestaCliente);
  const responder = useServerFn(responderEncuestaCliente);
  const encuesta = useQuery({ queryKey: ["encuesta-cliente", token], queryFn: () => leer({ data: { token } }), retry: false, refetchOnWindowFocus: false });
  const [motivo, setMotivo] = useState("");
  const [faltantes, setFaltantes] = useState<string[]>([]);
  const [intencion, setIntencion] = useState(0);
  const [comentario, setComentario] = useState("");
  const [errorForm, setErrorForm] = useState("");

  const enviar = useMutation({
    mutationFn: async () => {
      const r = respuestaClienteSchema.safeParse({ token, motivo, faltantes, intencion, comentario });
      if (!r.success) throw new Error(r.error.issues[0]?.message ?? "Revisa tus respuestas.");
      return responder({ data: r.data });
    },
    onMutate: () => setErrorForm(""),
    onError: (e: Error) => setErrorForm(e.message),
  });
  const alternarFaltante = (f: string) => setFaltantes((x) => (x.includes(f) ? x.filter((y) => y !== f) : x.length >= 3 ? x : [...x, f]));
  const nombre = encuesta.data?.nombre;

  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <img src="/logo.png" alt="Choppi" className="size-9 rounded-lg" />
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">Ayúdanos a mejorar</p><p className="text-xs text-muted-foreground">Choppi</p></div>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 py-5">
        {encuesta.isLoading && <Skeleton className="h-96 w-full" />}
        {encuesta.error && <p className="flex items-start gap-2 rounded-lg border border-state-error/30 bg-state-error/10 p-3 text-sm text-state-error"><CircleAlert className="mt-0.5 size-4 shrink-0" />{encuesta.error.message}</p>}
        {enviar.data ? (
          <Card className="space-y-2 p-6 text-center">
            <CheckCircle2 className="mx-auto size-10 text-state-activo" />
            <p className="text-lg font-semibold">¡Gracias{enviar.data.nombre ? `, ${enviar.data.nombre}` : ""}!</p>
            <p className="text-sm text-muted-foreground">Tu respuesta nos ayuda a mejorar Choppi. Pronto tendremos novedades para ti.</p>
          </Card>
        ) : encuesta.data && (
          <>
            <div className="space-y-1">
              <p className="text-lg font-semibold">Hola{nombre ? ` ${nombre}` : ""} 👋</p>
              <p className="text-sm text-muted-foreground">Vimos que todavía no has hecho tu primera compra. Queremos saber el motivo real para mejorar. Son 3 preguntas y toma menos de un minuto.</p>
              {encuesta.data.respondida && <p className="text-xs text-muted-foreground">Ya nos respondiste antes: si envías de nuevo, tu respuesta se reemplaza.</p>}
            </div>

            <Card className="space-y-3 p-4">
              <p className="font-semibold">1. ¿Cuál es el motivo principal por el que no has comprado?</p>
              <div className="grid gap-2" role="radiogroup" aria-label="Motivo principal">
                {MOTIVOS.map((m) => (
                  <button key={m.motivo} type="button" role="radio" aria-checked={motivo === m.motivo} className={opcion(motivo === m.motivo)} onClick={() => setMotivo(m.motivo)}>{m.motivo}</button>
                ))}
              </div>
            </Card>

            <Card className="space-y-3 p-4">
              <div><p className="font-semibold">2. ¿Qué te falta para usar Choppi?</p><p className="text-xs text-muted-foreground">Marca hasta 3 ({faltantes.length}/3).</p></div>
              <div className="grid gap-2">
                {FALTANTES.map((f) => {
                  const activa = faltantes.includes(f.faltante);
                  return <button key={f.faltante} type="button" role="checkbox" aria-checked={activa} disabled={!activa && faltantes.length >= 3} className={cn(opcion(activa), "disabled:opacity-50")} onClick={() => alternarFaltante(f.faltante)}>{f.faltante}</button>;
                })}
              </div>
            </Card>

            <Card className="space-y-3 p-4">
              <p className="font-semibold">3. ¿Qué tan probable es que compres en Choppi el próximo mes?</p>
              <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Probabilidad de compra">
                {INTENCION.map((i) => (
                  <button key={i.valor} type="button" role="radio" aria-checked={intencion === i.valor} className={cn(opcion(intencion === i.valor), "flex flex-col items-center gap-0.5 px-1 text-center")} onClick={() => setIntencion(i.valor)}>
                    <span className="text-base font-semibold">{i.valor}</span><span className="text-[11px] leading-tight">{i.texto}</span>
                  </button>
                ))}
              </div>
            </Card>

            <Card className="space-y-3 p-4">
              <div className="space-y-1"><Label htmlFor="ec-comentario">¿Algo más que quieras contarnos? (opcional)</Label>
                <Textarea id="ec-comentario" rows={3} maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Qué producto buscabas, qué pasó al registrarte, qué te gustaría…" />
              </div>
              {errorForm && <p className="flex items-start gap-2 text-sm text-state-error"><CircleAlert className="mt-0.5 size-4 shrink-0" />{errorForm}</p>}
              <Button className="w-full" disabled={enviar.isPending} onClick={() => enviar.mutate()}>{enviar.isPending ? "Enviando…" : "Enviar respuesta"}</Button>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
