import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Archive, ArrowDownUp, CalendarClock, CheckCircle2, Download, ExternalLink, FileSpreadsheet, FileText, GraduationCap, MapPin, MessageCircle, RefreshCw, Upload, UserPlus } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { EtiquetaBadge } from "@/components/flota/Badges";
import { useEnviarWhatsApp } from "@/components/whatsapp/EnviarWhatsApp";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { formatFecha, formatFechaHora, inputLocalAIso, isoAInputLocal } from "@/lib/format";
import { downloadCsv } from "@/lib/operaciones";
import { CAMPO_TEXTO, enlaceDescarga } from "@/lib/reclutamiento-campos";
import { sincronizarCandidatos } from "@/lib/reclutamiento.functions";
import { sincronizarCitaCalendar, type TipoCita } from "@/lib/google-calendar.functions";
import { EtapasReclutamiento } from "@/components/reclutamiento/EtapasReclutamiento";
import {
  ARCHIVO_DIAS, REFRESCO_MS, ZONAS, diaCaracas, documentosFaltantes, flotaSugerida, mesCaracas, nombreMes, zonaCandidato, traducirErrorReclutamiento, useCandidatos, useCandidatosArchivo, useCandidatosPorZona, useEtapas, useFuenteReclutamiento, useHistorialEtapas, useRespuestasCandidato,
  type Candidato, type Etapa,
} from "@/lib/reclutamiento";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const Route = createFileRoute("/_authenticated/reclutamiento")({
  head: () => ({
    meta: [
      { title: "Reclutamiento — Choppi Flota" },
      { name: "description", content: "Propuestas, entrevistas y capacitación de nuevos choppers, alimentadas desde la hoja de Excel." },
      { property: "og:title", content: "Reclutamiento — Choppi Flota" },
      { property: "og:description", content: "Propuestas, entrevistas y capacitación de nuevos choppers, alimentadas desde la hoja de Excel." },
    ],
  }),
  component: Reclutamiento,
});

const TODAS = "todas";
const SIN_ZONA = "Sin zona";
const ZONA_HOJA = "hoja";
type FormGestion = {
  id: string; etapa: Etapa; zona_asignada: string; zona_hoja: string; fecha_entrevista: string; fecha_capacitacion: string; notas: string;
  // Fechas al abrir el formulario: si cambian se actualiza Google Calendar.
  antes: Pick<Candidato, "fecha_entrevista" | "fecha_capacitacion">;
};
// Las etapas se renombran en la pestaña Etapas («Convocado a Capacitación»…): se reconocen por la palabra clave.
const etapaEs = (etapa: string, clave: string) => etapa.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(clave);
const enCapacitacion = (c: Candidato) => etapaEs(c.etapa, "capacitacion");
const enEntrevista = (c: Candidato) => etapaEs(c.etapa, "entrevista");
// Cada cita: campo de fecha, plantilla de WhatsApp y textos.
const CITAS = {
  entrevista: { campo: "fecha_entrevista", plantilla: "entrevista_candidato", titulo: "Entrevista", nombre: "la entrevista" },
  capacitacion: { campo: "fecha_capacitacion", plantilla: "capacitacion_candidato", titulo: "Capacitación", nombre: "la capacitación" },
} as const satisfies Record<TipoCita, object>;
const zonaDe = (c: Candidato) => zonaCandidato(c) || SIN_ZONA;
// Fecha y hora de una cita (hora de Caracas) para los mensajes: «martes 7 de octubre» y «9:00 a. m.».
const fechaYHora = (iso: string) => ({
  fecha: new Date(iso).toLocaleDateString("es-VE", { timeZone: "America/Caracas", weekday: "long", day: "numeric", month: "long" }),
  hora: new Date(iso).toLocaleTimeString("es-VE", { timeZone: "America/Caracas", hour: "numeric", minute: "2-digit", hour12: true }),
});

// Atajos del filtro de fechas; «personalizado» usa los campos Desde / Hasta.
const PERIODOS = [
  { valor: "todo", texto: `Últimos ${ARCHIVO_DIAS} días` },
  { valor: "7", texto: "Últimos 7 días" },
  { valor: "30", texto: "Últimos 30 días" },
  { valor: "mes", texto: "Este mes" },
  { valor: "personalizado", texto: "Rango personalizado" },
] as const;
function rangoPeriodo(periodo: string): { desde: string; hasta: string } {
  const hoy = diaCaracas(new Date().toISOString());
  if (periodo === "mes") return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
  const dias = Number(periodo);
  if (!dias) return { desde: "", hasta: "" };
  return { desde: diaCaracas(new Date(Date.now() - (dias - 1) * 86_400_000).toISOString()), hasta: hoy };
}

function Reclutamiento() {
  const qc = useQueryClient();
  const { esAdmin } = useAuth();
  const { data: candidatos, isLoading } = useCandidatos();
  const { data: fuente } = useFuenteReclutamiento();
  const { data: zonas } = useCandidatosPorZona();
  const sincronizarFn = useServerFn(sincronizarCandidatos);
  const agendarFn = useServerFn(sincronizarCitaCalendar);
  const enviarWhatsApp = useEnviarWhatsApp();
  // Etapas configuradas en la pestaña Etapas (nombre, color y descripción).
  const { nombres: ETAPAS, clases: etapaClase, ayuda: etapaAyuda } = useEtapas();
  const [busqueda, setBusqueda] = useState("");
  const [filtroEtapa, setFiltroEtapa] = useState<string>(TODAS);
  const [filtroZona, setFiltroZona] = useState(TODAS);
  const [filtroExperiencia, setFiltroExperiencia] = useState(TODAS);
  const [verFuera, setVerFuera] = useState(false);
  const [periodo, setPeriodo] = useState("todo");
  const [rango, setRango] = useState({ desde: "", hasta: "" });
  const [masRecientes, setMasRecientes] = useState(true);
  const [mesesAbiertos, setMesesAbiertos] = useState<string[] | null>(null);
  const [ver, setVer] = useState<Candidato | null>(null);
  const [gestion, setGestion] = useState<FormGestion | null>(null);
  // Candidato al que se va a citar (entrevista o capacitación) cuando todavía no tiene fecha cargada.
  const [cita, setCita] = useState<{ c: Candidato; tipo: TipoCita; fecha: string } | null>(null);
  const [url, setUrl] = useState<string | null>(null);

  const refrescar = () => qc.invalidateQueries({ queryKey: ["reclutamiento"] });
  const [pestana, setPestana] = useState("candidatos");

  const sincronizar = useMutation({
    mutationFn: (soloSiVencida: boolean) => sincronizarFn({ data: { soloSiVencida } }),
    // Corre sola cada minuto: no debe recargar toda la app; aquí abajo se decide qué refrescar.
    meta: { invalidaTodo: false },
    onSuccess: (r, soloSiVencida) => {
      // La lista solo se vuelve a descargar si la hoja trajo algo nuevo; si no, basta con el estado de la conexión.
      if (r.estado === "ok" && r.nuevos + r.actualizados + r.retirados > 0) refrescar();
      else qc.invalidateQueries({ queryKey: ["reclutamiento", "fuente"] });
      if (soloSiVencida) {
        if (r.estado === "ok" && r.nuevos) toast.success(r.nuevos === 1 ? "Llegó 1 candidato nuevo desde el Excel" : `Llegaron ${r.nuevos} candidatos nuevos desde el Excel`);
        return;
      }
      if (r.estado === "ok") toast.success(`Hoja sincronizada: ${r.nuevos} nuevos, ${r.actualizados} actualizados`);
      else if (r.estado === "omitida") toast.info(r.motivo);
      else toast.error(r.mensaje);
    },
    onError: (e: Error, soloSiVencida) => { if (!soloSiVencida) toast.error(traducirErrorReclutamiento(e.message)); },
  });

  // Mientras la pantalla está abierta, revisa la hoja sola; el servidor evita descargarla más de una vez cada 2 minutos.
  const hayFuente = !!fuente?.url && fuente.activa;
  useEffect(() => {
    if (!hayFuente) return;
    const revisar = () => { if (!document.hidden) sincronizar.mutate(true); };
    revisar();
    const t = setInterval(revisar, REFRESCO_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hayFuente]);

  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [etapaElegida, setEtapaMasiva] = useState<Etapa>("");
  const etapaMasiva = etapaElegida || ETAPAS[1] || ETAPAS[0] || "";
  const seleccionar = (ids: string[], marcar: boolean) => setSeleccion((prev) => {
    const nueva = new Set(prev);
    for (const id of ids) { if (marcar) nueva.add(id); else nueva.delete(id); }
    return nueva;
  });

  // Cambia la etapa de una o varias postulaciones; el aviso permite deshacer volviendo a la etapa que tenía cada una.
  const cambiarEtapa = useMutation({
    mutationFn: async ({ anteriores, etapa }: { anteriores: Record<string, string>; etapa: Etapa; deshacer?: boolean }) => {
      const ids = Object.keys(anteriores);
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from("candidatos").update({ etapa }).in("id", ids.slice(i, i + 200));
        if (error) throw new Error(traducirErrorReclutamiento(error.message));
      }
      return ids.length;
    },
    onSuccess: (n, { anteriores, etapa, deshacer }) => {
      refrescar();
      if (deshacer) { toast.success("Cambio deshecho"); return; }
      setSeleccion(new Set());
      toast.success(n === 1 ? `Pasó a ${etapa}` : `${n} postulaciones pasaron a ${etapa}`, {
        action: { label: "Deshacer", onClick: () => {
          // Agrupa por la etapa que tenía cada una y la restaura.
          const porEtapa = new Map<string, Record<string, string>>();
          for (const [id, previa] of Object.entries(anteriores)) porEtapa.set(previa, { ...(porEtapa.get(previa) ?? {}), [id]: etapa });
          for (const [previa, grupo] of porEtapa) cambiarEtapa.mutate({ anteriores: grupo, etapa: previa as Etapa, deshacer: true });
        } },
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const onEtapa: CambioEtapa = (c) => cambiarEtapa.mutate(c);
  const aplicarMasivo = () => {
    const anteriores = Object.fromEntries((candidatos ?? []).filter((c) => seleccion.has(c.id) && c.etapa !== etapaMasiva).map((c) => [c.id, c.etapa]));
    if (!Object.keys(anteriores).length) { toast.info(`Las seleccionadas ya están en ${etapaMasiva}.`); return; }
    cambiarEtapa.mutate({ anteriores, etapa: etapaMasiva });
  };

  const guardarGestion = useMutation({
    mutationFn: async (f: FormGestion) => {
      const { error } = await supabase.from("candidatos").update({
        etapa: f.etapa, notas: f.notas.trim(), zona_asignada: f.zona_asignada === ZONA_HOJA ? "" : f.zona_asignada,
        fecha_entrevista: inputLocalAIso(f.fecha_entrevista), fecha_capacitacion: inputLocalAIso(f.fecha_capacitacion),
      }).eq("id", f.id);
      if (error) throw new Error(traducirErrorReclutamiento(error.message));
    },
    // La ficha queda abierta con los datos nuevos, así el botón de la capacitación aparece de una vez.
    onSuccess: (_, f) => {
      toast.success("Candidato actualizado");
      setGestion(null);
      setVer((v) => v && v.id === f.id ? {
        ...v, etapa: f.etapa, notas: f.notas.trim(), zona_asignada: f.zona_asignada === ZONA_HOJA ? "" : f.zona_asignada,
        fecha_entrevista: inputLocalAIso(f.fecha_entrevista), fecha_capacitacion: inputLocalAIso(f.fecha_capacitacion),
      } : v);
      refrescar();
      for (const tipo of ["entrevista", "capacitacion"] as const) {
        const campo = CITAS[tipo].campo;
        if (inputLocalAIso(f[campo]) !== f.antes[campo]) agendar(f.id, tipo, false);
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Google Calendar se actualiza en segundo plano: si falla, el aviso por WhatsApp sale igual.
  const agendar = (candidatoId: string, tipo: TipoCita, avisarSinConexion = true) =>
    agendarFn({ data: { candidatoId, tipo } }).then((r) => {
      const { titulo } = CITAS[tipo];
      if (r.estado === "agendado") toast.success(`${titulo} agendada en Google Calendar`, { action: { label: "Ver", onClick: () => window.open(r.enlace, "_blank", "noopener") } });
      else if (r.estado === "eliminado") toast.info(`${titulo} quitada de Google Calendar`);
      else if (r.estado === "sin_configurar" && avisarSinConexion) toast.warning("Google Calendar no está conectado: la cita no se agendó.");
    }, (e: Error) => toast.error(`No se pudo agendar en Google Calendar. ${e.message}`));
  const avisarCita = (c: Candidato, tipo: TipoCita, iso: string) => {
    enviarWhatsApp({ telefono: c.telefono, destinatario: c.nombre, plantilla: CITAS[tipo].plantilla, variables: { nombre: c.nombre, zona: zonaDe(c), ...fechaYHora(iso) } });
    agendar(c.id, tipo);
  };
  // Con fecha cargada se avisa directo; sin fecha, primero se pide (y se guarda) para armar el mensaje y el evento.
  const citar = (c: Candidato, tipo: TipoCita) => {
    const iso = c[CITAS[tipo].campo];
    if (iso) avisarCita(c, tipo, iso); else setCita({ c, tipo, fecha: "" });
  };
  const guardarCita = useMutation({
    mutationFn: async ({ c, tipo, fecha }: { c: Candidato; tipo: TipoCita; fecha: string }) => {
      const iso = inputLocalAIso(fecha);
      if (!iso) throw new Error(`Indica la fecha y hora de ${CITAS[tipo].nombre}.`);
      const { error } = await supabase.from("candidatos").update(tipo === "entrevista" ? { fecha_entrevista: iso } : { fecha_capacitacion: iso }).eq("id", c.id);
      if (error) throw new Error(traducirErrorReclutamiento(error.message));
      return { c: { ...c, [CITAS[tipo].campo]: iso }, tipo, iso };
    },
    onSuccess: ({ c, tipo, iso }) => {
      setCita(null);
      setVer((v) => v && v.id === c.id ? c : v);
      refrescar();
      avisarCita(c, tipo, iso);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const guardarFuente = useMutation({
    mutationFn: async (cambios: { url?: string; activa?: boolean }) => {
      if (cambios.url) enlaceDescarga(cambios.url);
      const { error } = await supabase.from("reclutamiento_fuente").update(cambios).eq("id", 1);
      if (error) throw new Error(traducirErrorReclutamiento(error.message));
    },
    onSuccess: (_, cambios) => {
      toast.success("Conexión guardada");
      setUrl(null);
      refrescar();
      if (cambios.url) sincronizar.mutate(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cargarArchivo = useMutation({
    mutationFn: async (archivo: File) => {
      // La librería de Excel (pesada) solo se descarga en este momento.
      const [{ interpretarHoja }, { enviarFilas }] = await Promise.all([import("@/lib/reclutamiento-excel"), import("@/lib/reclutamiento-sync")]);
      const lectura = interpretarHoja(new Uint8Array(await archivo.arrayBuffer()));
      if (!lectura.filas.length) throw new Error("El archivo no tiene filas con nombre de candidato.");
      const r = await enviarFilas(supabase, lectura.filas).catch((e: Error) => { throw new Error(traducirErrorReclutamiento(e.message)); });
      return { ...r, columnas: Object.entries(lectura.columnas).map(([campo, col]) => `${CAMPO_TEXTO[campo] ?? campo}: «${col}»`).join(" · ") };
    },
    onSuccess: (r) => { toast.success(`Archivo cargado: ${r.nuevos} nuevos, ${r.actualizados} actualizados`, { description: r.columnas }); refrescar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const listaZonas = useMemo(() => [...new Set((candidatos ?? []).map(zonaDe))].sort((a, b) => a.localeCompare(b, "es")), [candidatos]);
  // Todos los filtros menos la etapa: las tarjetas cuentan cada etapa dentro del período y la búsqueda elegidos.
  const enPeriodo = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const { desde, hasta } = periodo === "personalizado" ? rango : rangoPeriodo(periodo);
    return (candidatos ?? []).filter((c) => {
      const dia = diaCaracas(c.fecha_registro);
      return (verFuera || c.en_excel)
        && (!desde || dia >= desde) && (!hasta || dia <= hasta)
        && (filtroZona === TODAS || zonaDe(c) === filtroZona)
        && (filtroExperiencia === TODAS || (filtroExperiencia === "si" ? c.experiencia === true : filtroExperiencia === "no" ? c.experiencia === false : c.experiencia == null))
        && (!q || [c.nombre, c.cedula, c.telefono, c.correo, zonaDe(c), c.direccion].some((v) => v.toLowerCase().includes(q)));
    });
  }, [candidatos, busqueda, filtroZona, filtroExperiencia, verFuera, periodo, rango]);
  const filtrados = useMemo(() => {
    const lista = enPeriodo.filter((c) => filtroEtapa === TODAS || c.etapa === filtroEtapa);
    const signo = masRecientes ? -1 : 1;
    return lista.sort((a, b) => signo * (new Date(a.fecha_registro).getTime() - new Date(b.fecha_registro).getTime()));
  }, [enPeriodo, filtroEtapa, masRecientes]);
  const porMes = useMemo(() => {
    const grupos = new Map<string, Candidato[]>();
    for (const c of filtrados) {
      const mes = mesCaracas(c.fecha_registro);
      grupos.set(mes, [...(grupos.get(mes) ?? []), c]);
    }
    return [...grupos];
  }, [filtrados]);
  // Al entrar, solo el mes más reciente queda abierto; después se respeta lo que abra o cierre el usuario.
  const abiertos = mesesAbiertos ?? porMes.slice(0, 1).map(([mes]) => mes);
  const cuenta = (etapa: Etapa) => enPeriodo.filter((c) => c.etapa === etapa).length;
  // La vista por zona llega en filas (zona, etapa, total): se arma una fila por zona con una columna por etapa.
  const zonasTabla = useMemo(() => {
    const m = new Map<string, Record<string, number>>();
    for (const z of zonas ?? []) {
      const zona = z.zona ?? SIN_ZONA;
      m.set(zona, { ...(m.get(zona) ?? {}), [z.etapa ?? ""]: Number(z.total ?? 0) });
    }
    return [...m].map(([zona, porEtapa]) => ({ zona, porEtapa, total: Object.values(porEtapa).reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total);
  }, [zonas]);
  const fuera = (candidatos ?? []).filter((c) => !c.en_excel).length;

  const abrirGestion = (c: Candidato) => setGestion({
    id: c.id, etapa: c.etapa as Etapa, notas: c.notas, zona_asignada: c.zona_asignada || ZONA_HOJA, zona_hoja: c.zona,
    fecha_entrevista: isoAInputLocal(c.fecha_entrevista), fecha_capacitacion: isoAInputLocal(c.fecha_capacitacion),
    antes: { fecha_entrevista: c.fecha_entrevista, fecha_capacitacion: c.fecha_capacitacion },
  });
  const exportar = () => downloadCsv("candidatos.csv", filtrados.map((c) => ({
    nombre: c.nombre, cedula: c.cedula, telefono: c.telefono, correo: c.correo, zona: zonaDe(c), direccion: c.direccion, vehiculo: c.vehiculo, experiencia: c.experiencia == null ? "" : c.experiencia ? "Sí" : "No", experiencia_detalle: c.experiencia_detalle, etapa: c.etapa,
    registro: formatFecha(c.fecha_registro), entrevista: formatFechaHora(c.fecha_entrevista), capacitacion: formatFechaHora(c.fecha_capacitacion),
    documentos_faltantes: documentosFaltantes(c.documentos).join(", "), documentos: c.documentos.map((d) => d.url).join(" "), notas: c.notas,
  })));

  return (
    <AppLayout titulo="Reclutamiento" breadcrumbs={["Inicio", "Reclutamiento"]}
      acciones={<>
        <Button variant="outline" disabled={!fuente?.url || sincronizar.isPending} onClick={() => sincronizar.mutate(false)}>
          <RefreshCw className={`mr-1 h-4 w-4 ${sincronizar.isPending ? "animate-spin" : ""}`} />Sincronizar
        </Button>
        <Button variant="outline" disabled={!filtrados.length} onClick={exportar}><Download className="mr-1 h-4 w-4" />CSV</Button>
      </>}>
      <EstadoFuente fuente={fuente} />

      <Tabs value={pestana} onValueChange={setPestana} className="mt-4 space-y-4">
        <TabsList><TabsTrigger value="candidatos">Candidatos</TabsTrigger><TabsTrigger value="archivo">Archivo</TabsTrigger><TabsTrigger value="zonas">Por zona</TabsTrigger><TabsTrigger value="etapas">Etapas</TabsTrigger><TabsTrigger value="conexion">Conexión con Excel</TabsTrigger></TabsList>

        <TabsContent value="candidatos" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {ETAPAS.map((etapa) => (
              <button key={etapa} type="button" onClick={() => setFiltroEtapa(filtroEtapa === etapa ? TODAS : etapa)} title={etapaAyuda(etapa)}
                className={`rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/50 ${filtroEtapa === etapa ? "border-primary ring-1 ring-primary" : ""}`}>
                <p className="truncate text-sm text-muted-foreground">{etapa}</p>
                <p className="metric-value">{cuenta(etapa)}</p>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Input className="w-full sm:w-64" placeholder="Buscar nombre, cédula, teléfono…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar candidato" />
            <Select value={filtroZona} onValueChange={setFiltroZona}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={TODAS}>Todas las zonas</SelectItem>{listaZonas.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={filtroExperiencia} onValueChange={setFiltroExperiencia}>
              <SelectTrigger className="w-48" aria-label="Experiencia en entregas"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Con y sin experiencia</SelectItem>
                <SelectItem value="si">Con experiencia</SelectItem>
                <SelectItem value="no">Sin experiencia</SelectItem>
                <SelectItem value="sin_respuesta">No respondió</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filtroEtapa} onValueChange={setFiltroEtapa}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={TODAS}>Todas las etapas</SelectItem>{ETAPAS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={periodo} onValueChange={(v) => { setPeriodo(v); setMesesAbiertos(null); if (v === "personalizado" && !rango.desde) setRango(rangoPeriodo("30")); }}>
              <SelectTrigger className="w-48" aria-label="Período de registro"><SelectValue /></SelectTrigger>
              <SelectContent>{PERIODOS.map((p) => <SelectItem key={p.valor} value={p.valor}>{p.texto}</SelectItem>)}</SelectContent>
            </Select>
            {periodo === "personalizado" && (
              <div className="flex items-center gap-2 text-sm">
                <Label htmlFor="rango-desde" className="text-muted-foreground">Desde</Label>
                <Input id="rango-desde" type="date" className="w-40" value={rango.desde} max={rango.hasta || undefined} onChange={(e) => { setRango({ ...rango, desde: e.target.value }); setMesesAbiertos(null); }} />
                <Label htmlFor="rango-hasta" className="text-muted-foreground">Hasta</Label>
                <Input id="rango-hasta" type="date" className="w-40" value={rango.hasta} min={rango.desde || undefined} onChange={(e) => { setRango({ ...rango, hasta: e.target.value }); setMesesAbiertos(null); }} />
              </div>
            )}
            <Button variant="ghost" size="sm" onClick={() => { setMasRecientes(!masRecientes); setMesesAbiertos(null); }} title="Cambiar el orden por fecha de registro">
              <ArrowDownUp className="mr-1 h-4 w-4" />{masRecientes ? "Más recientes primero" : "Más antiguas primero"}
            </Button>
            {fuera > 0 && (
              <label className="flex items-center gap-2 text-sm"><Switch checked={verFuera} onCheckedChange={setVerFuera} />Mostrar {fuera} que ya no están en el Excel</label>
            )}
          </div>

          {seleccion.size > 0 && (
            <div className="sticky top-16 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-primary/40 bg-card p-3 shadow-sm">
              <span className="text-sm font-medium">{seleccion.size === 1 ? "1 postulación seleccionada" : `${seleccion.size} postulaciones seleccionadas`}</span>
              <span className="text-sm text-muted-foreground">Pasar a</span>
              <Select value={etapaMasiva} onValueChange={(v) => setEtapaMasiva(v as Etapa)}>
                <SelectTrigger className="h-9 w-40" aria-label="Nueva etapa"><SelectValue /></SelectTrigger>
                <SelectContent>{ETAPAS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
              </Select>
              <Button size="sm" disabled={cambiarEtapa.isPending} onClick={aplicarMasivo}>{cambiarEtapa.isPending ? "Guardando…" : "Aplicar"}</Button>
              <Button size="sm" variant="ghost" onClick={() => setSeleccion(new Set())}>Quitar selección</Button>
            </div>
          )}
          <Card className="overflow-x-auto">
            {isLoading ? <div className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
              : !candidatos?.length ? (
                <EstadoVacio icono={UserPlus} titulo="Sin candidatos todavía"
                  descripcion={fuente?.url ? "Cuando alguien se registre en la hoja aparecerá aquí automáticamente." : "Conecta la hoja de Excel o Google Sheets donde se registran los nuevos choppers."} />
              ) : (
                <>
                  <p className="border-b px-4 py-3 text-sm text-muted-foreground">
                    {filtrados.length === 1 ? "1 postulación" : `${filtrados.length} postulaciones`}{porMes.length > 1 ? ` en ${porMes.length} meses` : ""}
                    {porMes.length > 1 && <>
                      {" · "}<button type="button" className="text-primary hover:underline" onClick={() => setMesesAbiertos(porMes.map(([m]) => m))}>Abrir todos</button>
                      {" · "}<button type="button" className="text-primary hover:underline" onClick={() => setMesesAbiertos([])}>Cerrar todos</button>
                    </>}
                  </p>
                  {!filtrados.length ? <p className="p-6 text-center text-sm text-muted-foreground">Ningún candidato coincide con los filtros.</p> : (
                    <Accordion type="multiple" value={abiertos} onValueChange={setMesesAbiertos}>
                      {porMes.map(([mes, lista]) => (
                        <AccordionItem key={mes} value={mes} className="last:border-b-0">
                          <AccordionTrigger className="px-4 hover:no-underline">
                            <span className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 pr-3">
                              <span className="font-semibold">{nombreMes(mes)}</span>
                              <span className="text-muted-foreground">{lista.length === 1 ? "1 postulación" : `${lista.length} postulaciones`}</span>
                              <span className="flex flex-wrap gap-1">
                                {ETAPAS.map((e) => { const n = lista.filter((c) => c.etapa === e).length; return n ? <Badge key={e} variant="outline" className={etapaClase[e]}>{e} {n}</Badge> : null; })}
                              </span>
                            </span>
                          </AccordionTrigger>
                          <AccordionContent className="pb-0">
                            <TablaCandidatos lista={lista} onVer={setVer} onEtapa={onEtapa} onCitar={citar} seleccion={seleccion} onSeleccion={seleccionar} />
                          </AccordionContent>
                        </AccordionItem>
                      ))}
                    </Accordion>
                  )}
                </>
              )}
          </Card>
        </TabsContent>

        <TabsContent value="archivo">
          <ArchivoCandidatos habilitado={pestana === "archivo"} onVer={setVer} onEtapa={onEtapa} />
        </TabsContent>

        <TabsContent value="etapas"><EtapasReclutamiento /></TabsContent>

        <TabsContent value="zonas">
          <Card className="overflow-x-auto">
            {!zonasTabla.length ? <EstadoVacio icono={MapPin} titulo="Sin zonas" descripcion="Las zonas se toman de la columna «Zona» de la hoja." /> : (
              <Table>
                <TableHeader><TableRow><TableHead>Zona</TableHead>{ETAPAS.map((e) => <TableHead key={e} className="text-right">{e}</TableHead>)}<TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                <TableBody>
                  {zonasTabla.map((z) => (
                    <TableRow key={z.zona} className="cursor-pointer" onClick={() => { setFiltroZona(z.zona); toast.info(`Filtrando por ${z.zona} en Candidatos`); }}>
                      <TableCell className="font-medium">{z.zona}</TableCell>
                      {ETAPAS.map((e) => <TableCell key={e} className="text-right tabular-nums">{z.porEtapa[e] || "—"}</TableCell>)}
                      <TableCell className="text-right font-semibold tabular-nums">{z.total}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="conexion" className="max-w-3xl space-y-4">
          <Card className="space-y-4 p-5">
            <h2 className="flex items-center gap-2 font-semibold"><FileSpreadsheet className="h-4 w-4 text-primary" />Hoja conectada</h2>
            {esAdmin ? (
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); guardarFuente.mutate({ url: (url ?? fuente?.url ?? "").trim() }); }}>
                <div className="space-y-1">
                  <Label htmlFor="url-hoja">Enlace de la hoja (Google Sheets, OneDrive o SharePoint)</Label>
                  <Input id="url-hoja" type="url" placeholder="https://docs.google.com/spreadsheets/d/…" value={url ?? fuente?.url ?? ""} onChange={(e) => setUrl(e.target.value)} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={fuente?.activa ?? true} onCheckedChange={(v) => guardarFuente.mutate({ activa: v })} />Sincronización automática
                  </label>
                  <Button type="submit" disabled={guardarFuente.isPending || !(url ?? fuente?.url ?? "").trim()}>{guardarFuente.isPending ? "Guardando…" : "Guardar y sincronizar"}</Button>
                </div>
              </form>
            ) : (
              <p className="text-sm text-muted-foreground">{fuente?.url ? "Hay una hoja conectada. Solo Administración puede cambiarla." : "Pide a Administración que conecte la hoja de reclutamiento."}</p>
            )}
          </Card>

          <Card className="space-y-3 p-5 text-sm">
            <h2 className="font-semibold">Cómo preparar la hoja</h2>
            <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
              <li>Sirve tal cual la hoja de respuestas del formulario de nuevos choppers: se leen <b>Nombre y apellidos</b>, <b>tipo y número de cédula</b>, <b>Correo</b>, <b>Número telefónico</b>, <b>Dirección donde reside</b>, <b>Tipo de vehículo</b>, <b>¿Has trabajado con entregas antes?</b> y las <b>empresas donde trabajó</b>, <b>Estatus</b> y <b>Marca temporal</b>. El resto de respuestas (placa, año del carro, experiencia, fecha de nacimiento…) se ve en la ficha del candidato.</li>
              <li>La <b>zona</b> se deduce de la dirección (Caracas o Guarenas-Guatire). Si no se puede, el candidato queda «Sin zona» y se asigna en «Gestionar».</li>
              <li>Los PDF y la foto subidos en el formulario se muestran como <b>documentos</b>: cédula, licencia, RIF, certificado de registro o carnet de circulación, RCV, foto tipo carnet y antecedentes (opcional). La web avisa cuáles faltan. Los archivos de Drive deben poder abrirse por quien revisa.</li>
              <li>La columna <b>Estatus</b> es opcional: si su texto coincide con una etapa (por nombre o por sus palabras clave, en la pestaña <b>Etapas</b>), se aplica. Si está vacía o no coincide, el candidato entra en la etapa inicial y la etapa se lleva desde aquí.</li>
              <li><b>Google Sheets:</b> Compartir → «Cualquier persona con el enlace» puede ver, y pega el enlace. <b>Excel en OneDrive/SharePoint:</b> Compartir → «Cualquier persona con el vínculo» y pega ese vínculo.</li>
              <li>Cada candidato se identifica por su cédula (o correo o teléfono si no hay cédula): si vuelve a aparecer, se actualiza en lugar de duplicarse.</li>
            </ol>
            <p className="text-muted-foreground">La web revisa la hoja cada minuto mientras alguien tiene abierta esta pantalla, y el servidor puede hacerlo solo con la tarea programada <code className="rounded bg-muted px-1">/api/cron/sincronizar-candidatos</code>.</p>
          </Card>

          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Cargar un archivo manualmente</h2>
            <p className="text-sm text-muted-foreground">Si la hoja no puede publicarse con enlace, sube el archivo completo (.xlsx, .xls o .csv). Los candidatos que no estén en el archivo quedan marcados como «Fuera del Excel».</p>
            <label className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold ${cargarArchivo.isPending ? "pointer-events-none opacity-50" : ""}`}>
              <Upload className="size-4" />{cargarArchivo.isPending ? "Cargando…" : "Seleccionar archivo"}
              <input className="sr-only" type="file" accept=".csv,.xlsx,.xls" onChange={(e) => { const f = e.target.files?.[0]; if (f) cargarArchivo.mutate(f); e.target.value = ""; }} />
            </label>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!ver && !gestion} onOpenChange={(o) => !o && setVer(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {ver && <>
            <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2">{ver.nombre}<EtiquetaBadge valor={ver.etapa} clases={etapaClase} /></DialogTitle></DialogHeader>
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <Dato titulo="Zona" valor={zonaDe(ver)} />
              <Dato titulo="Flota sugerida" valor={flotaSugerida(ver)?.nombre ?? ""} />
              <div className="sm:col-span-2"><Dato titulo="Dirección" valor={ver.direccion} /></div>
              <Dato titulo="Cédula" valor={ver.cedula} />
              <Dato titulo="Teléfono" valor={ver.telefono} />
              <Dato titulo="Correo" valor={ver.correo} />
              <Dato titulo="Vehículo" valor={ver.vehiculo} />
              <Dato titulo="Experiencia en entregas" valor={ver.experiencia == null ? "No respondió" : ver.experiencia ? "Sí" : "No"} />
              {ver.experiencia && <div className="sm:col-span-2"><Dato titulo="Dónde y cuánto tiempo" valor={ver.experiencia_detalle || "No lo indicó"} /></div>}
              <Dato titulo="Registro" valor={formatFechaHora(ver.fecha_registro)} />
              <Dato titulo="Entrevista" valor={formatFechaHora(ver.fecha_entrevista)} />
              <Dato titulo="Capacitación" valor={formatFechaHora(ver.fecha_capacitacion)} />
            </div>
            {ver.notas && <p className="whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">{ver.notas}</p>}

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Documentos</h3>
              {documentosFaltantes(ver.documentos).length > 0 && <p className="text-sm text-state-error">Faltan: {documentosFaltantes(ver.documentos).join(", ")}.</p>}
              {!ver.documentos.length ? <p className="text-sm text-state-error">La hoja no trae documentos para este candidato.</p> : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {ver.documentos.map((d) => (
                    <li key={d.url}><a href={d.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg border p-2 text-sm hover:border-primary hover:text-primary">
                      <FileText className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{d.nombre}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a></li>
                  ))}
                </ul>
              )}
            </section>

            <HistorialEtapas id={ver.id} />
            <RespuestasHoja id={ver.id} fila={ver.fila_excel} />
            <p className="text-xs text-muted-foreground">Nombre, cédula, dirección y documentos vienen de la hoja: si hay un error, corrígelo allí. La zona se puede ajustar en «Gestionar».</p>
            <DialogFooter className="gap-2">
              {ver.telefono && <Button variant="outline" onClick={() => enviarWhatsApp({ telefono: ver.telefono, destinatario: ver.nombre, plantilla: "contacto_candidato", variables: { nombre: ver.nombre, zona: zonaDe(ver), etapa: ver.etapa } })}><MessageCircle className="mr-1 h-4 w-4" />WhatsApp</Button>}
              {ver.telefono && (ver.fecha_entrevista || enEntrevista(ver)) && <Button variant="outline" onClick={() => citar(ver, "entrevista")}><CalendarClock className="mr-1 h-4 w-4" />Citar a entrevista</Button>}
              {ver.telefono && (ver.fecha_capacitacion || enCapacitacion(ver)) && <Button variant="outline" onClick={() => citar(ver, "capacitacion")}><GraduationCap className="mr-1 h-4 w-4" />Citar a capacitación</Button>}
              <Button onClick={() => abrirGestion(ver)}>Gestionar etapa</Button>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>

      <Dialog open={!!gestion} onOpenChange={(o) => !o && setGestion(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Gestionar candidato</DialogTitle></DialogHeader>
          {gestion && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); guardarGestion.mutate(gestion); }}>
              <div className="space-y-1"><Label>Etapa</Label>
                <Select value={gestion.etapa} onValueChange={(v) => setGestion({ ...gestion, etapa: v as Etapa })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{ETAPAS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{etapaAyuda(gestion.etapa)}</p>
              </div>
              <div className="space-y-1"><Label>Zona</Label>
                <Select value={gestion.zona_asignada} onValueChange={(v) => setGestion({ ...gestion, zona_asignada: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ZONA_HOJA}>Según la hoja ({gestion.zona_hoja || "sin deducir"})</SelectItem>
                    {ZONAS.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}
                    <SelectItem value="Otra zona">Otra zona</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="f-entrevista">Fecha de entrevista</Label><Input id="f-entrevista" type="datetime-local" value={gestion.fecha_entrevista} onChange={(e) => setGestion({ ...gestion, fecha_entrevista: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="f-capacitacion">Fecha de capacitación</Label><Input id="f-capacitacion" type="datetime-local" value={gestion.fecha_capacitacion} onChange={(e) => setGestion({ ...gestion, fecha_capacitacion: e.target.value })} /></div>
              </div>
              <div className="space-y-1"><Label htmlFor="f-notas">Notas</Label><Textarea id="f-notas" rows={4} placeholder="Resultado de la entrevista, documentos pendientes…" value={gestion.notas} onChange={(e) => setGestion({ ...gestion, notas: e.target.value })} /></div>
              <DialogFooter><Button type="button" variant="ghost" onClick={() => setGestion(null)}>Cancelar</Button><Button type="submit" disabled={guardarGestion.isPending}>{guardarGestion.isPending ? "Guardando…" : "Guardar"}</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!cita} onOpenChange={(o) => !o && setCita(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Citar a {cita ? CITAS[cita.tipo].nombre : ""}</DialogTitle></DialogHeader>
          {cita && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); guardarCita.mutate(cita); }}>
              <p className="text-sm text-muted-foreground">{cita.c.nombre} todavía no tiene fecha de {CITAS[cita.tipo].titulo.toLowerCase()}. Se guarda en su ficha, se usa en el mensaje y se agenda en Google Calendar.</p>
              <div className="space-y-1"><Label htmlFor="cita-fecha">Fecha y hora</Label><Input id="cita-fecha" type="datetime-local" required value={cita.fecha} onChange={(e) => setCita({ ...cita, fecha: e.target.value })} /></div>
              <DialogFooter><Button type="button" variant="ghost" onClick={() => setCita(null)}>Cancelar</Button><Button type="submit" disabled={guardarCita.isPending}><MessageCircle className="mr-1 h-4 w-4" />{guardarCita.isPending ? "Guardando…" : "Continuar"}</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

// Cada cambio de estatus: de qué etapa a cuál, quién y si fue desde la web o desde la hoja.
function HistorialEtapas({ id }: { id: string }) {
  const { data } = useHistorialEtapas(id);
  if (!data?.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Historial de estatus</h3>
      <ol className="space-y-1.5 border-l pl-4 text-sm">
        {data.map((h) => (
          <li key={h.id} className="relative">
            <span className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full bg-primary" />
            {h.etapa_anterior ? <>{h.etapa_anterior} → <b>{h.etapa_nueva}</b></> : <>Entró como <b>{h.etapa_nueva}</b></>}
            <span className="text-muted-foreground"> · {formatFechaHora(h.fecha)} · {h.origen === "Web" ? (h.cambiado_por_nombre ?? "Web") : "desde la hoja"}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// Respuestas completas de la hoja: se piden solo al abrir la ficha.
function RespuestasHoja({ id, fila }: { id: string; fila: number | null }) {
  const { data, isLoading } = useRespuestasCandidato(id);
  if (isLoading) return <Skeleton className="h-10" />;
  if (!data || !Object.keys(data).length) return null;
  return (
    <details className="rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-semibold">Respuestas completas de la hoja{fila ? ` (fila ${fila})` : ""}</summary>
      <dl className="mt-2 grid gap-2">
        {Object.entries(data).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="whitespace-pre-wrap">{v}</dd></div>)}
      </dl>
    </details>
  );
}

// Postulaciones viejas: fuera de la vista principal, con búsqueda y por páginas.
function ArchivoCandidatos({ habilitado, onVer, onEtapa }: { habilitado: boolean; onVer: (c: Candidato) => void; onEtapa: CambioEtapa }) {
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(0);
  const [termino, setTermino] = useState("");
  // Espera a que se deje de escribir antes de buscar, para no consultar la base en cada tecla.
  useEffect(() => { const t = setTimeout(() => { setTermino(busqueda); setPagina(0); }, 350); return () => clearTimeout(t); }, [busqueda]);
  const { data, isLoading, isFetching } = useCandidatosArchivo({ busqueda: termino, pagina, habilitado });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Postulaciones de hace más de {ARCHIVO_DIAS} días que no están en entrevista ni en capacitación. No se borran: siguen aquí y en la hoja, y vuelven a Candidatos si las pasas a una etapa en proceso.
        </p>
        <Input className="w-full sm:w-72" placeholder="Buscar en el archivo…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar en el archivo" />
      </div>
      <Card className="overflow-x-auto">
        {isLoading ? <div className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : !data?.filas.length ? <EstadoVacio icono={Archive} titulo={termino ? "Sin resultados" : "El archivo está vacío"} descripcion={termino ? "Ninguna postulación archivada coincide con la búsqueda." : `Aquí llegan las postulaciones de hace más de ${ARCHIVO_DIAS} días.`} />
          : <div className={isFetching ? "opacity-60 transition-opacity" : ""}><TablaCandidatos lista={data.filas} onVer={onVer} onEtapa={onEtapa} /></div>}
      </Card>
      {data && data.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground">{data.total === 1 ? "1 postulación archivada" : `${data.total} postulaciones archivadas`} · página {pagina + 1} de {data.paginas}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
            <Button variant="outline" size="sm" disabled={pagina + 1 >= data.paginas} onClick={() => setPagina(pagina + 1)}>Siguiente</Button>
          </div>
        </div>
      )}
    </div>
  );
}

type CambioEtapa = (cambio: { anteriores: Record<string, string>; etapa: Etapa }) => void;

function TablaCandidatos({ lista, onVer, onEtapa, onCitar, seleccion, onSeleccion }: {
  lista: Candidato[]; onVer: (c: Candidato) => void; onEtapa?: CambioEtapa; onCitar?: (c: Candidato, tipo: TipoCita) => void;
  seleccion?: Set<string>; onSeleccion?: (ids: string[], marcar: boolean) => void;
}) {
  const { nombres: ETAPAS, clases: etapaClase } = useEtapas();
  const todos = !!seleccion && lista.length > 0 && lista.every((c) => seleccion.has(c.id));
  return (
    <Table>
      <TableHeader><TableRow>
        {onSeleccion && <TableHead className="w-10"><Checkbox checked={todos} onCheckedChange={(v) => onSeleccion(lista.map((c) => c.id), v === true)} aria-label="Seleccionar todos" /></TableHead>}
        <TableHead>Candidato</TableHead><TableHead>Zona</TableHead><TableHead>Contacto</TableHead><TableHead>Experiencia</TableHead><TableHead>Documentos</TableHead><TableHead>Registro</TableHead><TableHead>Etapa</TableHead><TableHead>Próxima cita</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {lista.map((c) => (
          <TableRow key={c.id} className={`cursor-pointer ${c.en_excel ? "" : "opacity-60"} ${seleccion?.has(c.id) ? "bg-primary/5" : ""}`} onClick={() => onVer(c)}>
            {onSeleccion && <TableCell onClick={(e) => e.stopPropagation()}><Checkbox checked={!!seleccion?.has(c.id)} onCheckedChange={(v) => onSeleccion([c.id], v === true)} aria-label={`Seleccionar a ${c.nombre}`} /></TableCell>}
            <TableCell><p className="font-medium">{c.nombre}</p><p className="text-xs text-muted-foreground">{c.cedula ? `C.I. ${c.cedula}` : "Sin cédula"}{c.vehiculo ? ` · ${c.vehiculo}` : ""}</p></TableCell>
            <TableCell><span className={`inline-flex items-center gap-1 text-sm ${zonaCandidato(c) ? "" : "text-state-inactivo"}`}><MapPin className="h-3.5 w-3.5 text-muted-foreground" />{zonaDe(c)}</span>{c.direccion && <p className="max-w-56 truncate text-xs text-muted-foreground" title={c.direccion}>{c.direccion}</p>}</TableCell>
            <TableCell className="text-sm">{c.telefono || "—"}{c.correo && <p className="text-xs text-muted-foreground">{c.correo}</p>}</TableCell>
            <TableCell className="text-sm"><Experiencia c={c} /></TableCell>
            <TableCell><DocumentosEstado docs={c.documentos} /></TableCell>
            <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(c.fecha_registro)}</TableCell>
            <TableCell onClick={(e) => onEtapa && e.stopPropagation()}>
              {onEtapa ? (
                <Select value={c.etapa} onValueChange={(v) => v !== c.etapa && onEtapa({ anteriores: { [c.id]: c.etapa }, etapa: v as Etapa })}>
                  <SelectTrigger className={`h-8 w-36 border text-xs font-medium ${etapaClase[c.etapa] ?? ""}`} aria-label={`Etapa de ${c.nombre}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{ETAPAS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                </Select>
              ) : <EtiquetaBadge valor={c.etapa} clases={etapaClase} />}
              {!c.en_excel && <p className="mt-1 text-xs text-muted-foreground">Fuera del Excel</p>}
            </TableCell>
            <TableCell className="whitespace-nowrap text-sm">
              {proximaCita(c)}
              {onCitar && c.telefono && enEntrevista(c) && (
                <Button variant="outline" size="sm" className="mt-1 flex h-7 text-xs" onClick={(e) => { e.stopPropagation(); onCitar(c, "entrevista"); }}><CalendarClock className="mr-1 h-3.5 w-3.5" />Citar a entrevista</Button>
              )}
              {onCitar && c.telefono && enCapacitacion(c) && (
                <Button variant="outline" size="sm" className="mt-1 flex h-7 text-xs" onClick={(e) => { e.stopPropagation(); onCitar(c, "capacitacion"); }}><GraduationCap className="mr-1 h-3.5 w-3.5" />Citar a capacitación</Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function proximaCita(c: Candidato) {
  if (enEntrevista(c) && c.fecha_entrevista) return `Entrevista ${formatFechaHora(c.fecha_entrevista)}`;
  if (enCapacitacion(c) && c.fecha_capacitacion) return `Capacitación ${formatFechaHora(c.fecha_capacitacion)}`;
  return <span className="text-muted-foreground">—</span>;
}

function Experiencia({ c }: { c: Candidato }) {
  if (c.experiencia == null) return <span className="text-muted-foreground">—</span>;
  if (!c.experiencia) return <span className="text-muted-foreground">Sin experiencia</span>;
  return (
    <>
      <span className="inline-flex items-center gap-1 text-state-activo"><CheckCircle2 className="h-3.5 w-3.5" />Con experiencia</span>
      {c.experiencia_detalle && <p className="max-w-56 truncate text-xs text-muted-foreground" title={c.experiencia_detalle}>{c.experiencia_detalle}</p>}
    </>
  );
}

function DocumentosEstado({ docs }: { docs: Candidato["documentos"] }) {
  const faltan = documentosFaltantes(docs);
  if (!faltan.length) return <span className="inline-flex items-center gap-1 text-sm text-state-activo"><CheckCircle2 className="h-3.5 w-3.5" />Completos</span>;
  return <span className="inline-flex items-center gap-1 text-sm text-state-error" title={`Faltan: ${faltan.join(", ")}`}><FileText className="h-3.5 w-3.5" />Faltan {faltan.length}</span>;
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return <div><p className="text-xs text-muted-foreground">{titulo}</p><p className="font-medium">{valor || "—"}</p></div>;
}

function EstadoFuente({ fuente }: { fuente: ReturnType<typeof useFuenteReclutamiento>["data"] }) {
  if (!fuente?.url) {
    return <Card className="flex items-center gap-3 p-4 text-sm"><FileSpreadsheet className="h-5 w-5 shrink-0 text-primary" /><p>Aún no hay una hoja conectada. Configúrala en <b>Conexión con Excel</b>.</p></Card>;
  }
  const error = fuente.ultimo_ok === false;
  return (
    <Card className={`flex flex-wrap items-center gap-3 p-4 text-sm ${error ? "border-state-error/40" : ""}`}>
      {error ? <AlertTriangle className="h-5 w-5 shrink-0 text-state-error" /> : <CheckCircle2 className="h-5 w-5 shrink-0 text-state-activo" />}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{!fuente.activa ? "Sincronización automática en pausa" : error ? "No se pudo leer la hoja" : "Conectada a la hoja de Excel"}</p>
        <p className="text-muted-foreground">{fuente.ultima_sincronizacion ? `Última revisión ${formatFechaHora(fuente.ultima_sincronizacion)} · ` : ""}{fuente.ultimo_mensaje || "Todavía no se ha sincronizado."}</p>
        {fuente.ultima_fecha_hoja && <p className="text-muted-foreground">Registro más reciente en la hoja: <b className="text-foreground">{formatFechaHora(fuente.ultima_fecha_hoja)}</b></p>}
      </div>
    </Card>
  );
}
