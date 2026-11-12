import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ListOrdered, Pause, Play, SkipForward, Square, Trash2, Timer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useClientesInvestigacion, variablesEncuesta, type ClienteEstado } from "@/lib/investigacion-clientes";
import { armarMensaje, enlaceWhatsApp, numeroWhatsApp, useConfigWhatsApp } from "@/lib/whatsapp";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Cola de envío de la encuesta por WhatsApp Web: abre el chat de cada cliente con el mensaje ya escrito,
// espera el tiempo configurado (para que la persona lo envíe) y abre el siguiente. WhatsApp no permite enviar
// solo desde la web: el envío siempre lo hace la persona. La cola y el tiempo se guardan en este navegador.

export type ItemCola = { id: string; estado: "pendiente" | "abierto" | "saltado" };
type Fase = "detenida" | "contando" | "pausada" | "bloqueada";

const CLAVE_COLA = "choppi-cola-encuesta-clientes";
const CLAVE_INTERVALO = "choppi-cola-encuesta-intervalo";
const VENTANA = "choppi-whatsapp-cola";
export const INTERVALO_MIN = 5;
export const INTERVALO_MAX = 900;
const INTERVALO_BASE = 45;
const MOSTRAR = 200;

const leer = <T,>(clave: string, base: T): T => { try { const v = localStorage.getItem(clave); return v ? (JSON.parse(v) as T) : base; } catch { return base; } };
const guardar = (clave: string, v: unknown) => { try { localStorage.setItem(clave, JSON.stringify(v)); } catch { /* sin almacenamiento: la cola vive solo en esta pestaña */ } };

// Quién entra a la cola: tiene un número válido para WhatsApp y todavía no respondió.
export const entraEnCola = (c: ClienteEstado) => !!numeroWhatsApp(c.telefono) && c.estado !== "Respondió";

export function useColaEncuesta() {
  const [items, setItemsEstado] = useState<ItemCola[]>(() => (typeof window === "undefined" ? [] : leer<ItemCola[]>(CLAVE_COLA, [])));
  const setItems = useCallback((f: (prev: ItemCola[]) => ItemCola[]) => {
    setItemsEstado((prev) => { const n = f(prev); guardar(CLAVE_COLA, n); return n; });
  }, []);
  // Agrega al final los que no están pendientes ya (si estaban abiertos o saltados, vuelven a entrar); devuelve cuántos entraron.
  const agregar = useCallback((ids: string[]) => {
    const pendientes = new Set(items.filter((i) => i.estado === "pendiente").map((i) => i.id));
    const sumar = new Set(ids.filter((id) => !pendientes.has(id)));
    setItems((prev) => [...prev.filter((i) => !sumar.has(i.id) || i.estado === "pendiente"), ...[...sumar].map((id) => ({ id, estado: "pendiente" as const }))]);
    return sumar.size;
  }, [items, setItems]);
  return { items, setItems, agregar };
}

// Reloj que sigue corriendo con la pestaña en segundo plano (el navegador frena los temporizadores de las pestañas
// ocultas; los de un worker no). Si no se puede crear el worker, usa setInterval.
function useTic(activo: boolean, alTic: () => void) {
  const ref = useRef(alTic);
  ref.current = alTic;
  useEffect(() => {
    if (!activo) return;
    let worker: Worker | null = null;
    let url: string | null = null;
    let intervalo: ReturnType<typeof setInterval> | null = null;
    try {
      url = URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),500)"], { type: "text/javascript" }));
      worker = new Worker(url);
      worker.onmessage = () => ref.current();
    } catch {
      intervalo = setInterval(() => ref.current(), 500);
    }
    return () => { worker?.terminate(); if (url) URL.revokeObjectURL(url); if (intervalo) clearInterval(intervalo); };
  }, [activo]);
}

export function ColaWhatsApp({ cola, irAClientes }: { cola: ReturnType<typeof useColaEncuesta>; irAClientes: () => void }) {
  const qc = useQueryClient();
  const { items, setItems } = cola;
  const { data: clientes, isLoading } = useClientesInvestigacion();
  const { data: config, isLoading: cargandoConfig } = useConfigWhatsApp();
  const [intervalo, setIntervalo] = useState<number>(() => (typeof window === "undefined" ? INTERVALO_BASE : leer<number>(CLAVE_INTERVALO, INTERVALO_BASE)));
  const [textoIntervalo, setTextoIntervalo] = useState(String(intervalo));
  const [fase, setFase] = useState<Fase>("detenida");
  const [hasta, setHasta] = useState(0);
  const [ahora, setAhora] = useState(() => Date.now());
  const [ultimo, setUltimo] = useState<string | null>(null);
  const ventana = useRef<Window | null>(null);

  const porId = useMemo(() => new Map((clientes ?? []).map((c) => [c.id, c])), [clientes]);
  const visibles = useMemo(() => items.filter((i) => porId.has(i.id)), [items, porId]);
  const pendientes = visibles.filter((i) => i.estado === "pendiente");
  const hechos = visibles.length - pendientes.length;
  const siguiente = pendientes[0] ? porId.get(pendientes[0].id) : undefined;
  const restante = Math.max(0, Math.ceil((hasta - ahora) / 1000));

  const cambiarIntervalo = (t: string) => {
    setTextoIntervalo(t);
    const n = Number(t);
    if (Number.isInteger(n) && n >= INTERVALO_MIN && n <= INTERVALO_MAX) { setIntervalo(n); guardar(CLAVE_INTERVALO, n); }
  };
  const intervaloValido = String(intervalo) === textoIntervalo.trim();

  // Abre el chat en la ventana de WhatsApp Web anterior si el navegador aún la deja controlar; WhatsApp Web corta ese
  // vínculo al cargar (Cross-Origin-Opener-Policy), así que en la práctica cada chat abre una pestaña nueva, y sin un clic
  // el navegador solo lo permite si este sitio tiene permitidas las ventanas emergentes. Si la bloquea, devuelve false.
  const abrirVentana = (url: string) => {
    const w = ventana.current;
    if (w && !w.closed) {
      try { w.location.href = url; w.focus(); return true; } catch { /* la ventana ya no es nuestra: se abre otra */ }
    }
    const nueva = window.open("about:blank", VENTANA);
    if (!nueva) return false;
    try { nueva.opener = null; } catch { /* sin acceso: no pasa nada */ }
    nueva.location.href = url;
    ventana.current = nueva;
    return true;
  };

  const marcar = (id: string, estado: ItemCola["estado"]) => setItems((prev) => prev.map((i) => (i.id === id && i.estado === "pendiente" ? { ...i, estado } : i)));

  // Abre el siguiente pendiente. Salta (sin esperar) a quien ya respondió o perdió el número.
  const abrirSiguiente = () => {
    if (!config) return;
    const lista = items.filter((i) => i.estado === "pendiente" && porId.has(i.id));
    let k = 0;
    let c: ClienteEstado | undefined;
    for (; k < lista.length; k++) {
      c = porId.get(lista[k]!.id);
      if (c && entraEnCola(c)) break;
      marcar(lista[k]!.id, "saltado");
      c = undefined;
    }
    if (!c) { setFase("detenida"); toast.success("Cola terminada."); return; }
    const texto = armarMensaje(config.plantillas["encuesta_cliente"] ?? "", variablesEncuesta(c), config.ajustes);
    if (!abrirVentana(enlaceWhatsApp("web", numeroWhatsApp(c.telefono)!, texto))) {
      setFase("bloqueada");
      return;
    }
    const cliente = c;
    marcar(cliente.id, "abierto");
    setUltimo(cliente.id);
    void supabase.rpc("marcar_cliente_contactado", { _id: cliente.id }).then(({ error }) => {
      if (error) toast.error(`No se registró el contacto de ${cliente.nombre || "un cliente"}: ${error.message}`);
      else void qc.invalidateQueries({ queryKey: ["investigacion-clientes"] });
    });
    if (k + 1 < lista.length) { setHasta(Date.now() + intervalo * 1000); setAhora(Date.now()); setFase("contando"); }
    else { setFase("detenida"); toast.success("Se abrió el último chat de la cola."); }
  };
  const abrirRef = useRef(abrirSiguiente);
  abrirRef.current = abrirSiguiente;

  useTic(fase === "contando", () => {
    const t = Date.now();
    setAhora(t);
    if (t >= hasta) abrirRef.current();
  });

  // Si se vacía la cola mientras corre, se detiene.
  useEffect(() => { if (fase !== "detenida" && !pendientes.length) setFase("detenida"); }, [fase, pendientes.length]);

  const pausar = () => { setHasta((h) => h - Date.now()); setFase("pausada"); };
  const reanudar = () => { setHasta((h) => Date.now() + Math.max(h, 1000)); setAhora(Date.now()); setFase("contando"); };
  const saltar = () => { if (siguiente) marcar(siguiente.id, "saltado"); };
  const detener = () => setFase("detenida");
  const limpiarHechos = () => setItems((prev) => prev.filter((i) => i.estado === "pendiente"));
  const vaciar = () => { setFase("detenida"); setItems(() => []); };

  if (isLoading || cargandoConfig) return <Skeleton className="h-96 w-full" />;

  if (!visibles.length) {
    return <EstadoVacio icono={ListOrdered} titulo="La cola está vacía" descripcion="En Clientes, filtra a quiénes quieres escribir y toca «Poner en cola». Solo entran los que tienen un número válido de WhatsApp y todavía no respondieron." accion="Ir a Clientes" onAccion={irAClientes} />;
  }

  const enMarcha = fase === "contando" || fase === "pausada" || fase === "bloqueada";
  const actual = ultimo ? porId.get(ultimo) : undefined;

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <Label htmlFor="cola-intervalo">Tiempo entre chats (segundos)</Label>
            <Input id="cola-intervalo" type="number" inputMode="numeric" min={INTERVALO_MIN} max={INTERVALO_MAX} className="w-32" value={textoIntervalo}
              onChange={(e) => cambiarIntervalo(e.target.value)} aria-invalid={!intervaloValido} />
            <p className={`text-xs ${intervaloValido ? "text-muted-foreground" : "text-state-error"}`}>
              {intervaloValido ? "Se guarda en este navegador. Aplica desde el próximo chat." : `Entre ${INTERVALO_MIN} y ${INTERVALO_MAX} segundos.`}
            </p>
          </div>
          <div className="min-w-48 flex-1 space-y-1">
            <p className="text-sm font-medium">{hechos.toLocaleString("es-VE")} de {visibles.length.toLocaleString("es-VE")} abiertos · {pendientes.length.toLocaleString("es-VE")} pendientes</p>
            <Progress value={visibles.length ? (100 * hechos) / visibles.length : 0} aria-label="Avance de la cola" />
          </div>
        </div>

        <div className="rounded-lg border bg-muted/40 p-4">
          {fase === "contando" && siguiente && (
            <p className="flex items-center gap-2 text-sm"><Timer className="size-4" aria-hidden />
              Siguiente: <span className="font-medium">{siguiente.nombre || "Sin nombre"}</span> (+{siguiente.telefono}) en
              <span className="text-lg font-semibold tabular-nums" aria-live="polite">{restante}s</span>
            </p>
          )}
          {fase === "pausada" && <p className="text-sm">Cola en pausa. Al reanudar quedan {Math.max(1, Math.ceil(hasta / 1000))}s para el siguiente chat.</p>}
          {fase === "bloqueada" && (
            <p className="text-sm text-state-error">El navegador bloqueó la ventana de WhatsApp. Toca «Abrir siguiente ahora» y la cola sigue. Para que abra sola, permite las ventanas emergentes de este sitio (ícono a la derecha de la barra de direcciones → «Permitir siempre»).</p>
          )}
          {fase === "detenida" && (
            <p className="text-sm text-muted-foreground">
              {pendientes.length ? "Al iniciar se abre WhatsApp Web con el chat y el mensaje listos: tú lo envías y, al terminar el tiempo, se abre el siguiente en una pestaña nueva. Antes de empezar, permite las ventanas emergentes de este sitio para que no se detenga en cada chat." : "No quedan chats pendientes."}
            </p>
          )}
          {actual && enMarcha && <p className="mt-1 text-xs text-muted-foreground">Abierto ahora: {actual.nombre || "Sin nombre"} (+{actual.telefono})</p>}
        </div>

        <div className="flex flex-wrap gap-2">
          {fase === "detenida" && <Button onClick={abrirSiguiente} disabled={!pendientes.length || !intervaloValido}><Play className="mr-1 size-4" />Iniciar cola</Button>}
          {fase === "contando" && <Button variant="outline" onClick={pausar}><Pause className="mr-1 size-4" />Pausar</Button>}
          {fase === "pausada" && <Button onClick={reanudar}><Play className="mr-1 size-4" />Reanudar</Button>}
          {enMarcha && <Button variant={fase === "bloqueada" ? "default" : "outline"} onClick={abrirSiguiente} disabled={!pendientes.length}><SkipForward className="mr-1 size-4" />Abrir siguiente ahora</Button>}
          {enMarcha && <Button variant="outline" onClick={detener}><Square className="mr-1 size-4" />Detener</Button>}
          <Button variant="ghost" onClick={saltar} disabled={!siguiente}>Saltar a {siguiente?.nombre.split(/\s+/)[0] || "este cliente"}</Button>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={limpiarHechos} disabled={!hechos}>Quitar los ya abiertos</Button>
            <Button variant="ghost" className="text-state-error" onClick={vaciar}><Trash2 className="mr-1 size-4" />Vaciar cola</Button>
          </div>
        </div>
      </Card>

      <Card className="overflow-x-auto p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">#</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead className="hidden md:table-cell">Zona</TableHead>
              <TableHead>En la cola</TableHead>
              <TableHead className="hidden md:table-cell">Encuesta</TableHead>
              <TableHead className="text-right"><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.slice(0, MOSTRAR).map((i, n) => {
              const c = porId.get(i.id)!;
              return (
                <TableRow key={i.id} className={i.estado === "pendiente" ? "" : "opacity-60"}>
                  <TableCell className="tabular-nums text-muted-foreground">{n + 1}</TableCell>
                  <TableCell>
                    <p className="font-medium">{c.nombre || "Sin nombre"}</p>
                    <p className="text-xs text-muted-foreground">{c.telefono ? `+${c.telefono}` : "Sin teléfono"}</p>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{c.zona ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={i.estado === "pendiente" ? "outline" : i.estado === "abierto" ? "default" : "secondary"}>
                      {i.estado === "pendiente" ? (i.id === siguiente?.id ? "Siguiente" : "Pendiente") : i.estado === "abierto" ? "Abierto" : "Saltado"}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{c.estado}</TableCell>
                  <TableCell className="text-right">
                    {i.estado === "pendiente" && (
                      <Button size="sm" variant="ghost" onClick={() => setItems((prev) => prev.filter((x) => x.id !== i.id))}>Quitar</Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
      {visibles.length > MOSTRAR && <p className="text-center text-xs text-muted-foreground">Se muestran los primeros {MOSTRAR} de {visibles.length.toLocaleString("es-VE")}.</p>}
      <p className="text-xs text-muted-foreground">WhatsApp no permite enviar mensajes solos desde la web: la cola abre cada chat con el texto escrito y tú tocas enviar. Cada chat abierto marca al cliente como contactado. Deja abierta esta página mientras corre la cola y cierra de vez en cuando las pestañas viejas de WhatsApp (solo una queda activa).</p>
    </div>
  );
}
