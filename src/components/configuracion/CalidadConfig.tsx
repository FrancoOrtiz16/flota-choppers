import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { CLASES_REGULAR, GRAVEDADES, NIVELES_FIJO, VENTANAS, useEscalones, useTiposIncidencia, type Escalon, type TipoIncidencia } from "@/lib/incidencias";
import type { Database } from "@/integrations/supabase/types";
import { useMotivosPedido, useTemasComentario } from "@/lib/calidad";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const lista = (t: string) => t.split(",").map((x) => x.trim()).filter(Boolean);
const error = (m: string) => (m.includes("row-level security") ? "Solo Administración puede editar los catálogos." : m.includes("consecuencias_incidencia_escalon") ? "Ya hay un escalón con esa vez en esta escalera." : m.includes("duplicate key") ? "Ya existe con ese nombre." : m.includes("foreign key") ? "Está en uso: desactívalo en lugar de borrarlo." : "No se pudo guardar.");

// Guardar una fila de cualquier catálogo y refrescarlo.
function useGuardar(tabla: "tipos_incidencia" | "consecuencias_incidencia" | "motivos_pedido" | "temas_comentario", clave: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, fila, borrar }: { id?: string | undefined; fila?: Record<string, unknown>; borrar?: boolean }) => {
      const q = supabase.from(tabla);
      const { error: e } = borrar ? await q.delete().eq("id", id!) : id ? await q.update(fila as never).eq("id", id) : await q.insert(fila as never);
      if (e) throw new Error(error(e.message));
    },
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: [clave] }); toast.success(v.borrar ? "Eliminado" : "Guardado"); },
    onError: (e: Error) => toast.error(e.message),
  });
}

type Guardar = ReturnType<typeof useGuardar>;
type TemaComentario = Database["public"]["Tables"]["temas_comentario"]["Row"];

function Seccion({ titulo, ayuda, children }: { titulo: string; ayuda: string; children: ReactNode }) {
  return <section className="space-y-3 rounded-xl border bg-card shadow-card p-5"><div><h3 className="text-lg font-bold">{titulo}</h3><p className="text-sm text-muted-foreground">{ayuda}</p></div>{children}</section>;
}

// Configuración → Calidad: tipos de incidencia, escaleras de consecuencias (Fijos — Anexo G y Regulares — Anexo B),
// motivos, temas y palabras de alerta.
export function CalidadConfig() {
  const { esAdmin } = useAuth();
  return (
    <div className="space-y-5">
      <div><h2 className="text-xl font-bold">Calidad del servicio</h2><p className="text-sm text-muted-foreground">Catálogos de incidencias (Anexo G), motivos de reasignación y cancelación, temas de los comentarios y palabras que abren un caso de calificación baja.{!esAdmin && " Solo Administración puede editarlos."}</p></div>
      <TiposIncidencia editable={esAdmin} />
      <EscaleraFijos editable={esAdmin} />
      <EscaleraRegulares editable={esAdmin} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Motivos tipo="reasignacion" titulo="Motivos de reasignación" editable={esAdmin} />
        <Motivos tipo="cancelacion" titulo="Motivos de cancelación (catálogo propio)" editable={esAdmin} />
      </div>
      <Temas editable={esAdmin} />
      <PalabrasAlerta editable={esAdmin} />
    </div>
  );
}

function TiposIncidencia({ editable }: { editable: boolean }) {
  const { data } = useTiposIncidencia();
  const guardar = useGuardar("tipos_incidencia", "tipos_incidencia");
  return (
    <Seccion titulo="Tipos de incidencia" ayuda="Las disciplinarias son faltas: llevan consecuencia según la escalera de su régimen. Las demás (accidente, salud, eventos no imputables…) son sucesos. «Fijos» y «Regulares» dicen a qué régimen pertenece el tipo y en qué parte de su escalera está; sin ninguno, se ofrece a todos sin escalera. La ventana es el periodo en que se cuentan las del mismo tipo. Un tipo en uso no se borra: se desactiva.">
      <div className="overflow-x-auto"><table className="w-full min-w-[1280px] text-left text-sm"><thead className="bg-muted"><tr>{["Código", "Nombre", "Descripción", "Disciplinaria", "Fijos", "Regulares", "Ventana", "Gravedad", "Activo", ""].map((c, i) => <th key={i} className="p-2">{c}</th>)}</tr></thead>
        <tbody>{(data ?? []).map((t) => <TipoFila key={`${t.id}-${t.updated_at}`} t={t} editable={editable} guardar={guardar} />)}{editable && <TipoFila key={`nuevo-${data?.length}`} editable guardar={guardar} />}</tbody></table></div>
    </Seccion>
  );
}
function TipoFila({ t, editable, guardar }: { t?: TipoIncidencia; editable: boolean; guardar: Guardar }) {
  const desde = (x?: TipoIncidencia) => ({ codigo: x?.codigo ?? "", nombre: x?.nombre ?? "", descripcion: x?.descripcion ?? "", disciplinaria: x?.disciplinaria ?? true, nivel_fijo: x?.nivel_fijo ?? null, clase_regular: x?.clase_regular ?? null, ventana: x?.ventana ?? "30 días", gravedad: x?.gravedad ?? "Leve", activo: x?.activo ?? true });
  const [v, setV] = useState(desde(t));
  const cambiado = !t || JSON.stringify(v) !== JSON.stringify(desde(t));
  return (
    <tr className="border-t align-top">
      <td className="w-20 p-2"><Input aria-label="Código del tipo" value={v.codigo} maxLength={10} placeholder="C1" disabled={!editable} onChange={(e) => setV({ ...v, codigo: e.target.value })} /></td>
      <td className="p-2"><Input aria-label="Nombre del tipo" value={v.nombre} placeholder="Nuevo tipo" disabled={!editable} onChange={(e) => setV({ ...v, nombre: e.target.value })} /></td>
      <td className="p-2"><Input aria-label="Descripción del tipo" value={v.descripcion} disabled={!editable} onChange={(e) => setV({ ...v, descripcion: e.target.value })} /></td>
      <td className="p-2 text-center"><Checkbox aria-label="Disciplinaria" checked={v.disciplinaria} disabled={!editable} onCheckedChange={(c) => setV({ ...v, disciplinaria: c === true })} /></td>
      <td className="p-2"><Select value={v.nivel_fijo ?? NINGUNO} onValueChange={(x) => setV({ ...v, nivel_fijo: x === NINGUNO ? null : x })} disabled={!editable}><SelectTrigger className="w-48" aria-label="Nivel en Fijos"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NINGUNO}>No aplica</SelectItem>{NIVELES_FIJO.map((n) => <SelectItem key={n.valor} value={n.valor}>{n.etiqueta}</SelectItem>)}</SelectContent></Select></td>
      <td className="p-2"><Select value={v.clase_regular ?? NINGUNO} onValueChange={(x) => setV({ ...v, clase_regular: x === NINGUNO ? null : x })} disabled={!editable}><SelectTrigger className="w-36" aria-label="Clase en Regulares"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NINGUNO}>No aplica</SelectItem>{CLASES_REGULAR.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></td>
      <td className="p-2"><Select value={v.ventana} onValueChange={(x) => setV({ ...v, ventana: x })} disabled={!editable}><SelectTrigger className="w-28" aria-label="Ventana"><SelectValue /></SelectTrigger><SelectContent>{VENTANAS.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent></Select></td>
      <td className="p-2"><Select value={v.gravedad} onValueChange={(g) => setV({ ...v, gravedad: g })} disabled={!editable}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger><SelectContent>{GRAVEDADES.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select></td>
      <td className="p-2"><Switch aria-label="Activo" checked={v.activo} disabled={!editable} onCheckedChange={(a) => setV({ ...v, activo: a })} /></td>
      <td className="p-2 text-right">{editable && <Button size="sm" variant={t ? "outline" : "default"} disabled={!cambiado || !v.nombre.trim() || guardar.isPending} onClick={() => guardar.mutate({ id: t?.id, fila: { ...v, codigo: v.codigo.trim(), nombre: v.nombre.trim(), descripcion: v.descripcion.trim() } })}>{t ? "Guardar" : <><Plus className="mr-1 h-4 w-4" />Agregar</>}</Button>}</td>
    </tr>
  );
}

const NINGUNO = "__no";

// Una escalera: los escalones de un tipo o de un contador mensual. Más allá del último se repite el último; los huecos
// (p. ej. 1.ª, 4.ª, 7.ª) repiten el escalón anterior.
function Escalera({ titulo, detalle, regimen, tipo, contador, filas, editable, guardar }: {
  titulo: ReactNode; detalle?: ReactNode; regimen: "Fijo" | "Regular"; tipo?: string; contador?: "Crítica" | "Operativa";
  filas: Escalon[]; editable: boolean; guardar: Guardar;
}) {
  const siguiente = Math.max(0, ...filas.map((f) => f.ocurrencia)) + 1;
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div><p className="font-semibold leading-tight">{titulo}</p>{detalle && <p className="text-xs text-muted-foreground">{detalle}</p>}</div>
      {filas.length === 0 && <p className="text-sm text-muted-foreground">Sin escalones: no se sugiere consecuencia.</p>}
      {filas.map((e) => <EscalonFila key={`${e.id}-${e.updated_at}`} e={e} regimen={regimen} editable={editable} guardar={guardar} />)}
      {editable && siguiente <= 10 && <EscalonFila key={`nuevo-${siguiente}-${filas.length}`} nuevo={{ regimen, tipo: tipo ?? null, contador: contador ?? null, ocurrencia: siguiente }} regimen={regimen} editable guardar={guardar} />}
    </div>
  );
}

type Valores = { ocurrencia: number; consecuencia: string; cargo_usd: number; descuento_pct: number; debito_mercancia: boolean; suspension: boolean; alerta: string };
function EscalonFila({ e, nuevo, regimen, editable, guardar }: {
  e?: Escalon; nuevo?: { regimen: string; tipo: string | null; contador: string | null; ocurrencia: number };
  regimen: "Fijo" | "Regular"; editable: boolean; guardar: Guardar;
}) {
  const desde = (x?: Escalon): Valores => ({ ocurrencia: x?.ocurrencia ?? nuevo?.ocurrencia ?? 1, consecuencia: x?.consecuencia ?? "", cargo_usd: Number(x?.cargo_usd ?? 0), descuento_pct: Number(x?.descuento_pct ?? 0), debito_mercancia: x?.debito_mercancia ?? false, suspension: x?.suspension ?? false, alerta: x?.alerta ?? "" });
  const [v, setV] = useState<Valores>(desde(e));
  const cambiado = JSON.stringify(v) !== JSON.stringify(desde(e));
  const valido = v.consecuencia.trim().length >= 2 && v.ocurrencia >= 1 && v.ocurrencia <= 10;
  const fila = { ...v, consecuencia: v.consecuencia.trim(), alerta: v.alerta.trim() };
  return (
    <div className={`grid gap-2 rounded-md p-2 ${e ? "bg-muted/40" : "border border-dashed"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Vez" type="number" min={1} max={10} className="w-16" value={v.ocurrencia} disabled={!editable} onChange={(x) => setV({ ...v, ocurrencia: Number(x.target.value) })} />
        <span className="text-sm text-muted-foreground">.ª</span>
        <Input aria-label="Consecuencia" className="min-w-48 flex-1" placeholder={e ? "" : "Agregar escalón"} maxLength={200} value={v.consecuencia} disabled={!editable} onChange={(x) => setV({ ...v, consecuencia: x.target.value })} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-1">USD <Input aria-label="Cargo en USD" type="number" min={0} step="0.5" className="h-8 w-20" value={v.cargo_usd} disabled={!editable} onChange={(x) => setV({ ...v, cargo_usd: Number(x.target.value) })} /></label>
        {regimen === "Regular" && <label className="flex items-center gap-1">% del día <Input aria-label="Descuento en %" type="number" min={0} max={100} className="h-8 w-20" value={v.descuento_pct} disabled={!editable} onChange={(x) => setV({ ...v, descuento_pct: Number(x.target.value) })} /></label>}
        <label className="flex items-center gap-1.5"><Checkbox checked={v.suspension} disabled={!editable} onCheckedChange={(c) => setV({ ...v, suspension: c === true })} />Suspende</label>
        {regimen === "Fijo" && <label className="flex items-center gap-1.5"><Checkbox checked={v.debito_mercancia} disabled={!editable} onCheckedChange={(c) => setV({ ...v, debito_mercancia: c === true })} />Débito de mercancía</label>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Alerta del escalón" className="h-8 min-w-48 flex-1 text-sm" placeholder="Alerta al aplicarlo (opcional)" maxLength={200} value={v.alerta} disabled={!editable} onChange={(x) => setV({ ...v, alerta: x.target.value })} />
        {editable && (e
          ? <><Button size="sm" variant="outline" disabled={!cambiado || !valido || guardar.isPending} onClick={() => guardar.mutate({ id: e.id, fila })}>Guardar</Button><Button size="icon" variant="ghost" aria-label="Quitar escalón" onClick={() => guardar.mutate({ id: e.id, borrar: true })}><Trash2 className="h-4 w-4" /></Button></>
          : <Button size="sm" variant="outline" disabled={!valido || guardar.isPending} onClick={() => guardar.mutate({ fila: { ...fila, regimen: nuevo!.regimen, tipo: nuevo!.tipo, contador: nuevo!.contador } })}><Plus className="mr-1 h-4 w-4" />Agregar</Button>)}
      </div>
    </div>
  );
}

const nombreTipo = (t: TipoIncidencia) => <>{t.codigo && <span className="mr-1 text-muted-foreground">{t.codigo}</span>}{t.nombre}{!t.activo && <span className="ml-1 text-xs font-normal text-muted-foreground">(inactivo)</span>}</>;
const ventanaTexto = (v: string) => (v === "Mes" ? "Se cuentan las del mismo tipo del mes calendario." : `Se cuentan las del mismo tipo de los últimos ${v}.`);
function Chips({ tipos }: { tipos: TipoIncidencia[] }) {
  return <div className="flex flex-wrap gap-1.5">{tipos.map((t) => <span key={t.id} className="rounded-full border bg-muted/50 px-2 py-0.5 text-xs">{nombreTipo(t)}</span>)}</div>;
}
function Nota({ children }: { children: ReactNode }) {
  return <p className="flex items-start gap-1.5 text-sm text-muted-foreground"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{children}</span></p>;
}

function useAjustesIncidencias() {
  return useQuery({ queryKey: ["ajustes_operacion", "incidencias"], queryFn: async () => { const { data, error: e } = await supabase.from("ajustes_operacion").select("tope_cargos_fijo_usd, pausa_nivel2_mes, suspensiones_terminacion").maybeSingle(); if (e) throw e; return data; } });
}

// Fijos — Anexo G: escalera por tipo, reglas generales del régimen.
function EscaleraFijos({ editable }: { editable: boolean }) {
  const { data: tipos } = useTiposIncidencia();
  const { data: escalones } = useEscalones();
  const guardar = useGuardar("consecuencias_incidencia", "consecuencias_incidencia");
  const de = (t: TipoIncidencia) => (escalones ?? []).filter((e) => e.regimen === "Fijo" && e.tipo === t.nombre);
  return (
    <Seccion titulo="Fijos — Anexo G" ayuda="Escalera POR TIPO: la n.ª incidencia del mismo tipo del chopper en la ventana del tipo (30 días móviles salvo que se indique otra) recibe el escalón n; si hay más incidencias que escalones, se repite el último. Solo cuentan las registradas mientras el chopper era Fijo.">
      <ReglasFijos editable={editable} />
      {NIVELES_FIJO.map((n) => {
        const lista = (tipos ?? []).filter((t) => t.nivel_fijo === n.valor);
        if (!lista.length) return null;
        return (
          <div key={n.valor} className="space-y-2">
            <h4 className="font-semibold">{n.etiqueta}{n.valor === "Grave" && <span className="font-normal text-muted-foreground"> · sin escalera, fuera del tope y sin escudo</span>}</h4>
            <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
              {lista.map((t) => <Escalera key={t.id} titulo={nombreTipo(t)} detalle={n.valor === "Grave" ? undefined : ventanaTexto(t.ventana)} regimen="Fijo" tipo={t.nombre} filas={de(t)} editable={editable} guardar={guardar} />)}
            </div>
          </div>
        );
      })}
    </Seccion>
  );
}

function ReglasFijos({ editable }: { editable: boolean }) {
  const qc = useQueryClient();
  const { data } = useAjustesIncidencias();
  const [v, setV] = useState({ tope_cargos_fijo_usd: 45, pausa_nivel2_mes: 4, suspensiones_terminacion: 2 });
  useEffect(() => { if (data) setV({ tope_cargos_fijo_usd: Number(data.tope_cargos_fijo_usd), pausa_nivel2_mes: data.pausa_nivel2_mes, suspensiones_terminacion: data.suspensiones_terminacion }); }, [data]);
  const guardarAj = useMutation({
    mutationFn: async () => { const { error: e } = await supabase.from("ajustes_operacion").update(v).eq("id", true); if (e) throw new Error(error(e.message)); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ajustes_operacion"] }); toast.success("Reglas guardadas"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const cambiado = !!data && (v.tope_cargos_fijo_usd !== Number(data.tope_cargos_fijo_usd) || v.pausa_nivel2_mes !== data.pausa_nivel2_mes || v.suspensiones_terminacion !== data.suspensiones_terminacion);
  const num = (k: keyof typeof v, etiqueta: ReactNode, props: { min: number; max?: number; step?: string }) => (
    <label className="flex flex-wrap items-center gap-2 text-sm"><Input type="number" className="h-8 w-20" {...props} value={v[k]} disabled={!editable} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} />{etiqueta}</label>
  );
  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <p className="font-semibold">Reglas generales</p>
      {num("tope_cargos_fijo_usd", <>USD de tope mensual: la suma de cargos en USD de nivel 1 y 2 del mes calendario no lo pasa; el exceso no se cobra y se alerta. No incluye débitos de mercancía ni faltas graves.</>, { min: 0, step: "0.5" })}
      {num("pausa_nivel2_mes", <>incidencias de nivel 2 en el mes calendario → alerta «Pausa de cuenta 24h + pérdida de prioridad».</>, { min: 1, max: 31 })}
      {num("suspensiones_terminacion", <>suspensiones en 90 días → alerta «Terminación con causa» (también en Regulares, cada régimen por separado).</>, { min: 1, max: 10 })}
      <Nota>Escudo G.6: si la incidencia se marca «Reportó a tiempo con evidencia», no lleva consecuencia económica (USD ni débito); la falta sí cuenta en la escalera. No aplica a faltas graves.</Nota>
      {editable && <Button size="sm" variant="outline" disabled={!cambiado || guardarAj.isPending} onClick={() => guardarAj.mutate()}>Guardar reglas</Button>}
    </div>
  );
}

// Regulares — Anexo B: contadores mensuales de críticas y operativas; C7; Manual del Regular; eventos.
function EscaleraRegulares({ editable }: { editable: boolean }) {
  const { data: tipos } = useTiposIncidencia();
  const { data: escalones } = useEscalones();
  const guardar = useGuardar("consecuencias_incidencia", "consecuencias_incidencia");
  const clase = (c: string) => (tipos ?? []).filter((t) => t.clase_regular === c);
  const delContador = (c: string) => (escalones ?? []).filter((e) => e.regimen === "Regular" && e.contador === c);
  const delTipo = (t: TipoIncidencia) => (escalones ?? []).filter((e) => e.regimen === "Regular" && e.tipo === t.nombre);
  return (
    <Seccion titulo="Regulares — Anexo B" ayuda="NO es por tipo: cada falta del catálogo es CRÍTICA u OPERATIVA y se cuentan todas las del mismo nivel del chopper en el MES CALENDARIO (el contador se reinicia el día 1). Críticas y operativas son contadores separados. Solo cuentan las registradas mientras el chopper era Regular.">
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <Escalera titulo="Críticas del mes" detalle={<Chips tipos={clase("Crítica")} />} regimen="Regular" contador="Crítica" filas={delContador("Crítica")} editable={editable} guardar={guardar} />
          <Nota>Si las 2 últimas críticas son del mismo tipo y seguidas → alerta «Rescisión según Anexo B — requiere confirmación de Franco» (no se aplica sola).</Nota>
        </div>
        <div className="space-y-2">
          <Escalera titulo="Operativas del mes" detalle={<Chips tipos={clase("Operativa")} />} regimen="Regular" contador="Operativa" filas={delContador("Operativa")} editable={editable} guardar={guardar} />
          <Nota>La misma falta operativa 3 meses seguidos → alerta «Auditoría presencial y revisión de continuidad».</Nota>
        </div>
      </div>
      {[
        { c: "Terminación", titulo: "Terminación inmediata (sin acumulación)" },
        { c: "Manual", titulo: "Manual del Regular (fuera del catálogo del Anexo B, por tipo)" },
      ].map(({ c, titulo }) => clase(c).length > 0 && (
        <div key={c} className="space-y-2">
          <h4 className="font-semibold">{titulo}</h4>
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {clase(c).map((t) => <Escalera key={t.id} titulo={nombreTipo(t)} detalle={c === "Manual" ? ventanaTexto(t.ventana) : undefined} regimen="Regular" tipo={t.nombre} filas={delTipo(t)} editable={editable} guardar={guardar} />)}
          </div>
        </div>
      ))}
      <div className="space-y-2 rounded-lg border p-3">
        <p className="font-semibold">Eventos no imputables</p>
        <Chips tipos={clase("Evento")} />
        <p className="text-sm text-muted-foreground">Se registran sin consecuencia y no cuentan en ningún contador, siempre que el chopper los haya reportado en máx. 10 minutos con soporte visual («Reportó a tiempo con evidencia»); si no, se alerta para revisar.</p>
      </div>
      <Nota>2 suspensiones en 90 días → alerta «Terminación con causa» (umbral en las reglas generales de Fijos; cada régimen cuenta las suyas).</Nota>
    </Seccion>
  );
}

function Motivos({ tipo, titulo, editable }: { tipo: "reasignacion" | "cancelacion"; titulo: string; editable: boolean }) {
  const { data } = useMotivosPedido();
  const guardar = useGuardar("motivos_pedido", "motivos_pedido");
  const [nuevo, setNuevo] = useState("");
  return (
    <Seccion titulo={titulo} ayuda={tipo === "reasignacion" ? "Se eligen en «Editar pedido» de un pedido reasignado." : "Complementan el motivo que trae el sistema de pedidos."}>
      <ul className="divide-y rounded-lg border">
        {(data ?? []).filter((m) => m.tipo === tipo).map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2 p-2 text-sm">
            <span className={m.activo ? "" : "text-muted-foreground line-through"}>{m.nombre}</span>
            <Switch aria-label={`${m.nombre} activo`} checked={m.activo} disabled={!editable} onCheckedChange={(a) => guardar.mutate({ id: m.id, fila: { activo: a } })} />
          </li>
        ))}
      </ul>
      {editable && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (nuevo.trim()) { guardar.mutate({ fila: { tipo, nombre: nuevo.trim(), orden: 50 } }); setNuevo(""); } }}><Input aria-label="Nuevo motivo" placeholder="Nuevo motivo" maxLength={80} value={nuevo} onChange={(e) => setNuevo(e.target.value)} /><Button type="submit" variant="outline"><Plus className="mr-1 h-4 w-4" />Agregar</Button></form>}
    </Seccion>
  );
}

function Temas({ editable }: { editable: boolean }) {
  const { data } = useTemasComentario();
  const guardar = useGuardar("temas_comentario", "temas_comentario");
  return (
    <Seccion titulo="Temas de los comentarios" ayuda="Un comentario recibe cada tema cuyas palabras contiene (sin importar tildes ni mayúsculas); si no coincide ninguno, «Otro». Se pueden corregir en «Editar pedido». Separa las palabras con comas.">
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><tbody>{(data ?? []).map((t) => <TemaFila key={`${t.id}-${t.updated_at}`} t={t} editable={editable} guardar={guardar} />)}{editable && <TemaFila key={`nuevo-${data?.length}`} editable guardar={guardar} />}</tbody></table></div>
    </Seccion>
  );
}
function TemaFila({ t, editable, guardar }: { t?: TemaComentario; editable: boolean; guardar: Guardar }) {
  const [tema, setTema] = useState(t?.tema ?? "");
  const [palabras, setPalabras] = useState((t?.palabras ?? []).join(", "));
  const cambiado = !t || tema !== t.tema || palabras !== t.palabras.join(", ");
  return (
    <tr className="border-t align-top">
      <td className="w-48 p-2"><Input aria-label="Tema" value={tema} placeholder="Nuevo tema" disabled={!editable} onChange={(e) => setTema(e.target.value)} /></td>
      <td className="p-2"><Input aria-label={`Palabras de ${tema}`} value={palabras} placeholder="palabra, otra palabra" disabled={!editable} onChange={(e) => setPalabras(e.target.value)} /></td>
      <td className="whitespace-nowrap p-2 text-right">{editable && <>
        <Button size="sm" variant={t ? "outline" : "default"} disabled={!cambiado || !tema.trim() || guardar.isPending} onClick={() => guardar.mutate({ id: t?.id, fila: { tema: tema.trim(), palabras: lista(palabras) } })}>{t ? "Guardar" : "Agregar"}</Button>
        {t && <Button size="icon" variant="ghost" aria-label={`Quitar ${t.tema}`} onClick={() => guardar.mutate({ id: t.id, borrar: true })}><Trash2 className="h-4 w-4" /></Button>}
      </>}</td>
    </tr>
  );
}

function PalabrasAlerta({ editable }: { editable: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["ajustes_operacion", "palabras"], queryFn: async () => { const { data, error: e } = await supabase.from("ajustes_operacion").select("palabras_alerta").maybeSingle(); if (e) throw e; return data?.palabras_alerta ?? []; } });
  const [texto, setTexto] = useState("");
  useEffect(() => setTexto((data ?? []).join(", ")), [data]);
  const guardar = useMutation({
    mutationFn: async () => { const { error: e } = await supabase.from("ajustes_operacion").update({ palabras_alerta: lista(texto) }).eq("id", true); if (e) throw new Error(error(e.message)); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ajustes_operacion"] }); toast.success("Palabras guardadas"); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Seccion titulo="Palabras que abren un caso" ayuda="Además de la calificación de 3 o menos, un comentario con alguna de estas palabras o frases abre un caso de calificación baja. Cuentan como palabra completa: «mal» no coincide con «normal». Separa con comas.">
      <div className="flex flex-wrap gap-2"><Input aria-label="Palabras de alerta" className="min-w-64 flex-1" value={texto} disabled={!editable} onChange={(e) => setTexto(e.target.value)} />{editable && <Button variant="outline" disabled={guardar.isPending || texto === (data ?? []).join(", ")} onClick={() => guardar.mutate()}>Guardar</Button>}</div>
    </Seccion>
  );
}
