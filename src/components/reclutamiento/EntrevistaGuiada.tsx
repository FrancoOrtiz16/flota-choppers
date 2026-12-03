import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Clock, CloudOff, Flag, Play, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { traducirErrorReclutamiento, useEtapas, zonaCandidato, type Candidato } from "@/lib/reclutamiento";
import {
  CRITERIOS, TOTAL_MAXIMO, esEtapaConvocadoEntrevista, etapaEntrevistado, evaluar, filaEntrevista, leerRespuestas, primerNombre, respuestasVacias, useEntrevista,
  type Decision, type Puntaje, type Respuestas,
} from "@/lib/entrevista";
import {
  AVISO_EN_DUDA, AVISO_FILTRO, AYUDA_PREGUNTAS, AYUDA_VERIFICACION, BLOQUES, COMUNICACION, DECISIONES, ENTREVISTADOR_POR_DEFECTO, FILTROS, GUION_APERTURA, GUION_CIERRE,
  MINUTOS_ENTREVISTA, NO_APTO_AUTOMATICO, PREGUNTAS, PUNTAJES, PUNTUALIDAD, VERIFICACION,
} from "@/lib/entrevista-guion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const GUARDAR_MS = 700;
const BLOQUE_VERIFICACION = BLOQUES.findIndex((b) => b.id === "verificacion");
const BLOQUE_CIERRE = BLOQUES.length - 1;
// Copia en el teléfono de lo que aún no llegó a la base (pantalla bloqueada, sin señal o pestaña cerrada).
const claveLocal = (id: string) => `choppi:entrevista:${id}`;
const leerLocal = (id: string): Respuestas | null => {
  try { const v = localStorage.getItem(claveLocal(id)); return v ? leerRespuestas(JSON.parse(v)) : null; } catch { return null; }
};
const sinVehiculo = (vehiculo: string) => /sin\s*veh|^no$/i.test(vehiculo.normalize("NFD").replace(/[̀-ͯ]/g, "").trim());

// Entrevista guiada a pantalla completa: un bloque a la vez, cronómetro de 15 minutos y guardado automático.
export function EntrevistaGuiada({ candidato, iniciar, onCerrar, onEtapaCambiada }: {
  candidato: Candidato | null;
  // Desde la ficha se empieza al abrir; desde la agenda se muestra primero el botón «Iniciar».
  iniciar: boolean;
  onCerrar: () => void;
  onEtapaCambiada: (c: Candidato, etapa: string) => void;
}) {
  return (
    <Dialog open={!!candidato} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-screen max-w-none flex-col gap-0 overflow-hidden p-0 sm:h-[95vh] sm:max-w-3xl sm:rounded-xl"
        onInteractOutside={(e) => e.preventDefault()}>
        {candidato && <Contenido key={candidato.id} c={candidato} iniciar={iniciar} onCerrar={onCerrar} onEtapaCambiada={onEtapaCambiada} />}
      </DialogContent>
    </Dialog>
  );
}

function Contenido({ c, iniciar, onCerrar, onEtapaCambiada }: { c: Candidato; iniciar: boolean; onCerrar: () => void; onEtapaCambiada: (c: Candidato, etapa: string) => void }) {
  const qc = useQueryClient();
  const { data: entrevista, isLoading, error } = useEntrevista(c.id);
  const [creando, setCreando] = useState(false);
  const autoInicio = useRef(iniciar);
  // Una vez abierto el borrador, el editor sigue en pantalla al finalizar para preguntar por la etapa.
  const enEditor = useRef(false);

  const crear = useCallback(async () => {
    setCreando(true);
    const { error } = await supabase.from("entrevistas").insert({ candidato_id: c.id, respuestas: respuestasVacias() as unknown as NonNullable<Json> });
    // Si otra pestaña la creó primero, se continúa la misma.
    if (error && !error.message.includes("entrevistas_candidato_id_key")) toast.error(traducirErrorReclutamiento(error.message));
    await qc.invalidateQueries({ queryKey: ["reclutamiento", "entrevista", c.id] });
    setCreando(false);
  }, [c.id, qc]);

  useEffect(() => {
    if (isLoading || entrevista || !autoInicio.current) return;
    autoInicio.current = false;
    void crear();
  }, [isLoading, entrevista, crear]);

  if (isLoading || creando) return <div className="space-y-3 p-6"><DialogTitle className="sr-only">Entrevista</DialogTitle><Skeleton className="h-20" /><Skeleton className="h-64" /></div>;
  if (error) return <Aviso titulo="No se pudo abrir la entrevista" texto={traducirErrorReclutamiento(error.message)} onCerrar={onCerrar} />;
  if (entrevista?.estado === "finalizada" && !enEditor.current) return <Aviso titulo="Entrevista finalizada" texto="El resultado está en la ficha del candidato y ya no se puede editar." onCerrar={onCerrar} />;
  if (!entrevista?.id) {
    return (
      <>
        <Encabezado c={c} inicio={null} bloque={0} />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          {esEtapaConvocadoEntrevista(c.etapa) ? <>
            <p className="max-w-sm text-muted-foreground">El cronómetro de {MINUTOS_ENTREVISTA} minutos arranca al tocar «Iniciar». Todo se guarda solo mientras avanzas.</p>
            <Button size="lg" className="h-16 px-10 text-lg" onClick={() => void crear()}><Play className="h-5 w-5" />Iniciar entrevista</Button>
          </> : <p className="max-w-sm text-muted-foreground">La entrevista guiada solo está disponible para candidatos en «Convocado a entrevista».</p>}
        </div>
      </>
    );
  }
  enEditor.current = true;
  return <Editor c={c} id={entrevista.id} inicio={entrevista.iniciada_en!} inicial={leerRespuestas(entrevista.respuestas)} onCerrar={onCerrar} onEtapaCambiada={onEtapaCambiada} />;
}

function Aviso({ titulo, texto, onCerrar }: { titulo: string; texto: string; onCerrar: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <DialogTitle>{titulo}</DialogTitle>
      <DialogDescription>{texto}</DialogDescription>
      <Button size="lg" onClick={onCerrar}>Cerrar</Button>
    </div>
  );
}

type EstadoGuardado = "ok" | "pendiente" | "guardando" | "error";

function Editor({ c, id, inicio, inicial, onCerrar, onEtapaCambiada }: {
  c: Candidato; id: string; inicio: string; inicial: Respuestas; onCerrar: () => void; onEtapaCambiada: (c: Candidato, etapa: string) => void;
}) {
  const qc = useQueryClient();
  const { perfil } = useAuth();
  const { nombres: etapas } = useEtapas();
  // Si en el teléfono quedó algo sin subir, manda sobre lo de la base.
  const [local] = useState(() => leerLocal(id));
  const [r, setR] = useState<Respuestas>(local ?? inicial);
  const [estado, setEstado] = useState<EstadoGuardado>(local ? "pendiente" : "ok");
  const [finalizando, setFinalizando] = useState(false);
  const [preguntarEtapa, setPreguntarEtapa] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);

  // Guardado automático: cada cambio sube un número de versión; se guarda la última y se repite si hubo cambios mientras tanto.
  const ultimo = useRef(r);
  const version = useRef(local ? 1 : 0);
  const guardada = useRef(0);
  const enCurso = useRef<Promise<void> | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cerrada = useRef(false);
  const guardar = useCallback((): Promise<void> => {
    clearTimeout(temporizador.current);
    if (cerrada.current) return Promise.resolve();
    if (enCurso.current) return enCurso.current.then(guardar);
    if (guardada.current === version.current) return Promise.resolve();
    const v = version.current;
    setEstado("guardando");
    enCurso.current = (async () => {
      const { error } = await supabase.from("entrevistas").update(filaEntrevista(ultimo.current)).eq("id", id).eq("estado", "borrador");
      enCurso.current = null;
      if (error) { setEstado("error"); return; }
      guardada.current = v;
      if (v === version.current) {
        try { localStorage.removeItem(claveLocal(id)); } catch { /* sin almacenamiento local */ }
        setEstado("ok");
      } else await guardar();
    })();
    return enCurso.current;
  }, [id]);

  const cambiar = (cambio: Partial<Respuestas> | ((prev: Respuestas) => Partial<Respuestas>)) => {
    setR((prev) => {
      const nuevo = { ...prev, ...(typeof cambio === "function" ? cambio(prev) : cambio) };
      ultimo.current = nuevo;
      version.current += 1;
      try { localStorage.setItem(claveLocal(id), JSON.stringify(nuevo)); } catch { /* sin almacenamiento local */ }
      return nuevo;
    });
    setEstado("pendiente");
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => void guardar(), GUARDAR_MS);
  };

  // Sube lo pendiente al abrir, al bloquear el teléfono, al cambiar de pestaña, al volver la señal y al cerrar.
  useEffect(() => {
    if (local) void guardar();
    const alOcultar = () => { if (document.visibilityState === "hidden") void guardar(); };
    const alSalir = () => void guardar();
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", alSalir);
    window.addEventListener("online", alSalir);
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("pagehide", alSalir);
      window.removeEventListener("online", alSalir);
      void guardar().then(() => qc.invalidateQueries({ queryKey: ["reclutamiento", "entrevista", c.id] }));
    };
  }, [guardar, local, qc, c.id]);

  const ev = evaluar(r);
  const decision = r.decision_final ?? ev.sugerida;
  const irA = (bloque: number) => {
    cambiar({ bloque, ...(bloque === BLOQUE_VERIFICACION ? { verificacion_vista: true } : {}) });
    scroll.current?.scrollTo({ top: 0 });
  };
  const marcarFiltro = (filtro: string, valor: boolean) => {
    cambiar((prev) => ({ filtros: { ...prev.filtros, [filtro]: valor } }));
    if (!valor) { toast.warning(AVISO_FILTRO); irA(BLOQUE_CIERRE); }
  };

  const finalizar = async () => {
    if (!decision) { toast.error("Elige la decisión final."); return; }
    if (!r.motivo.trim()) { toast.error("Escribe el motivo en una frase para finalizar."); return; }
    setFinalizando(true);
    await guardar();
    const { error } = await supabase.from("entrevistas").update({ ...filaEntrevista(r), decision_final: decision, estado: "finalizada" }).eq("id", id).eq("estado", "borrador");
    setFinalizando(false);
    if (error) { toast.error(traducirErrorReclutamiento(error.message)); return; }
    cerrada.current = true;
    try { localStorage.removeItem(claveLocal(id)); } catch { /* sin almacenamiento local */ }
    await qc.invalidateQueries({ queryKey: ["reclutamiento", "entrevista", c.id] });
    toast.success(`Entrevista de ${c.nombre} finalizada`);
    if (esEtapaConvocadoEntrevista(c.etapa) && etapaEntrevistado(etapas)) setPreguntarEtapa(true);
    else onCerrar();
  };
  const moverAEntrevistado = async () => {
    const etapa = etapaEntrevistado(etapas)!;
    const { error } = await supabase.from("candidatos").update({ etapa }).eq("id", c.id);
    if (error) toast.error(traducirErrorReclutamiento(error.message));
    else { toast.success(`Pasó a ${etapa}`); onEtapaCambiada(c, etapa); }
    await qc.invalidateQueries({ queryKey: ["reclutamiento"] });
    onCerrar();
  };

  const bloque = BLOQUES[r.bloque] ?? BLOQUES[0];
  const entrevistador = perfil?.nombre ? primerNombre(perfil.nombre) : ENTREVISTADOR_POR_DEFECTO;

  return (
    <>
      <Encabezado c={c} inicio={inicio} bloque={r.bloque} estado={estado} onReintentar={() => void guardar()} />
      <div ref={scroll} className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
        <h2 className="text-xl font-extrabold">{r.bloque + 1}. {bloque.titulo} <span className="text-sm font-normal text-muted-foreground">· min {bloque.desde}–{bloque.hasta}</span></h2>

        {bloque.id === "apertura" && <>
          <Guion>{GUION_APERTURA.replace("{nombre}", primerNombre(c.nombre)).replace("{entrevistador}", entrevistador)}</Guion>
          <Campo titulo="¿Llegó a la hora?">
            <Opciones valor={r.puntualidad} opciones={PUNTUALIDAD.map((p) => ({ valor: p.valor, texto: p.texto, tono: p.puntaje === 3 ? "bien" : p.puntaje === 1 ? "mal" : undefined }))} onCambio={(v) => cambiar({ puntualidad: v })} />
          </Campo>
          <Nota valor={r.nota_apertura} onCambio={(v) => cambiar({ nota_apertura: v })} />
        </>}

        {bloque.id === "filtros" && <>
          {FILTROS.some((f) => r.filtros[f.id] === false) && <Alerta>{AVISO_FILTRO}</Alerta>}
          {FILTROS.map((f) => (
            <Tarjeta key={f.id} titulo={f.titulo}>
              <p className="text-lg font-medium">«{f.pregunta}»</p>
              <p className="text-sm text-muted-foreground">Pasa si: {f.pasa}</p>
              {f.id === "vehiculo" && (sinVehiculo(c.vehiculo)
                ? <Alerta>Declaró: {c.vehiculo || "Sin vehículo"}</Alerta>
                : <p className="text-sm">Declaró: <b>{c.vehiculo || "No lo indicó"}</b></p>)}
              <Opciones valor={r.filtros[f.id] ?? null} opciones={[{ valor: true, texto: "Sí", tono: "bien" }, { valor: false, texto: "No", tono: "mal" }]} onCambio={(v) => marcarFiltro(f.id, v)} />
            </Tarjeta>
          ))}
        </>}

        {bloque.id === "preguntas" && <>
          <p className="rounded-lg bg-muted p-3 text-sm font-medium">{AYUDA_PREGUNTAS}</p>
          {PREGUNTAS.map((p, i) => {
            const resp = r.preguntas[p.id] ?? {};
            const poner = (cambio: typeof resp) => cambiar((prev) => ({ preguntas: { ...prev.preguntas, [p.id]: { ...prev.preguntas[p.id], ...cambio } } }));
            return (
              <Tarjeta key={p.id} titulo={`${i + 1}. ${p.titulo}`}>
                <p className="text-lg font-medium">«{p.pregunta}»</p>
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <p className="rounded-lg border border-state-activo/30 bg-state-activo/10 p-2"><b className="text-state-activo">Bien:</b> {p.bien}</p>
                  <p className="rounded-lg border border-state-error/30 bg-state-error/10 p-2"><b className="text-state-error">Alerta:</b> {p.alerta}</p>
                </div>
                <Opciones valor={resp.puntaje ?? null} opciones={PUNTAJES.map((x) => ({ valor: x.valor as Puntaje, texto: `${x.valor} · ${x.texto}`, tono: x.valor === 3 ? "bien" : x.valor === 1 ? "mal" : undefined }))} onCambio={(v) => poner({ puntaje: v })} />
                <Nota valor={resp.nota ?? ""} onCambio={(v) => poner({ nota: v })} />
              </Tarjeta>
            );
          })}
        </>}

        {bloque.id === "verificacion" && <>
          <p className="rounded-lg bg-muted p-3 text-sm font-medium">{AYUDA_VERIFICACION}</p>
          {VERIFICACION.map((g) => (
            <Tarjeta key={g.id} titulo={g.titulo}>
              <div className="grid gap-2">
                {g.items.map((item) => (
                  <label key={item.id} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3", r.verificacion[item.id] && "border-state-activo/40 bg-state-activo/10")}>
                    <Checkbox className="h-6 w-6" checked={!!r.verificacion[item.id]} onCheckedChange={(v) => cambiar((prev) => ({ verificacion: { ...prev.verificacion, [item.id]: v === true } }))} />
                    <span className="flex-1">{item.texto}</span>
                    {!item.falla && !r.verificacion[item.id] && <span className="text-xs text-state-inactivo">Pendiente de entregar</span>}
                  </label>
                ))}
              </div>
            </Tarjeta>
          ))}
          <p className="text-xs text-muted-foreground">Esta verificación no cambia los documentos cargados del candidato.</p>
        </>}

        {bloque.id === "cierre" && <>
          {ev.filtroFallido && <Alerta>{AVISO_FILTRO}</Alerta>}
          <Guion>{GUION_CIERRE.map((linea) => <span key={linea} className="block">«{linea}»</span>)}</Guion>
          <Campo titulo="Dudas que hizo el candidato">
            <Textarea rows={3} value={r.dudas} onChange={(e) => cambiar({ dudas: e.target.value })} />
          </Campo>
          <Campo titulo="Comunicación durante toda la entrevista">
            <Opciones valor={r.comunicacion} opciones={COMUNICACION.map((x) => ({ valor: x.valor as Puntaje, texto: `${x.valor} · ${x.texto}`, tono: x.valor === 3 ? "bien" : x.valor === 1 ? "mal" : undefined }))} onCambio={(v) => cambiar({ comunicacion: v })} />
          </Campo>

          <Tarjeta titulo="Puntaje y decisión">
            <p className="text-3xl font-extrabold tabular-nums">{ev.total}<span className="text-lg text-muted-foreground"> / {TOTAL_MAXIMO}</span></p>
            <ul className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              {CRITERIOS.map((k) => <li key={k.id} className="flex justify-between gap-2"><span>{k.titulo}</span><b className={cn("tabular-nums", ev.puntajes[k.id] === 1 && "text-state-error")}>{ev.puntajes[k.id] ?? "—"}</b></li>)}
            </ul>
            <p className="flex flex-wrap items-center gap-2 text-sm">Decisión sugerida: {ev.sugerida ? <DecisionBadge d={ev.sugerida} /> : <span className="text-muted-foreground">falta puntuar</span>}</p>
            {ev.sugerida === "en_duda" && <p className="text-sm font-medium text-state-inactivo">{AVISO_EN_DUDA}</p>}
            {ev.noApto.length > 0 && <ul className="space-y-1 text-sm text-state-error">{ev.noApto.map((m) => <li key={m} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{m}</li>)}</ul>}
            {ev.pendientes.length > 0 && <p className="text-sm text-state-inactivo">Pendiente de entregar: {ev.pendientes.join(", ")}.</p>}
            {ev.faltan.length > 0 && <p className="text-sm text-muted-foreground">Sin responder: {ev.faltan.join(", ")}.</p>}
          </Tarjeta>

          <Campo titulo="No apto automático">
            <div className="grid gap-2">
              {NO_APTO_AUTOMATICO.map((n) => (
                <label key={n.id} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3", r.no_apto[n.id] && "border-state-error/40 bg-state-error/10")}>
                  <Checkbox className="h-6 w-6" checked={!!r.no_apto[n.id]} onCheckedChange={(v) => cambiar((prev) => ({ no_apto: { ...prev.no_apto, [n.id]: v === true } }))} />{n.texto}
                </label>
              ))}
            </div>
          </Campo>
          <Campo titulo="Decisión final">
            <Opciones valor={decision} opciones={(Object.keys(DECISIONES) as Decision[]).map((d) => ({ valor: d, texto: DECISIONES[d].texto, tono: d === "apto" ? "bien" : d === "no_apto" ? "mal" : undefined }))} onCambio={(v) => cambiar({ decision_final: v })} />
            {r.decision_final && ev.sugerida && r.decision_final !== ev.sugerida && <p className="text-xs text-muted-foreground">Distinta de la sugerida ({DECISIONES[ev.sugerida].texto}). <button type="button" className="text-primary hover:underline" onClick={() => cambiar({ decision_final: null })}>Usar la sugerida</button></p>}
          </Campo>
          <Campo titulo="Motivo en una frase" htmlFor="entrevista-motivo">
            <Input id="entrevista-motivo" className="h-12 text-base" maxLength={300} value={r.motivo} onChange={(e) => cambiar({ motivo: e.target.value })} placeholder="Obligatorio para finalizar" />
          </Campo>
        </>}
      </div>

      <div className="flex gap-2 border-t bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button size="lg" variant="outline" className="flex-1" disabled={r.bloque === 0} onClick={() => irA(r.bloque - 1)}><ArrowLeft />Anterior</Button>
        {r.bloque < BLOQUE_CIERRE
          ? <Button size="lg" className="flex-1" onClick={() => irA(r.bloque + 1)}>Siguiente<ArrowRight /></Button>
          : <Button size="lg" className="flex-1" disabled={finalizando || !decision || !r.motivo.trim()} onClick={() => void finalizar()}><Flag />{finalizando ? "Guardando…" : "Finalizar entrevista"}</Button>}
      </div>

      <AlertDialog open={preguntarEtapa} onOpenChange={(o) => { if (!o) { setPreguntarEtapa(false); onCerrar(); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Mover a {etapaEntrevistado(etapas)}?</AlertDialogTitle>
            <AlertDialogDescription>{c.nombre} pasa de «{c.etapa}» a «{etapaEntrevistado(etapas)}» y queda en el historial de estatus. Aprobar, descartar o convocar a capacitación se hace después con «Gestionar etapa».</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No, dejarlo así</AlertDialogCancel>
            <AlertDialogAction onClick={() => void moverAEntrevistado()}>Mover a {etapaEntrevistado(etapas)}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// Encabezado fijo: datos del candidato, cronómetro y los cinco bloques.
function Encabezado({ c, inicio, bloque, estado, onReintentar }: { c: Candidato; inicio: string | null; bloque: number; estado?: EstadoGuardado; onReintentar?: (() => void) | undefined }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!inicio) return;
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [inicio]);
  const segundos = inicio ? Math.max(0, Math.floor((ahora - Date.parse(inicio)) / 1000)) : 0;
  const minutos = segundos / 60;
  const actual = BLOQUES[bloque] ?? BLOQUES[0];
  // Solo avisa: ámbar si el bloque actual se pasó de su tiempo, rojo después de los 15 minutos.
  const tono = !inicio ? "text-muted-foreground" : minutos >= MINUTOS_ENTREVISTA ? "text-state-error" : minutos >= actual.hasta ? "text-state-inactivo" : "text-foreground";
  const reloj = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
  const zona = zonaCandidato(c);
  return (
    <div className="space-y-2 border-b bg-card p-3 pr-12 sm:p-4 sm:pr-12">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <DialogTitle className="truncate text-lg">{c.nombre}</DialogTitle>
          <DialogDescription className="text-xs">
            {c.cedula ? `C.I. ${c.cedula}` : "Sin cédula"} · <span className={sinVehiculo(c.vehiculo) ? "font-semibold text-state-error" : ""}>{c.vehiculo || "Vehículo sin indicar"}</span> · {zona || "Sin zona"}
          </DialogDescription>
        </div>
        <div className={cn("flex shrink-0 items-center gap-1.5 text-2xl font-extrabold tabular-nums", tono)} aria-live="off">
          <Clock className="h-5 w-5" />{reloj}<span className="text-sm font-normal text-muted-foreground">/{MINUTOS_ENTREVISTA}:00</span>
        </div>
      </div>
      <Progress value={((bloque + 1) / BLOQUES.length) * 100} className="h-1.5" />
      <div className="flex items-center justify-between gap-2">
        <ol className="flex min-w-0 flex-1 gap-1 overflow-x-auto text-[11px]">
          {BLOQUES.map((b, i) => (
            <li key={b.id} className={cn("whitespace-nowrap rounded-full border px-2 py-0.5", i === bloque ? "border-primary bg-primary/10 font-bold text-primary" : i < bloque ? "text-muted-foreground" : "text-muted-foreground/70",
              inicio && i === bloque && minutos >= b.hasta && "border-state-inactivo bg-state-inactivo/10 text-state-inactivo")}>
              {b.titulo} {b.desde}–{b.hasta}
            </li>
          ))}
        </ol>
        {estado && <EstadoGuardadoTexto estado={estado} onReintentar={onReintentar} />}
      </div>
    </div>
  );
}

function EstadoGuardadoTexto({ estado, onReintentar }: { estado: EstadoGuardado; onReintentar?: (() => void) | undefined }) {
  if (estado === "error") return <button type="button" onClick={onReintentar} className="flex shrink-0 items-center gap-1 text-xs text-state-error"><CloudOff className="h-3.5 w-3.5" />Guardado en el teléfono · reintentar</button>;
  if (estado === "ok") return <span className="flex shrink-0 items-center gap-1 text-xs text-state-activo"><CheckCircle2 className="h-3.5 w-3.5" />Guardado</span>;
  return <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"><RefreshCw className="h-3.5 w-3.5 animate-spin" />Guardando…</span>;
}

function Guion({ children }: { children: ReactNode }) {
  return <blockquote className="rounded-xl border-l-4 border-primary bg-primary/5 p-4 text-lg leading-relaxed">{children}</blockquote>;
}

function Tarjeta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <section className="space-y-3 rounded-xl border bg-card shadow-card p-4"><h3 className="font-bold">{titulo}</h3>{children}</section>;
}

function Campo({ titulo, htmlFor, children }: { titulo: string; htmlFor?: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={htmlFor} className="text-base font-semibold">{titulo}</Label>{children}</div>;
}

function Nota({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  return <Input className="h-11" placeholder="Nota corta (opcional)" maxLength={200} value={valor} onChange={(e) => onCambio(e.target.value)} />;
}

function Alerta({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-2 rounded-lg border border-state-error/40 bg-state-error/10 p-3 font-semibold text-state-error"><AlertTriangle className="h-4 w-4 shrink-0" />{children}</p>;
}

// Botones grandes de opción única (Sí / No, 1 / 2 / 3…).
function Opciones<T extends string | number | boolean>({ valor, opciones, onCambio }: {
  valor: T | null; opciones: { valor: T; texto: string; tono?: "bien" | "mal" | undefined }[]; onCambio: (v: T) => void;
}) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }} role="radiogroup">
      {opciones.map((o) => {
        const activa = o.valor === valor;
        return (
          <button key={String(o.valor)} type="button" role="radio" aria-checked={activa} onClick={() => onCambio(o.valor)}
            className={cn("min-h-14 rounded-xl border-2 px-2 py-2 text-sm font-bold transition-colors sm:text-base",
              !activa && "border-border bg-background hover:border-primary/50",
              activa && !o.tono && "border-primary bg-primary text-primary-foreground",
              activa && o.tono === "bien" && "border-state-activo bg-state-activo text-white",
              activa && o.tono === "mal" && "border-state-error bg-state-error text-white")}>
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

export function DecisionBadge({ d }: { d: Decision }) {
  return <Badge variant="outline" className={DECISIONES[d].clase}>{DECISIONES[d].texto}</Badge>;
}
