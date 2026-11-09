import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { GRAVEDADES, useTiposIncidencia, type TipoIncidencia } from "@/lib/incidencias";
import type { Database } from "@/integrations/supabase/types";
import { useMotivosPedido, useTemasComentario } from "@/lib/calidad";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const lista = (t: string) => t.split(",").map((x) => x.trim()).filter(Boolean);
const error = (m: string) => (m.includes("row-level security") ? "Solo Administración puede editar los catálogos." : m.includes("duplicate key") ? "Ya existe con ese nombre." : m.includes("foreign key") ? "Está en uso: desactívalo en lugar de borrarlo." : "No se pudo guardar.");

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
  return <section className="space-y-3 rounded-xl border bg-card p-5"><div><h3 className="text-lg font-bold">{titulo}</h3><p className="text-sm text-muted-foreground">{ayuda}</p></div>{children}</section>;
}

// Configuración → Calidad: tipos de incidencia, escalera de consecuencias, motivos, temas y palabras de alerta.
export function CalidadConfig() {
  const { esAdmin } = useAuth();
  return (
    <div className="space-y-5">
      <div><h2 className="text-xl font-bold">Calidad del servicio</h2><p className="text-sm text-muted-foreground">Catálogos de incidencias (Anexo G), motivos de reasignación y cancelación, temas de los comentarios y palabras que abren un caso de calificación baja.{!esAdmin && " Solo Administración puede editarlos."}</p></div>
      <TiposIncidencia editable={esAdmin} />
      <Consecuencias editable={esAdmin} />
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
    <Seccion titulo="Tipos de incidencia" ayuda="Las disciplinarias son faltas del Anexo G: llevan consecuencia según la escalera. Las demás (accidente, salud…) son sucesos. La gravedad es la que se propone al elegir el tipo. Un tipo en uso no se borra: se desactiva.">
      <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-muted"><tr>{["Nombre", "Descripción", "Disciplinaria", "Gravedad", "Activo", ""].map((c, i) => <th key={i} className="p-2">{c}</th>)}</tr></thead>
        <tbody>{(data ?? []).map((t) => <TipoFila key={`${t.id}-${t.updated_at}`} t={t} editable={editable} guardar={guardar} />)}{editable && <TipoFila key={`nuevo-${data?.length}`} editable guardar={guardar} />}</tbody></table></div>
    </Seccion>
  );
}
function TipoFila({ t, editable, guardar }: { t?: TipoIncidencia; editable: boolean; guardar: Guardar }) {
  const [v, setV] = useState({ nombre: t?.nombre ?? "", descripcion: t?.descripcion ?? "", disciplinaria: t?.disciplinaria ?? true, gravedad: t?.gravedad ?? "Leve", activo: t?.activo ?? true });
  const cambiado = !t || JSON.stringify(v) !== JSON.stringify({ nombre: t.nombre, descripcion: t.descripcion, disciplinaria: t.disciplinaria, gravedad: t.gravedad, activo: t.activo });
  return (
    <tr className="border-t align-top">
      <td className="p-2"><Input aria-label="Nombre del tipo" value={v.nombre} placeholder="Nuevo tipo" disabled={!editable} onChange={(e) => setV({ ...v, nombre: e.target.value })} /></td>
      <td className="p-2"><Input aria-label="Descripción del tipo" value={v.descripcion} disabled={!editable} onChange={(e) => setV({ ...v, descripcion: e.target.value })} /></td>
      <td className="p-2 text-center"><Checkbox aria-label="Disciplinaria" checked={v.disciplinaria} disabled={!editable} onCheckedChange={(c) => setV({ ...v, disciplinaria: c === true })} /></td>
      <td className="p-2"><Select value={v.gravedad} onValueChange={(g) => setV({ ...v, gravedad: g })} disabled={!editable}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger><SelectContent>{GRAVEDADES.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select></td>
      <td className="p-2"><Switch aria-label="Activo" checked={v.activo} disabled={!editable} onCheckedChange={(a) => setV({ ...v, activo: a })} /></td>
      <td className="p-2 text-right">{editable && <Button size="sm" variant={t ? "outline" : "default"} disabled={!cambiado || !v.nombre.trim() || guardar.isPending} onClick={() => guardar.mutate({ id: t?.id, fila: { ...v, nombre: v.nombre.trim(), descripcion: v.descripcion.trim() } })}>{t ? "Guardar" : <><Plus className="mr-1 h-4 w-4" />Agregar</>}</Button>}</td>
    </tr>
  );
}

function Consecuencias({ editable }: { editable: boolean }) {
  const { data } = useQuery({ queryKey: ["consecuencias_incidencia"], queryFn: async () => { const { data, error: e } = await supabase.from("consecuencias_incidencia").select("*").order("ocurrencia"); if (e) throw e; return data; } });
  const guardar = useGuardar("consecuencias_incidencia", "consecuencias_incidencia");
  const [nuevo, setNuevo] = useState<Record<string, string>>({});
  return (
    <Seccion titulo="Consecuencias escalonadas" ayuda="La n.ª falta disciplinaria de una gravedad en 90 días recibe la consecuencia de ese escalón; si hay más faltas que escalones, se repite el último. Se sugiere al registrar y se puede cambiar.">
      <div className="grid gap-4 lg:grid-cols-3">
        {GRAVEDADES.map((g) => {
          const filas = (data ?? []).filter((c) => c.gravedad === g);
          const siguiente = Math.max(0, ...filas.map((f) => f.ocurrencia)) + 1;
          return (
            <div key={g} className="space-y-2 rounded-lg border p-3">
              <p className="font-semibold">{g}</p>
              {filas.map((c) => <EscalonEditable key={`${c.id}-${c.updated_at}`} n={c.ocurrencia} valor={c.consecuencia} editable={editable} onGuardar={(t) => guardar.mutate({ id: c.id, fila: { consecuencia: t } })} onBorrar={() => guardar.mutate({ id: c.id, borrar: true })} />)}
              {editable && siguiente <= 10 && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (nuevo[g]?.trim()) { guardar.mutate({ fila: { gravedad: g, ocurrencia: siguiente, consecuencia: nuevo[g]!.trim() } }); setNuevo({ ...nuevo, [g]: "" }); } }}>
                  <span className="pt-2 text-sm text-muted-foreground">{siguiente}.ª</span>
                  <Input aria-label={`Consecuencia ${siguiente}.ª ${g}`} placeholder="Agregar escalón" value={nuevo[g] ?? ""} onChange={(e) => setNuevo({ ...nuevo, [g]: e.target.value })} />
                  <Button size="icon" variant="outline" type="submit" aria-label="Agregar"><Plus className="h-4 w-4" /></Button>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </Seccion>
  );
}
function EscalonEditable({ n, valor, editable, onGuardar, onBorrar }: { n: number; valor: string; editable: boolean; onGuardar: (t: string) => void; onBorrar: () => void }) {
  const [t, setT] = useState(valor);
  return (
    <div className="flex gap-2">
      <span className="pt-2 text-sm text-muted-foreground">{n}.ª</span>
      <Input aria-label={`Consecuencia ${n}.ª`} value={t} disabled={!editable} onChange={(e) => setT(e.target.value)} />
      {editable && <><Button size="sm" variant="outline" disabled={t === valor || !t.trim()} onClick={() => onGuardar(t.trim())}>Guardar</Button><Button size="icon" variant="ghost" aria-label="Quitar escalón" onClick={onBorrar}><Trash2 className="h-4 w-4" /></Button></>}
    </div>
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
