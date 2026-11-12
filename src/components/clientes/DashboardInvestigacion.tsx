import { Lightbulb, MessageCircleQuestion, Send, Target, Users } from "lucide-react";
import { FALTANTES, MOTIVOS, useResumenInvestigacion } from "@/lib/investigacion-clientes";
import { EstadoVacio } from "@/components/EstadoVacio";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const pct = (v: number | null | undefined) => (v == null ? "—" : `${Number(v).toLocaleString("es-VE", { maximumFractionDigits: 1 })}%`);
const num = (v: number | null | undefined) => (v ?? 0).toLocaleString("es-VE");

// Dashboard: embudo (clientes → contactados → respuestas), % de cada motivo y de lo que falta, y mejoras sugeridas.
// Todos los números salen de las vistas investigacion_clientes_* (SQL).
export function DashboardInvestigacion({ irAClientes }: { irAClientes: () => void }) {
  const { data, isLoading, error } = useResumenInvestigacion();
  if (isLoading) return <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}<Skeleton className="h-72 md:col-span-4" /></div>;
  if (error) return <p className="text-sm text-state-error">No se pudo cargar el dashboard: {error.message}</p>;
  const r = data?.resumen;
  if (!data || !r?.clientes) return <EstadoVacio icono={Users} titulo="Todavía no hay clientes cargados" descripcion="Carga el JSON o el CSV de clientes de la app para empezar la investigación." accion="Ir a Clientes" onAccion={irAClientes} />;

  const motivos = MOTIVOS.map((m) => {
    const d = data.motivos.find((x) => x.motivo === m.motivo);
    return { nombre: m.motivo, cantidad: d?.respuestas ?? 0, pct: Number(d?.pct ?? 0), mejora: m.mejora, extra: d?.intencion_promedio };
  }).sort((a, b) => b.cantidad - a.cantidad);
  const faltantes = FALTANTES.map((f) => {
    const d = data.faltantes.find((x) => x.faltante === f.faltante);
    return { nombre: f.faltante, cantidad: d?.menciones ?? 0, pct: Number(d?.pct ?? 0), mejora: f.mejora, extra: null };
  }).sort((a, b) => b.cantidad - a.cantidad);
  const hayRespuestas = (r.respuestas ?? 0) > 0;
  // Mejoras: las de los motivos y faltantes más frecuentes, ordenadas por % de clientes que las piden.
  const mejoras = [
    ...motivos.filter((m) => m.cantidad > 0 && m.nombre !== "Otro").map((m) => ({ por: `Motivo: ${m.nombre}`, pct: m.pct, mejora: m.mejora })),
    ...faltantes.filter((f) => f.cantidad > 0 && f.nombre !== "Otro" && f.nombre !== "Nada, pronto compraré").map((f) => ({ por: `Falta: ${f.nombre}`, pct: f.pct, mejora: f.mejora })),
  ].sort((a, b) => b.pct - a.pct).slice(0, 6);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile icono={Users} titulo="Clientes cargados" valor={num(r.clientes)} detalle={`${num(r.sin_compras)} sin compras`} />
        <Tile icono={Send} titulo="Contactados" valor={num(r.contactados)} detalle={r.sin_compras ? `${pct((100 * (r.contactados ?? 0)) / r.sin_compras)} de los sin compras` : "—"} />
        <Tile icono={MessageCircleQuestion} titulo="Respuestas" valor={num(r.respuestas)} detalle={`Tasa de respuesta: ${pct(r.tasa_respuesta)}`} />
        <Tile icono={Target} titulo="Intención de compra" valor={r.intencion_promedio == null ? "—" : `${Number(r.intencion_promedio).toLocaleString("es-VE")} / 5`} detalle={`${pct(r.pct_intencion_alta)} dice que es probable que compre`} />
      </div>

      {!hayRespuestas ? (
        <EstadoVacio icono={MessageCircleQuestion} titulo="Aún no hay respuestas" descripcion="Escríbeles por WhatsApp desde la pestaña Clientes: cada mensaje lleva el enlace personal de la encuesta. Aquí verás el % de cada motivo." accion="Ir a Clientes" onAccion={irAClientes} />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Barras titulo="¿Por qué no han comprado?" subtitulo={`Motivo principal · % de ${num(r.respuestas)} respuestas`} filas={motivos} extra={(v) => (v == null ? "" : `Intención ${Number(v).toLocaleString("es-VE")}/5`)} />
            <Barras titulo="¿Qué les falta para usar la app?" subtitulo="% de clientes que lo marcó (hasta 3 por cliente)" filas={faltantes} />
          </div>
          <Card className="space-y-3 p-4">
            <div className="flex items-center gap-2"><Lightbulb className="size-5 text-primary" /><h2 className="font-semibold">Opciones para mejorar la experiencia</h2></div>
            <p className="text-xs text-muted-foreground">Sugerencias según lo que más se repite en las respuestas. Prioriza las de arriba.</p>
            <ol className="space-y-2">
              {mejoras.map((m, i) => (
                <li key={m.por} className="flex gap-3 rounded-lg border p-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-medium">{m.mejora}</p>
                    <p className="text-xs text-muted-foreground">{m.por} · {pct(m.pct)} de los clientes</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </>
      )}
    </div>
  );
}

function Tile({ icono: Icono, titulo, valor, detalle }: { icono: typeof Users; titulo: string; valor: string; detalle: string }) {
  return (
    <Card className="space-y-1 p-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Icono className="size-4" aria-hidden />{titulo}</p>
      <p className="text-2xl font-semibold tabular-nums">{valor}</p>
      <p className="text-xs text-muted-foreground">{detalle}</p>
    </Card>
  );
}

type Fila = { nombre: string; cantidad: number; pct: number; mejora: string; extra?: number | null | undefined };

// Barras horizontales de una sola serie, ordenadas de mayor a menor, con el % escrito al lado.
function Barras({ titulo, subtitulo, filas, extra }: { titulo: string; subtitulo: string; filas: Fila[]; extra?: (v: number | null | undefined) => string }) {
  const max = Math.max(...filas.map((f) => f.pct), 1);
  return (
    <Card className="space-y-3 p-4">
      <div><h2 className="font-semibold">{titulo}</h2><p className="text-xs text-muted-foreground">{subtitulo}</p></div>
      <ul className="space-y-2.5">
        {filas.map((f) => (
          <li key={f.nombre} className="group space-y-1" title={`${f.nombre}: ${f.cantidad} (${pct(f.pct)})\nMejora sugerida: ${f.mejora}`}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className={f.cantidad ? "truncate" : "truncate text-muted-foreground"}>{f.nombre}</span>
              <span className="shrink-0 tabular-nums">
                {extra && f.cantidad > 0 && <span className="mr-2 text-xs text-muted-foreground">{extra(f.extra)}</span>}
                <span className="font-semibold">{pct(f.pct)}</span>
                <span className="ml-1 text-xs text-muted-foreground">({f.cantidad})</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted">
              <div className="h-2 rounded-full bg-primary transition-[width] group-hover:opacity-80" style={{ width: `${(f.pct / max) * 100}%`, minWidth: f.cantidad ? 4 : 0 }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
