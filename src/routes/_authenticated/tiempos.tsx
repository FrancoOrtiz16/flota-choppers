import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { avisarFaltantesSlack } from "@/lib/slack.functions";
import { noEncontrados } from "@/lib/productos-pedido";
import { toast } from "sonner";
import { AlertTriangle, Braces, CheckCircle2, ClipboardCheck, FileJson, Link2, RotateCcw, Timer, Upload, UserPlus, X, XCircle } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EstadoVacio } from "@/components/EstadoVacio";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaHora } from "@/lib/format";
import { useChoppers } from "@/lib/operaciones";
import {
  CAMPOS, EJEMPLO_JSON, buscarChopper, clavesDisponibles, convertir, leerJson, minutosEntre, proponerMapeo,
  type ClaveJson, type Fila, type Mapeo, type Registro,
} from "@/lib/tiempos-json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Calificacion } from "@/components/pedidos/Calificacion";

export const Route = createFileRoute("/_authenticated/tiempos")({
  head: () => ({
    meta: [
      { title: "Tiempos — Choppi Operations" },
      { name: "description", content: "Carga de pedidos y tiempos por etapa desde JSON, asignados a cada chopper." },
      { property: "og:title", content: "Tiempos — Choppi Operations" },
      { property: "og:description", content: "Carga de pedidos y tiempos por etapa desde JSON, asignados a cada chopper." },
    ],
  }),
  component: Tiempos,
});

const NINGUNO = "__ninguno__";
const LOTE = 500;
const MAX_VISTA = 200;
// Un JSON grande no se muestra en el cuadro de texto (el navegador se traba con varios MB de texto): se guarda aparte.
const TEXTO_GRANDE = 500_000;
const MAX_BYTES = 150 * 1024 * 1024;
const REINTENTOS = 3;
const formatoMB = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString("es-VE", { maximumFractionDigits: 1 })} MB`;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
class CargaInterrumpida extends Error { constructor(mensaje: string, readonly parcial: Resultado) { super(mensaje); } }
type Resultado = { total: number; nuevos: number; actualizados: number; sin_cambios: number; sin_chopper: number; asignados_por: Record<string, number>; codigos_sin_chopper: string[]; reasignados: number; lotes?: number; pedidos_en_lote?: number; pedidos_con_productos?: number; productos?: number };
type FiltroVista = "todos" | "avisos" | "sin_chopper" | "errores";
// Etapas en el mismo orden y con las mismas marcas que la base (orders_tiempos). La espera de asignación llega hasta la primera asignación;
// la selección va del inicio del picking (o la llegada, estimada) al último producto (o el checkout), y la caja sigue hasta en camino.
const ETAPAS: [string, string, string][] = [
  ["Asignación", "creado_at", "primera_asignacion_at"], ["Llegada", "asignado_at", "picking_at"], ["Selección", "inicio_seleccion", "fin_seleccion"],
  ["Caja", "fin_seleccion", "en_camino_at"], ["Entrega", "en_camino_at", "entregado_at"],
];

function Tiempos() {
  const qc = useQueryClient();
  const { data: choppers } = useChoppers();
  const [texto, setTexto] = useState("");
  const textoGrande = useRef("");
  const [grande, setGrande] = useState<{ nombre: string; bytes: number } | null>(null);
  const [progreso, setProgreso] = useState<{ hechos: number; total: number; guardados: number } | null>(null);
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [claves, setClaves] = useState<ClaveJson[]>([]);
  const [mapeo, setMapeo] = useState<Mapeo>({});
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [filtro, setFiltro] = useState<FiltroVista>("todos");
  // Reporte previo: la base corre la importación y la deshace (simular_importacion_pedidos), así los conteos son los reales.
  const [reporte, setReporte] = useState<{ estado: "calculando"; hechos: number; total: number } | { estado: "listo"; r: Resultado } | { estado: "error"; mensaje: string } | null>(null);
  const corrida = useRef(0);

  const sinChopper = useQuery({
    queryKey: ["orders", "sin-chopper"],
    queryFn: async () => {
      const { count, error } = await supabase.from("orders").select("id", { count: "exact", head: true }).is("chopper_id", null);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const analizar = (t = grande ? textoGrande.current : texto) => {
    try {
      const r = leerJson(t);
      const c = clavesDisponibles(r);
      setRegistros(r); setClaves(c); setMapeo(proponerMapeo(c)); setResultado(null); setFiltro("todos");
      toast.success(r.length === 1 ? "1 pedido encontrado en el JSON" : `${r.length} pedidos encontrados en el JSON`);
    } catch (e) {
      setRegistros(null);
      toast.error((e as Error).message);
    }
  };
  const usarGrande = (t: string, nombre: string, bytes: number) => {
    textoGrande.current = t; setGrande({ nombre, bytes }); setTexto(""); analizar(t);
  };
  const leerArchivo = async (archivo: File) => {
    if (archivo.size > MAX_BYTES) { toast.error(`El archivo pesa ${formatoMB(archivo.size)}; el máximo es ${formatoMB(MAX_BYTES)}. Divídelo en partes.`); return; }
    const t = await archivo.text();
    if (t.length > TEXTO_GRANDE) usarGrande(t, archivo.name, archivo.size);
    else { textoGrande.current = ""; setGrande(null); setTexto(t); analizar(t); }
  };
  const quitarGrande = () => { textoGrande.current = ""; setGrande(null); setRegistros(null); setResultado(null); };

  // Evita cerrar la pestaña a mitad de una carga larga.
  useEffect(() => {
    if (!progreso) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [progreso]);

  const filas: Fila[] = useMemo(() => (registros ? convertir(registros, mapeo) : []), [registros, mapeo]);
  const asignacion = useMemo(() => filas.map((f) => buscarChopper(f.pedido, choppers ?? [])), [filas, choppers]);
  const cargables = filas.filter((f) => !f.errores.length);
  const conteo = {
    avisos: filas.filter((f) => f.avisos.length).length,
    errores: filas.filter((f) => f.errores.length).length,
    sin_chopper: asignacion.filter((a, i) => !a && !filas[i]!.errores.length).length,
  };
  const visibles = useMemo(() => filas.map((f, i) => ({ f, a: asignacion[i] ?? null, i })).filter(({ f, a }) =>
    filtro === "todos" || (filtro === "avisos" && f.avisos.length) || (filtro === "errores" && f.errores.length) || (filtro === "sin_chopper" && !a && !f.errores.length)), [filas, asignacion, filtro]);

  // Advertencias por pedido para el reporte: las del JSON y, además, el chopper que no está en la flota.
  const advertencias = useMemo(() => filas.map((f, i) => {
    if (f.errores.length) return [];
    const p = f.pedido;
    const desconocido = !asignacion[i] && (p.id_chopper_sistema || p.cedula_chopper)
      ? [`Chopper desconocido (${[p.id_chopper_sistema && `ID ${p.id_chopper_sistema}`, p.cedula_chopper && `cédula ${p.cedula_chopper}`].filter(Boolean).join(", ")}).`] : [];
    return [...f.avisos, ...desconocido];
  }), [filas, asignacion]);
  const conAdvertencias = advertencias.filter((a) => a.length).length;
  const pendientes = cargables.filter((f) => !f.pedido.entregado_at && !f.pedido.cancelado).length;
  // Choppers que trae el JSON y no están en la flota (ni por ID del sistema ni por cédula): se pueden crear «Por completar».
  const desconocidos = useMemo(() => {
    const mapa = new Map<string, { id_sistema: string | null; cedula: string | null; nombre: string | null; telefono: string | null; vehiculos: string[]; pedidos: number }>();
    filas.forEach((f, i) => {
      const p = f.pedido;
      if (f.errores.length || asignacion[i] || (!p.id_chopper_sistema && !p.cedula_chopper)) return;
      const clave = p.id_chopper_sistema ? `id:${p.id_chopper_sistema}` : `ced:${(p.cedula_chopper ?? "").replace(/\D/g, "")}`;
      const c = mapa.get(clave) ?? { id_sistema: p.id_chopper_sistema, cedula: p.cedula_chopper, nombre: null, telefono: null, vehiculos: [], pedidos: 0 };
      c.nombre ??= p.nombre_chopper; c.telefono ??= p.telefono_chopper; c.cedula ??= p.cedula_chopper;
      if (p.vehiculo_pedido) c.vehiculos.push(p.vehiculo_pedido);
      c.pedidos++;
      mapa.set(clave, c);
    });
    return [...mapa.values()].sort((a, b) => b.pedidos - a.pedidos);
  }, [filas, asignacion]);

  // Cada cambio en el JSON, el mapeo o la flota vuelve a calcular el reporte (la corrida vieja se descarta).
  useEffect(() => {
    if (!registros || !mapeo["codigo_pedido"] || !cargables.length) { setReporte(null); return; }
    const id = ++corrida.current;
    const pedidos = cargables.map((f) => f.pedido);
    const lotes = Math.ceil(pedidos.length / LOTE);
    setReporte({ estado: "calculando", hechos: 0, total: lotes });
    const temporizador = setTimeout(async () => {
      const total: Resultado = { total: 0, nuevos: 0, actualizados: 0, sin_cambios: 0, sin_chopper: 0, asignados_por: {}, codigos_sin_chopper: [], reasignados: 0 };
      for (let i = 0; i < pedidos.length; i += LOTE) {
        if (corrida.current !== id) return;
        const { data, error } = await supabase.rpc("simular_importacion_pedidos", { _pedidos: pedidos.slice(i, i + LOTE) as never });
        if (corrida.current !== id) return;
        if (error) { setReporte({ estado: "error", mensaje: error.message.includes("permiso") ? "No tienes permiso para cargar pedidos." : `No se pudo calcular el reporte: ${error.message}` }); return; }
        const r = data as unknown as Resultado;
        total.total += r.total; total.nuevos += r.nuevos; total.actualizados += r.actualizados; total.sin_cambios += r.sin_cambios; total.sin_chopper += r.sin_chopper;
        total.lotes = (total.lotes ?? 0) + (r.lotes ?? 0); total.pedidos_en_lote = (total.pedidos_en_lote ?? 0) + (r.pedidos_en_lote ?? 0);
        total.pedidos_con_productos = (total.pedidos_con_productos ?? 0) + (r.pedidos_con_productos ?? 0); total.productos = (total.productos ?? 0) + (r.productos ?? 0);
        setReporte({ estado: "calculando", hechos: i / LOTE + 1, total: lotes });
      }
      setReporte({ estado: "listo", r: total });
    }, 500);
    return () => clearTimeout(temporizador);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filas, choppers]);

  const crearChoppers = useMutation({
    mutationFn: async () => {
      const lista = desconocidos.map((c) => {
        const motos = c.vehiculos.filter((v) => v === "Moto").length;
        return { id_sistema: c.id_sistema, cedula: c.cedula, nombre: c.nombre, telefono: c.telefono, vehiculo: c.vehiculos.length ? (motos * 2 >= c.vehiculos.length ? "Moto" : "Carro") : null };
      });
      const { data, error } = await supabase.rpc("crear_choppers_por_completar", { _choppers: lista as never });
      if (error) throw new Error(error.message.includes("permiso") ? "No tienes permiso para crear choppers." : "No se pudieron crear los choppers.");
      return Number(data ?? 0);
    },
    onSuccess: (n) => {
      toast.success(n === 1 ? "1 chopper creado «Por completar»" : `${n} choppers creados «Por completar»`, { description: "Complétalos en Flota (nombre, cédula, WhatsApp, flota, tipo y vehículo)." });
      qc.invalidateQueries({ queryKey: ["choppers"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const avisarFaltantes = useServerFn(avisarFaltantesSlack);
  // Avisa por Slack los faltantes de cada pedido importado que traiga su lista de productos; la función decide cuáles
  // (sin cancelados, sin pedidos con productos pendientes, sin repetir lo ya avisado) y respeta el interruptor.
  const avisarFaltantesPedidos = async (codigos: string[]) => {
    let enviados = 0, fallidos = 0;
    for (let i = 0; i < codigos.length; i += 500) {
      const { data, error } = await supabase.functions.invoke("enviar-aviso-slack", { body: { codigos: codigos.slice(i, i + 500) } });
      if (error) throw new Error("No se pudieron enviar los avisos de faltantes (función enviar-aviso-slack).");
      const r = data as { enviados?: number; fallidos?: number; desactivado?: boolean };
      if (r.desactivado) return;
      enviados += r.enviados ?? 0; fallidos += r.fallidos ?? 0;
    }
    if (enviados) toast.warning(`${enviados} ${enviados === 1 ? "pedido con faltantes avisado" : "pedidos con faltantes avisados"} en Slack`);
    if (fallidos) toast.error(`${fallidos} ${fallidos === 1 ? "aviso de faltantes falló" : "avisos de faltantes fallaron"}: reinténtalos en Configuración → Avisos de faltantes`);
  };
  const cargar = useMutation({
    mutationFn: async () => {
      if (!mapeo["codigo_pedido"]) throw new Error("Elige qué dato del JSON es el código del pedido.");
      const pedidos = cargables.map((f) => f.pedido);
      if (!pedidos.length) throw new Error("No hay pedidos válidos para cargar.");
      const total: Resultado = { total: 0, nuevos: 0, actualizados: 0, sin_cambios: 0, sin_chopper: 0, asignados_por: {}, codigos_sin_chopper: [], reasignados: 0 };
      const lotes = Math.ceil(pedidos.length / LOTE);
      setProgreso({ hechos: 0, total: lotes, guardados: 0 });
      for (let i = 0; i < pedidos.length; i += LOTE) {
        const numero = i / LOTE + 1;
        let respuesta = await supabase.rpc("importar_pedidos_json", { _pedidos: pedidos.slice(i, i + LOTE) as never });
        // Un corte de conexión (sin código de error de la base) se reintenta; un dato rechazado por la base, no.
        for (let intento = 1; respuesta.error && !respuesta.error.code && intento < REINTENTOS; intento++) {
          await espera(1500 * intento);
          respuesta = await supabase.rpc("importar_pedidos_json", { _pedidos: pedidos.slice(i, i + LOTE) as never });
        }
        const { data, error } = respuesta;
        if (error) {
          const motivo = error.message.includes("permiso") ? "No tienes permiso para cargar pedidos." : `No se pudo cargar el lote ${numero} de ${lotes} (pedidos ${i + 1} a ${Math.min(i + LOTE, pedidos.length)}): ${error.message}`;
          throw new CargaInterrumpida(i ? `${motivo} Los lotes anteriores quedaron guardados; puedes volver a cargar el mismo JSON sin duplicar nada.` : motivo, total);
        }
        const r = data as unknown as Resultado;
        total.total += r.total; total.nuevos += r.nuevos; total.actualizados += r.actualizados; total.sin_cambios += r.sin_cambios; total.sin_chopper += r.sin_chopper; total.reasignados += r.reasignados ?? 0;
        total.lotes = (total.lotes ?? 0) + (r.lotes ?? 0); total.pedidos_en_lote = (total.pedidos_en_lote ?? 0) + (r.pedidos_en_lote ?? 0);
        total.pedidos_con_productos = (total.pedidos_con_productos ?? 0) + (r.pedidos_con_productos ?? 0); total.productos = (total.productos ?? 0) + (r.productos ?? 0);
        for (const [via, n] of Object.entries(r.asignados_por ?? {})) total.asignados_por[via] = (total.asignados_por[via] ?? 0) + n;
        total.codigos_sin_chopper.push(...(r.codigos_sin_chopper ?? []));
        setProgreso({ hechos: numero, total: lotes, guardados: total.total });
      }
      return total;
    },
    onSettled: () => setProgreso(null),
    onSuccess: (r) => {
      // Ya guardado: el reporte previo deja de valer (se vuelve a calcular si cambia el JSON o el mapeo).
      corrida.current++; setReporte(null);
      setResultado(r);
      toast.success(`Carga lista: ${r.nuevos} nuevos, ${r.actualizados} actualizados`);
      qc.invalidateQueries({ queryKey: ["orders"] });
      // Con productos cargados: un aviso por pedido con faltantes y, aparte, los productos que cruzaron el umbral.
      if (r.productos) {
        const codigos = cargables.filter((f) => f.pedido.productos_detalle?.length).map((f) => f.pedido.codigo_pedido);
        avisarFaltantesPedidos(codigos).catch((e: Error) => toast.error(e.message));
        avisarFaltantes()
          .then((a) => { if (a.avisados) toast.warning(`${a.avisados} ${a.avisados === 1 ? "producto no encontrado repetido" : "productos no encontrados repetidos"}: aviso enviado a Slack`); })
          .catch((e: Error) => toast.error(e.message));
      }
    },
    onError: (e: Error) => {
      if (e instanceof CargaInterrumpida && e.parcial.total) { setResultado(e.parcial); qc.invalidateQueries({ queryKey: ["orders"] }); }
      toast.error(e.message, { duration: 15_000 });
    },
  });

  const vincular = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("vincular_pedidos_sin_chopper");
      if (error) throw new Error(error.message);
      return Number(data ?? 0);
    },
    onSuccess: (n) => { toast.success(n ? `${n} pedidos asignados a su chopper` : "No se encontró chopper para los pedidos pendientes"); qc.invalidateQueries({ queryKey: ["orders"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const limpiar = () => { setTexto(""); textoGrande.current = ""; setGrande(null); setRegistros(null); setClaves([]); setMapeo({}); setResultado(null); };

  return (
    <AppLayout titulo="Tiempos" breadcrumbs={["Inicio", "Tiempos"]}>
      <div className="max-w-6xl space-y-5">
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-semibold"><FileJson className="h-4 w-4 text-primary" />Cargar pedidos desde JSON</h2>
              <p className="max-w-3xl text-sm text-muted-foreground">
                Pega el JSON tal como sale del sistema de pedidos (una lista, un objeto con la lista adentro o un pedido por línea). La web reconoce los datos,
                asigna cada pedido a su chopper y guarda los tiempos exactos. Si un pedido ya existe, se actualiza sin duplicarse.
              </p>
            </div>
            {sinChopper.data ? (
              <Button variant="outline" disabled={vincular.isPending} onClick={() => vincular.mutate()} title="Vuelve a buscar el chopper por ID del sistema o cédula">
                <Link2 className="mr-1 h-4 w-4" />{vincular.isPending ? "Buscando…" : `Asignar ${sinChopper.data} pedidos sin chopper`}
              </Button>
            ) : null}
          </div>
          {grande ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed bg-muted/40 p-4 text-sm">
              <FileJson className="h-5 w-5 text-primary" />
              <span className="min-w-0 flex-1"><b>{grande.nombre}</b> · {formatoMB(grande.bytes)}{registros ? ` · ${registros.length.toLocaleString("es-VE")} pedidos` : ""}</span>
              <Button size="sm" variant="ghost" onClick={quitarGrande} disabled={cargar.isPending}><X className="mr-1 h-4 w-4" />Quitar</Button>
            </div>
          ) : (
            <Textarea className="min-h-48 font-mono text-xs" placeholder='[{ "codigo_pedido": "P-1001", "cedula": "12345678", "creado_at": "2026-09-30T14:02:00-04:00", … }]'
              value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="JSON de pedidos" spellCheck={false}
              onPaste={(e) => {
                const pegado = e.clipboardData.getData("text");
                if (pegado.length > TEXTO_GRANDE) { e.preventDefault(); usarGrande(pegado, "JSON pegado", new Blob([pegado]).size); }
              }} />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => analizar()} disabled={!grande && !texto.trim()}><Braces className="mr-1 h-4 w-4" />Analizar JSON</Button>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent">
              <Upload className="size-4" />Subir archivo .json
              <input className="sr-only" type="file" accept=".json,.ndjson,.txt,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void leerArchivo(f); e.target.value = ""; }} />
            </label>
            <Button variant="ghost" onClick={() => { textoGrande.current = ""; setGrande(null); setTexto(EJEMPLO_JSON); analizar(EJEMPLO_JSON); }}>Ver un ejemplo</Button>
            {registros && <Button variant="ghost" onClick={limpiar}><RotateCcw className="mr-1 h-4 w-4" />Empezar de nuevo</Button>}
          </div>
        </Card>

        {registros && (
          <Card className="space-y-4 p-5">
            <div>
              <h2 className="font-semibold">Qué dato del JSON es cada cosa</h2>
              <p className="text-sm text-muted-foreground">Se detectó automáticamente; corrige lo que haga falta. Lo que quede en «No viene» no se toca en pedidos que ya existen.</p>
            </div>
            {[...new Set(CAMPOS.map((c) => c.grupo))].map((grupo) => (
              <div key={grupo} className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{grupo}</p>
                <div className="grid gap-2 md:grid-cols-2">
                  {CAMPOS.filter((c) => c.grupo === grupo).map((c) => {
                    const clave = mapeo[c.campo] ?? null;
                    const info = claves.find((k) => k.clave === clave);
                    return (
                      <div key={c.campo} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] items-center gap-2 rounded-lg border p-2">
                        <Label className="text-sm" title={c.ayuda}>{c.nombre}{c.campo === "codigo_pedido" && <span className="text-state-error"> *</span>}</Label>
                        <div className="min-w-0 space-y-1">
                          <Select value={clave ?? NINGUNO} onValueChange={(v) => setMapeo({ ...mapeo, [c.campo]: v === NINGUNO ? null : v })}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NINGUNO}>No viene</SelectItem>
                              {claves.map((k) => <SelectItem key={k.clave} value={k.clave}>{k.clave}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          {info && <p className="truncate text-[11px] text-muted-foreground" title={info.ejemplos.join(" · ")}>Ej.: {info.ejemplos.join(" · ") || "—"}</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>
        )}

        {registros && (
          <Card className="space-y-4 border-primary/40 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-semibold"><ClipboardCheck className="h-4 w-4 text-primary" />Reporte antes de guardar</h2>
                <p className="max-w-3xl text-sm text-muted-foreground">
                  Lo que pasaría al importar, calculado por la base sin guardar nada. Revisa las advertencias y confirma. Los datos que no vengan en el JSON no borran lo que el pedido ya tenía.
                </p>
              </div>
              <Button size="lg" disabled={!cargables.length || cargar.isPending || !mapeo["codigo_pedido"] || reporte?.estado !== "listo"} onClick={() => cargar.mutate()}>
                <Timer className="mr-1 h-4 w-4" />{cargar.isPending ? "Importando…" : `Confirmar importación (${cargables.length})`}
              </Button>
            </div>
            {!mapeo["codigo_pedido"] ? <p className="text-sm text-state-error">Elige qué dato del JSON es el código del pedido.</p>
              : reporte?.estado === "calculando" ? (
                <div className="space-y-1"><Progress value={(reporte.hechos / Math.max(reporte.total, 1)) * 100} /><p className="text-sm text-muted-foreground">Calculando el reporte… lote {Math.min(reporte.hechos + 1, reporte.total)} de {reporte.total}</p></div>
              ) : reporte?.estado === "error" ? <p className="text-sm text-state-error">{reporte.mensaje}</p>
              : reporte?.estado === "listo" ? (
                <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <Dato titulo="Nuevos" valor={reporte.r.nuevos} />
                  <Dato titulo="Actualizados" valor={reporte.r.actualizados} />
                  <Dato titulo="Sin cambios" valor={reporte.r.sin_cambios} />
                  <Dato titulo="Pendientes (sin entregar ni cancelar)" valor={pendientes} />
                  <Dato titulo="Con advertencias" valor={conAdvertencias} alerta={conAdvertencias > 0} />
                  <Dato titulo="Quedarían sin chopper" valor={reporte.r.sin_chopper} alerta={reporte.r.sin_chopper > 0} />
                  <Dato titulo={`Pedidos en cola del mismo cliente (${reporte.r.lotes ?? 0} ${reporte.r.lotes === 1 ? "lote" : "lotes"})`} valor={reporte.r.pedidos_en_lote ?? 0} />
                  <Dato titulo={`Productos detallados (${reporte.r.pedidos_con_productos ?? 0} pedidos)`} valor={reporte.r.productos ?? 0} />
                </div>
              ) : null}
            {conteo.errores > 0 && <p className="text-sm text-state-error">{conteo.errores} pedidos no se cargan (sin código).</p>}
            {progreso && (
              <div className="space-y-1 rounded-lg border p-3">
                <Progress value={(progreso.hechos / progreso.total) * 100} />
                <p className="text-sm text-muted-foreground">
                  Lote {Math.min(progreso.hechos + 1, progreso.total)} de {progreso.total} · {progreso.guardados.toLocaleString("es-VE")} pedidos procesados · no cierres esta pestaña
                </p>
              </div>
            )}
            {desconocidos.length > 0 && (
              <div className="space-y-2 rounded-lg border border-state-inactivo/40 bg-state-inactivo/5 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{desconocidos.length === 1 ? "1 chopper no está en la flota" : `${desconocidos.length} choppers no están en la flota`} ({desconocidos.reduce((a, c) => a + c.pedidos, 0)} pedidos)</p>
                  <Button size="sm" variant="outline" disabled={crearChoppers.isPending} onClick={() => crearChoppers.mutate()}>
                    <UserPlus className="mr-1 h-4 w-4" />{crearChoppers.isPending ? "Creando…" : `Crear ${desconocidos.length === 1 ? "el chopper" : `los ${desconocidos.length} choppers`} «Por completar»`}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Ni su ID del sistema ni su cédula existen. Créalos «Por completar» para que sus pedidos no queden sin chopper; después completa en Flota su nombre, flota, tipo y vehículo.</p>
                <ul className="grid gap-1 text-sm sm:grid-cols-2">
                  {desconocidos.slice(0, 20).map((c) => <li key={`${c.id_sistema}-${c.cedula}`}>{c.nombre ?? "Sin nombre"} · {[c.id_sistema && `ID ${c.id_sistema}`, c.cedula && `cédula ${c.cedula}`].filter(Boolean).join(" · ")} · <span className="text-muted-foreground">{c.pedidos} pedidos</span></li>)}
                </ul>
                {desconocidos.length > 20 && <p className="text-xs text-muted-foreground">Y {desconocidos.length - 20} más.</p>}
              </div>
            )}
            {conAdvertencias > 0 && (
              <details className="rounded-lg border p-3 text-sm">
                <summary className="cursor-pointer font-semibold">Advertencias por pedido ({conAdvertencias})</summary>
                <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto">
                  {filas.flatMap((f, i) => advertencias[i]?.length ? [<li key={i}><span className="font-mono font-semibold">{f.pedido.codigo_pedido}</span>: <span className="text-state-inactivo">{advertencias[i]!.join(" · ")}</span></li>] : []).slice(0, 300)}
                </ul>
                {conAdvertencias > 300 && <p className="mt-1 text-xs text-muted-foreground">Se muestran 300; en la vista previa, «Con avisos» lista todos.</p>}
              </details>
            )}
          </Card>
        )}

        {registros && (
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Vista previa</h2>
                <p className="text-sm text-muted-foreground">
                  {cargables.length} de {filas.length} pedidos listos para cargar · horas en hora de Caracas
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {([["todos", `Todos (${filas.length})`], ["sin_chopper", `Sin chopper (${conteo.sin_chopper})`], ["avisos", `Con avisos (${conteo.avisos})`], ["errores", `No se cargan (${conteo.errores})`]] as const).map(([v, t]) => (
                <Button key={v} size="sm" variant={filtro === v ? "default" : "outline"} onClick={() => setFiltro(v)}>{t}</Button>
              ))}
            </div>
            {!visibles.length ? <EstadoVacio icono={CheckCircle2} titulo="Nada en esta vista" descripcion="Ningún pedido cumple este filtro." /> : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Pedido</TableHead><TableHead>Chopper</TableHead><TableHead>Comercio</TableHead><TableHead>Creado</TableHead><TableHead>Entregado</TableHead>
                    {ETAPAS.map(([e]) => <TableHead key={e} className="text-right">{e}</TableHead>)}<TableHead className="text-right">Total</TableHead><TableHead>Calificación</TableHead><TableHead>Revisar</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {visibles.slice(0, MAX_VISTA).map(({ f, a, i }) => {
                      const p = f.pedido;
                      const marca = (c: string) => (c === "primera_asignacion_at" ? p.primera_asignacion_at ?? p.asignado_at
                        : c === "inicio_seleccion" ? p.inicio_picking_at ?? p.picking_at : c === "fin_seleccion" ? p.ultimo_producto_at ?? p.checkout_at
                        : p[c as keyof typeof p] as string | null);
                      const reasignado = !!p.reasignaciones || !!(p.primera_asignacion_at && p.asignado_at && p.primera_asignacion_at < p.asignado_at);
                      return (
                        <TableRow key={i} className={f.errores.length ? "bg-state-error/5" : ""}>
                          <TableCell className="font-medium">{p.codigo_pedido || "—"}{p.cancelado && <Badge variant="outline" className="ml-2 border-state-error/30 text-state-error">Cancelado</Badge>}
                            {p.tipo_programacion === "programmed" && <Badge variant="outline" className="ml-2">Programado</Badge>}
                            {reasignado && <Badge variant="outline" className="ml-2" title="Las etapas se miden desde la última asignación">Reasignado</Badge>}
                            {p.estado && <p className="text-xs font-normal text-muted-foreground">{p.estado}</p>}
                            {!!p.productos_detalle?.length && <p className="text-xs font-normal text-muted-foreground">{p.productos_detalle.length} productos{noEncontrados(p.productos_detalle) ? <span className="text-state-error"> · {noEncontrados(p.productos_detalle)} no encontrados</span> : ""}</p>}</TableCell>
                          <TableCell className="text-sm">
                            {a ? <><p>{a.chopper.nombre}</p><p className="text-xs text-muted-foreground">{a.chopper.codigo} · por {a.via.toLowerCase()}</p></>
                              : <span className="text-state-inactivo">Sin chopper{p.cedula_chopper || p.id_chopper_sistema ? ` (${p.id_chopper_sistema ?? p.cedula_chopper})` : ""}</span>}
                          </TableCell>
                          <TableCell className="text-sm">{p.comercio ?? "—"}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(p.creado_at)}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(p.entregado_at)}</TableCell>
                          {ETAPAS.map(([e, de, a2]) => { const m = minutosEntre(marca(de), marca(a2)); return <TableCell key={e} className={`text-right tabular-nums text-sm ${m != null && m < 0 ? "text-state-error" : ""}`}>{m ?? "—"}</TableCell>; })}
                          <TableCell className="text-right font-semibold tabular-nums">{minutosEntre(p.creado_at, p.entregado_at) ?? "—"}</TableCell>
                          <TableCell className="text-sm"><Calificacion valor={p.calificacion_cliente} comentario={p.comentario_cliente} predefinidos={p.comentarios_predefinidos} /></TableCell>
                          <TableCell className="max-w-72 text-xs">
                            {f.errores.map((x) => <p key={x} className="flex gap-1 text-state-error"><XCircle className="h-3.5 w-3.5 shrink-0" />{x}</p>)}
                            {(advertencias[i] ?? f.avisos).map((x) => <p key={x} className="flex gap-1 text-state-inactivo"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{x}</p>)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            {visibles.length > MAX_VISTA && <p className="text-xs text-muted-foreground">Se muestran los primeros {MAX_VISTA} de {visibles.length}; al cargar se guardan todos.</p>}
            <p className="text-xs text-muted-foreground">Tiempos por etapa en minutos. El chopper se busca por ID del sistema, cédula, teléfono y, como último recurso, por nombre (solo si hay un único chopper con ese nombre).</p>
          </Card>
        )}

        {resultado && (
          <Card className="space-y-3 border-state-activo/40 p-5">
            <h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4 text-state-activo" />Carga completada</h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <Dato titulo="Pedidos nuevos" valor={resultado.nuevos} />
              <Dato titulo="Actualizados" valor={resultado.actualizados} />
              <Dato titulo="Sin cambios" valor={resultado.sin_cambios} />
              <Dato titulo="Quedaron sin chopper" valor={resultado.sin_chopper} alerta={resultado.sin_chopper > 0} />
              <Dato titulo={`Pedidos en cola del mismo cliente (${resultado.lotes ?? 0} ${resultado.lotes === 1 ? "lote" : "lotes"})`} valor={resultado.pedidos_en_lote ?? 0} />
              <Dato titulo={`Productos detallados (${resultado.pedidos_con_productos ?? 0} pedidos)`} valor={resultado.productos ?? 0} />
            </div>
            {Object.keys(resultado.asignados_por).length > 0 && (
              <p className="text-sm text-muted-foreground">Asignados por: {Object.entries(resultado.asignados_por).map(([v, n]) => `${v.toLowerCase()} ${n}`).join(" · ")}</p>
            )}
            {resultado.reasignados > 0 && (
              <p className="text-sm text-muted-foreground">{resultado.reasignados} pedidos reasignados: cada etapa cuenta solo para el chopper que la hizo y la espera de asignación llega hasta la primera asignación.</p>
            )}
            {resultado.codigos_sin_chopper.length > 0 && (
              <p className="text-sm text-state-inactivo">
                Sin chopper: {resultado.codigos_sin_chopper.slice(0, 50).join(", ")}{resultado.sin_chopper > 50 ? "…" : ""}. Registra al chopper (o su ID del sistema en su ficha) y pulsa «Asignar pedidos sin chopper».
              </p>
            )}
          </Card>
        )}
      </div>
    </AppLayout>
  );
}

function Dato({ titulo, valor, alerta }: { titulo: string; valor: number; alerta?: boolean }) {
  return <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{titulo}</p><p className={`metric-value text-2xl ${alerta ? "text-state-inactivo" : ""}`}>{valor}</p></div>;
}
