// Piezas comunes de los dashboards: tarjeta de indicador, tarjeta de gráfico, tendencia (una serie), ranking en barras
// y lista de alertas por gravedad. Colores: la serie usa --serie-1 (paleta validada); los estados usan los tokens
// state-* y siempre van con texto o icono, nunca solo color.
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, ChevronRight, Minus, OctagonAlert } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

type Ruta = string;
const enlace = (to: Ruta) => to as "/";

// Variación entre dos periodos. En porcentajes se compara en puntos; en el resto, en % del valor anterior.
export type Variacion = { actual: number | null | undefined; anterior: number | null | undefined; mejorSi: "sube" | "baja"; enPuntos?: boolean; texto?: string };
function textoVariacion(v: Variacion) {
  if (v.actual == null || v.anterior == null) return null;
  const dif = v.enPuntos ? v.actual - v.anterior : v.anterior === 0 ? null : ((v.actual - v.anterior) / Math.abs(v.anterior)) * 100;
  if (dif == null) return null;
  const redondo = Math.round(dif * 10) / 10;
  const bueno = redondo === 0 ? null : (redondo > 0) === (v.mejorSi === "sube");
  return { redondo, bueno, unidad: v.enPuntos ? " pts" : " %" };
}

export function KpiCard({ titulo, valor, unidad, variacion, detalle, to, tono = "normal", icono }: {
  titulo: string; valor: ReactNode; unidad?: string; variacion?: Variacion; detalle?: ReactNode; to?: Ruta;
  tono?: "normal" | "atencion" | "critico"; icono?: ReactNode;
}) {
  const v = variacion ? textoVariacion(variacion) : null;
  const cuerpo = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">{titulo}</p>
        {icono && <span className="text-muted-foreground [&>svg]:size-4">{icono}</span>}
      </div>
      <p className={cn("metric-value mt-1", tono === "critico" && "text-state-error", tono === "atencion" && "text-state-inactivo")}>
        {valor}{unidad && <span className="ml-1 text-base font-semibold text-muted-foreground">{unidad}</span>}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        {v && (
          <span className={cn("inline-flex items-center gap-0.5 font-semibold", v.bueno === true && "text-state-activo", v.bueno === false && "text-state-error")}
            title={variacion?.texto ?? "frente al periodo anterior"}>
            {v.redondo > 0 ? <ArrowUpRight className="size-3.5" /> : v.redondo < 0 ? <ArrowDownRight className="size-3.5" /> : <Minus className="size-3.5" />}
            {v.redondo > 0 ? "+" : ""}{v.redondo.toLocaleString("es-VE")}{v.unidad}
          </span>
        )}
        {v && <span>{variacion?.texto ?? "vs. periodo anterior"}</span>}
        {detalle && <span className="basis-full">{detalle}</span>}
      </div>
    </>
  );
  const clase = "block rounded-xl border bg-card p-5 shadow-card";
  return to ? <Link to={enlace(to)} className={cn(clase, "transition-colors hover:border-primary/60")}>{cuerpo}</Link> : <div className={clase}>{cuerpo}</div>;
}

export function ChartCard({ titulo, descripcion, acciones, children, className }: {
  titulo: string; descripcion?: ReactNode; acciones?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-xl border bg-card p-5 shadow-card", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">{titulo}</h3>
          {descripcion && <p className="text-xs text-muted-foreground">{descripcion}</p>}
        </div>
        {acciones}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}

export function SeccionPanel({ titulo, descripcion, acciones, children }: { titulo: string; descripcion?: ReactNode; acciones?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">{titulo}</h2>
          {descripcion && <p className="text-sm text-muted-foreground">{descripcion}</p>}
        </div>
        {acciones}
      </div>
      {children}
    </section>
  );
}

// Tendencia de una sola serie (sin leyenda: el título la nombra). Barras para conteos, línea para promedios y tasas.
export function Tendencia({ datos, tipo, nombre, formato = (n) => n.toLocaleString("es-VE"), altura = 200, vacio = "Sin datos en el rango.", maximo }: {
  datos: { etiqueta: string; valor: number | null }[]; tipo: "barras" | "linea"; nombre: string; formato?: (n: number) => string; altura?: number; vacio?: string;
  // Tope del eje (p. ej. 100 en porcentajes).
  maximo?: number;
}) {
  if (!datos.some((d) => d.valor != null)) return <p className="py-8 text-center text-sm text-muted-foreground">{vacio}</p>;
  // Recharts busca sus ejes entre los hijos directos: van en una lista (un fragmento los ocultaría).
  const ejes = [
    <CartesianGrid key="grid" vertical={false} stroke="var(--border)" strokeDasharray="0" />,
    <XAxis key="x" dataKey="etiqueta" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={12} />,
    // En barras el eje parte de 0; en líneas (promedios y tasas) se ajusta al rango de los datos para que se vea la variación.
    <YAxis key="y" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => formato(v)}
      domain={tipo === "linea" ? [(m: number) => Math.max(0, Math.floor(m - Math.max(2, Math.abs(m) * 0.05))), (m: number) => Math.min(maximo ?? Infinity, Math.ceil(m + Math.max(2, Math.abs(m) * 0.05)))] : [0, "auto"]} />,
    <Tooltip key="tip" cursor={{ fill: "var(--muted)", opacity: 0.6, stroke: "var(--border)" }}
      contentStyle={{ background: "var(--card)", borderColor: "var(--border)", borderRadius: 8, color: "var(--foreground)", fontSize: 12 }}
      formatter={(v: number) => [formato(v), nombre]} />,
  ];
  return (
    <div style={{ height: altura }} className="w-full" role="img" aria-label={`${nombre}: ${datos.map((d) => `${d.etiqueta} ${d.valor == null ? "sin dato" : formato(d.valor)}`).join(", ")}`}>
      <ResponsiveContainer width="100%" height="100%">
        {tipo === "barras" ? (
          <BarChart data={datos} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            {ejes}
            <Bar dataKey="valor" name={nombre} fill="var(--serie-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        ) : (
          <LineChart data={datos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {ejes}
            <Line dataKey="valor" name={nombre} type="monotone" stroke="var(--serie-1)" strokeWidth={2} connectNulls
              dot={{ r: 3, fill: "var(--serie-1)", stroke: "var(--card)", strokeWidth: 2 }} activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

// Ranking en barras horizontales con el valor escrito al lado (sin depender del color).
export function BarList({ filas, formato = (n) => n.toLocaleString("es-VE"), vacio = "Sin datos.", tono = "serie" }: {
  filas: { clave: string; etiqueta: ReactNode; valor: number; detalle?: ReactNode | undefined; to?: Ruta | undefined }[]; formato?: (n: number) => string; vacio?: string;
  tono?: "serie" | "critico";
}) {
  // Sin filas o todas en cero: el mensaje de vacío dice más que barras vacías.
  if (!filas.some((f) => f.valor > 0)) return <p className="py-6 text-center text-sm text-muted-foreground">{vacio}</p>;
  const max = Math.max(...filas.map((f) => f.valor), 0) || 1;
  return (
    <ul className="space-y-2.5">
      {filas.map((f) => {
        const fila = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{f.etiqueta}</span>
              <span className="shrink-0 font-semibold tabular-nums">{formato(f.valor)}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-muted">
              <div className={cn("h-2 rounded-full", tono === "critico" ? "bg-state-error" : "bg-[var(--serie-1)]")} style={{ width: `${Math.max(2, (f.valor / max) * 100)}%` }} />
            </div>
            {f.detalle && <p className="mt-0.5 text-xs text-muted-foreground">{f.detalle}</p>}
          </>
        );
        return <li key={f.clave}>{f.to ? <Link to={enlace(f.to)} className="block rounded-md hover:bg-muted/50">{fila}</Link> : fila}</li>;
      })}
    </ul>
  );
}

export type Alerta = { tab?: string; alerta?: string; etiqueta: string; valor: ReactNode; nivel: "critico" | "atencion"; to: Ruta; area: string };
// Alertas que piden acción, primero las críticas. Las que están en cero no se muestran.
export function ListaAlertas({ alertas }: { alertas: Alerta[] }) {
  if (!alertas.length) return (
    <div className="flex items-center gap-2 rounded-xl border bg-card p-5 text-sm shadow-card"><CheckCircle2 className="size-5 text-state-activo" />Todo en orden: no hay alertas que atender.</div>
  );
  const ordenadas = [...alertas].sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "critico" ? -1 : 1));
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
      {ordenadas.map((a) => (
        <li key={a.etiqueta}>
          <Link to={enlace(a.to)} search={{...(a.tab?{tab:a.tab}:{}),...(a.alerta?{alerta:a.alerta}:{})}} className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/60">
            {a.nivel === "critico" ? <OctagonAlert className="size-4 shrink-0 text-state-error" aria-label="Crítica" /> : <AlertTriangle className="size-4 shrink-0 text-state-inactivo" aria-label="Atención" />}
            <span className="min-w-0 flex-1"><span className="font-medium">{a.etiqueta}</span><span className="ml-2 text-xs text-muted-foreground">{a.area}</span></span>
            <strong className="tabular-nums">{a.valor}</strong>
            <ChevronRight className="size-4 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
