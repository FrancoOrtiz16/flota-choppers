import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, CircleAlert, MapPin, Trash2 } from "lucide-react";
import { ThemeToggle } from "@/lib/theme";
import { leerEncuestaZonas, responderEncuestaZonas } from "@/lib/zona-operativa.functions";
import { CIUDADES, MOTIVOS_ZONA, RADIOS, colorMotivo, dentroDe, respuestaZonasSchema, textoRadio, type Ciudad } from "@/lib/zona-operativa";
import { MapaZonasLazy } from "@/components/zonas/MapaZonasLazy";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Página pública de la encuesta de zona operativa: el chopper marca en el mapa las zonas que no se deberían trabajar.
export const Route = createFileRoute("/zona-operativa/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Zona operativa — Choppi" },
      { name: "description", content: "Marca en el mapa las zonas que no se deberían trabajar y por qué." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ZonaOperativaPublica,
});

type Borrador = { clave: string; ciudad: Ciudad; lat: number; lng: number; radio_m: (typeof RADIOS)[number]; motivo: string; detalle: string };
const SIN = "__sin";

function ZonaOperativaPublica() {
  const { token } = Route.useParams();
  const leer = useServerFn(leerEncuestaZonas);
  const responder = useServerFn(responderEncuestaZonas);
  const encuesta = useQuery({ queryKey: ["zona-operativa", token], queryFn: () => leer({ data: { token } }), retry: false, refetchOnWindowFocus: false });
  const [ciudad, setCiudad] = useState<Ciudad>("Caracas");
  const [zonas, setZonas] = useState<Borrador[]>([]);
  const [elegida, setElegida] = useState<string | null>(null);
  const [cedula, setCedula] = useState("");
  const [comentario, setComentario] = useState("");
  const [errorForm, setErrorForm] = useState("");

  const enviar = useMutation({
    mutationFn: async () => {
      const r = respuestaZonasSchema.safeParse({
        token, cedula, comentario,
        zonas: zonas.map(({ ciudad, lat, lng, radio_m, motivo, detalle }) => ({ ciudad, lat, lng, radio_m, motivo, detalle })),
      });
      if (!r.success) throw new Error(r.error.issues[0]?.message ?? "Revisa los datos.");
      return responder({ data: r.data });
    },
    onMutate: () => setErrorForm(""),
    onError: (e: Error) => setErrorForm(e.message),
  });
  const tocar = (lat: number, lng: number) => {
    if (!dentroDe(ciudad, lat, lng)) { setErrorForm(`Ese punto queda fuera de ${ciudad}: marca dentro del recuadro punteado.`); return; }
    setErrorForm("");
    const clave = crypto.randomUUID();
    setZonas((z) => [...z, { clave, ciudad, lat, lng, radio_m: 500, motivo: "", detalle: "" }]);
    setElegida(clave);
  };
  const cambiar = (clave: string, cambios: Partial<Borrador>) => setZonas((z) => z.map((x) => (x.clave === clave ? { ...x, ...cambios } : x)));
  const deCiudad = zonas.filter((z) => z.ciudad === ciudad);

  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <img src="/logo.png" alt="Choppi" className="size-9 rounded-lg" />
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{encuesta.data?.titulo ?? "Zona operativa"}</p><p className="text-xs text-muted-foreground">Choppi</p></div>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        {encuesta.isLoading && <Skeleton className="h-96 w-full" />}
        {encuesta.error && <p className="flex items-start gap-2 rounded-lg border border-state-error/30 bg-state-error/10 p-3 text-sm text-state-error"><CircleAlert className="mt-0.5 size-4 shrink-0" />{encuesta.error.message}</p>}
        {enviar.data ? (
          <Card className="space-y-2 p-6 text-center">
            <CheckCircle2 className="mx-auto size-10 text-state-activo" />
            <p className="text-lg font-semibold">¡Gracias, {enviar.data.nombre}!</p>
            <p className="text-sm text-muted-foreground">Guardamos {enviar.data.zonas === 1 ? "1 zona" : `${enviar.data.zonas} zonas`}. Si quieres cambiar algo, vuelve a abrir el enlace y envía de nuevo: tu respuesta anterior se reemplaza.</p>
          </Card>
        ) : encuesta.data && (
          <>
            <p className="text-sm">{encuesta.data.pregunta}</p>
            <Tabs value={ciudad} onValueChange={(v) => { setCiudad(v as Ciudad); setElegida(null); }}>
              <TabsList className="grid w-full grid-cols-2">{CIUDADES.map((c) => <TabsTrigger key={c.nombre} value={c.nombre}>{c.nombre}{zonas.some((z) => z.ciudad === c.nombre) && ` (${zonas.filter((z) => z.ciudad === c.nombre).length})`}</TabsTrigger>)}</TabsList>
            </Tabs>
            <MapaZonasLazy ciudad={ciudad} onTocar={tocar} seleccion={elegida} onElegir={setElegida}
              zonas={deCiudad.map((z) => ({ clave: z.clave, lat: z.lat, lng: z.lng, radio_m: z.radio_m, motivo: z.motivo || null }))} />
            <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3.5" />Toca el mapa dentro del recuadro punteado para marcar una zona; toca un círculo para editarlo. Puedes marcar zonas en las dos ciudades.</p>

            {zonas.map((z, i) => (
              <Card key={z.clave} className={`space-y-3 p-4 ${elegida === z.clave ? "ring-2 ring-primary" : ""}`} onClick={() => { setElegida(z.clave); if (z.ciudad !== ciudad) setCiudad(z.ciudad); }}>
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 font-semibold"><span className="size-3 rounded-full" style={{ background: z.motivo ? colorMotivo(z.motivo) : "#52514e" }} />Zona {i + 1} · {z.ciudad}</p>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Quitar zona ${i + 1}`} onClick={(e) => { e.stopPropagation(); setZonas((x) => x.filter((y) => y.clave !== z.clave)); }}><Trash2 className="h-4 w-4" /></Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1"><Label>¿Por qué no se debería trabajar?</Label>
                    <Select value={z.motivo || SIN} onValueChange={(v) => cambiar(z.clave, { motivo: v === SIN ? "" : v })}>
                      <SelectTrigger><SelectValue placeholder="Elegir motivo" /></SelectTrigger>
                      <SelectContent><SelectItem value={SIN}>Elegir motivo</SelectItem>{MOTIVOS_ZONA.map((m) => <SelectItem key={m.motivo} value={m.motivo}>{m.motivo}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1"><Label>Tamaño de la zona</Label>
                    <Select value={String(z.radio_m)} onValueChange={(v) => cambiar(z.clave, { radio_m: Number(v) as Borrador["radio_m"] })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{RADIOS.map((r) => <SelectItem key={r} value={String(r)}>Radio de {textoRadio(r)}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1 sm:col-span-2"><Label>Detalle (opcional)</Label><Input maxLength={500} value={z.detalle} onChange={(e) => cambiar(z.clave, { detalle: e.target.value })} placeholder="Nombre del sector, calle, horario en que pasa…" /></div>
                </div>
              </Card>
            ))}

            <Card className="space-y-3 p-4">
              <div className="space-y-1"><Label htmlFor="zo-comentario">Comentario general (opcional)</Label><Textarea id="zo-comentario" rows={2} maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="zo-cedula">Tu cédula</Label><Input id="zo-cedula" inputMode="numeric" placeholder="12345678" value={cedula} onChange={(e) => setCedula(e.target.value)} /><p className="text-xs text-muted-foreground">Solo para saber quién respondió. Si ya respondiste, tu respuesta se reemplaza.</p></div>
              {errorForm && <p className="flex items-start gap-2 text-sm text-state-error"><CircleAlert className="mt-0.5 size-4 shrink-0" />{errorForm}</p>}
              <Button className="w-full" disabled={enviar.isPending || !zonas.length} onClick={() => enviar.mutate()}>{enviar.isPending ? "Enviando…" : `Enviar ${zonas.length === 1 ? "1 zona" : `${zonas.length} zonas`}`}</Button>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
