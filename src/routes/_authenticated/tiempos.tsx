import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Braces, CheckCircle2, FileJson, Link2, RotateCcw, Timer, Upload, XCircle } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/tiempos")({
  head: () => ({
    meta: [
      { title: "Tiempos — Choppi Flota" },
      { name: "description", content: "Carga de pedidos y tiempos por etapa desde JSON, asignados a cada chopper." },
      { property: "og:title", content: "Tiempos — Choppi Flota" },
      { property: "og:description", content: "Carga de pedidos y tiempos por etapa desde JSON, asignados a cada chopper." },
    ],
  }),
  component: Tiempos,
});

const NINGUNO = "__ninguno__";
const LOTE = 500;
const MAX_VISTA = 200;
type Resultado = { total: number; nuevos: number; actualizados: number; sin_cambios: number; sin_chopper: number; asignados_por: Record<string, number>; codigos_sin_chopper: string[] };
type FiltroVista = "todos" | "avisos" | "sin_chopper" | "errores";
// Etapas en el mismo orden que el resto de la app (Feedback, Resumen).
const ETAPAS: [string, string, string][] = [
  ["Asignación", "creado_at", "asignado_at"], ["Llegada", "asignado_at", "picking_at"], ["Selección", "picking_at", "checkout_at"],
  ["Caja", "checkout_at", "en_camino_at"], ["Entrega", "en_camino_at", "entregado_at"],
];

function Tiempos() {
  const qc = useQueryClient();
  const { data: choppers } = useChoppers();
  const [texto, setTexto] = useState("");
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [claves, setClaves] = useState<ClaveJson[]>([]);
  const [mapeo, setMapeo] = useState<Mapeo>({});
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [filtro, setFiltro] = useState<FiltroVista>("todos");

  const sinChopper = useQuery({
    queryKey: ["orders", "sin-chopper"],
    queryFn: async () => {
      const { count, error } = await supabase.from("orders").select("id", { count: "exact", head: true }).is("chopper_id", null);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const analizar = (t = texto) => {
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
  const leerArchivo = async (archivo: File) => { const t = await archivo.text(); setTexto(t); analizar(t); };

  const filas: Fila[] = useMemo(() => (registros ? convertir(registros, mapeo) : []), [registros, mapeo]);
  const asignacion = useMemo(() => filas.map((f) => buscarChopper(f.pedido, choppers ?? [])), [filas, choppers]);
  const cargables = filas.filter((f) => !f.errores.length);
  const conteo = {
    avisos: filas.filter((f) => f.avisos.length).length,
    errores: filas.filter((f) => f.errores.length).length,
    sin_chopper: asignacion.filter((a, i) => !a && !filas[i]!.errores.length).length,
  };
  const visibles = filas.map((f, i) => ({ f, a: asignacion[i] ?? null, i })).filter(({ f, a }) =>
    filtro === "todos" || (filtro === "avisos" && f.avisos.length) || (filtro === "errores" && f.errores.length) || (filtro === "sin_chopper" && !a && !f.errores.length));

  const cargar = useMutation({
    mutationFn: async () => {
      if (!mapeo["codigo_pedido"]) throw new Error("Elige qué dato del JSON es el código del pedido.");
      const pedidos = cargables.map((f) => f.pedido);
      if (!pedidos.length) throw new Error("No hay pedidos válidos para cargar.");
      const total: Resultado = { total: 0, nuevos: 0, actualizados: 0, sin_cambios: 0, sin_chopper: 0, asignados_por: {}, codigos_sin_chopper: [] };
      for (let i = 0; i < pedidos.length; i += LOTE) {
        const { data, error } = await supabase.rpc("importar_pedidos_json", { _pedidos: pedidos.slice(i, i + LOTE) as never });
        if (error) throw new Error(error.message.includes("permiso") ? "No tienes permiso para cargar pedidos." : `No se pudo cargar (lote ${i / LOTE + 1}): ${error.message}`);
        const r = data as unknown as Resultado;
        total.total += r.total; total.nuevos += r.nuevos; total.actualizados += r.actualizados; total.sin_cambios += r.sin_cambios; total.sin_chopper += r.sin_chopper;
        for (const [via, n] of Object.entries(r.asignados_por ?? {})) total.asignados_por[via] = (total.asignados_por[via] ?? 0) + n;
        total.codigos_sin_chopper.push(...(r.codigos_sin_chopper ?? []));
      }
      return total;
    },
    onSuccess: (r) => {
      setResultado(r);
      toast.success(`Carga lista: ${r.nuevos} nuevos, ${r.actualizados} actualizados`);
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e: Error) => toast.error(e.message),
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

  const limpiar = () => { setTexto(""); setRegistros(null); setClaves([]); setMapeo({}); setResultado(null); };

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
          <Textarea className="min-h-48 font-mono text-xs" placeholder='[{ "codigo_pedido": "P-1001", "cedula": "12345678", "creado_at": "2026-09-30T14:02:00-04:00", … }]'
            value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="JSON de pedidos" spellCheck={false} />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => analizar()} disabled={!texto.trim()}><Braces className="mr-1 h-4 w-4" />Analizar JSON</Button>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent">
              <Upload className="size-4" />Subir archivo .json
              <input className="sr-only" type="file" accept=".json,.ndjson,.txt,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void leerArchivo(f); e.target.value = ""; }} />
            </label>
            <Button variant="ghost" onClick={() => { setTexto(EJEMPLO_JSON); analizar(EJEMPLO_JSON); }}>Ver un ejemplo</Button>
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
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Vista previa</h2>
                <p className="text-sm text-muted-foreground">
                  {cargables.length} de {filas.length} pedidos listos para cargar · horas en hora de Caracas
                </p>
              </div>
              <Button size="lg" disabled={!cargables.length || cargar.isPending || !mapeo["codigo_pedido"]} onClick={() => cargar.mutate()}>
                <Timer className="mr-1 h-4 w-4" />{cargar.isPending ? "Cargando…" : `Cargar ${cargables.length} pedidos`}
              </Button>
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
                    {ETAPAS.map(([e]) => <TableHead key={e} className="text-right">{e}</TableHead>)}<TableHead className="text-right">Total</TableHead><TableHead>Revisar</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {visibles.slice(0, MAX_VISTA).map(({ f, a, i }) => {
                      const p = f.pedido;
                      const marca = (c: string) => p[c as keyof typeof p] as string | null;
                      return (
                        <TableRow key={i} className={f.errores.length ? "bg-state-error/5" : ""}>
                          <TableCell className="font-medium">{p.codigo_pedido || "—"}{p.cancelado && <Badge variant="outline" className="ml-2 border-state-error/30 text-state-error">Cancelado</Badge>}</TableCell>
                          <TableCell className="text-sm">
                            {a ? <><p>{a.chopper.nombre}</p><p className="text-xs text-muted-foreground">{a.chopper.codigo} · por {a.via.toLowerCase()}</p></>
                              : <span className="text-state-inactivo">Sin chopper{p.cedula_chopper || p.id_chopper_sistema ? ` (${p.id_chopper_sistema ?? p.cedula_chopper})` : ""}</span>}
                          </TableCell>
                          <TableCell className="text-sm">{p.comercio ?? "—"}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(p.creado_at)}</TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{formatFechaHora(p.entregado_at)}</TableCell>
                          {ETAPAS.map(([e, de, a2]) => { const m = minutosEntre(marca(de), marca(a2)); return <TableCell key={e} className={`text-right tabular-nums text-sm ${m != null && m < 0 ? "text-state-error" : ""}`}>{m ?? "—"}</TableCell>; })}
                          <TableCell className="text-right font-semibold tabular-nums">{minutosEntre(p.creado_at, p.entregado_at) ?? "—"}</TableCell>
                          <TableCell className="max-w-72 text-xs">
                            {f.errores.map((x) => <p key={x} className="flex gap-1 text-state-error"><XCircle className="h-3.5 w-3.5 shrink-0" />{x}</p>)}
                            {f.avisos.map((x) => <p key={x} className="flex gap-1 text-state-inactivo"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{x}</p>)}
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
            </div>
            {Object.keys(resultado.asignados_por).length > 0 && (
              <p className="text-sm text-muted-foreground">Asignados por: {Object.entries(resultado.asignados_por).map(([v, n]) => `${v.toLowerCase()} ${n}`).join(" · ")}</p>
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
