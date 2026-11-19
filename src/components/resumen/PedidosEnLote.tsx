import { useQuery } from "@tanstack/react-query";
import { Layers } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pedidosPorHora } from "@/lib/lotes";
import { useChoppers } from "@/lib/operaciones";

type N = number | null | undefined;
export type LotesGeneral = { entregados?: N; en_lote?: N; lotes?: N; pct_lote?: N; pph_lote?: N; pph_sin_lote?: N };
export type LotesChopper = { codigo: string; nombre: string } & LotesGeneral;

const pct = (v: number | null | undefined) => (v == null ? "—" : `${Number(v).toLocaleString("es-VE", { maximumFractionDigits: 1 })} %`);
const pph = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

// % de pedidos que salieron en lote y pedidos por hora con lote y sin lote. Lo calcula la base (lotes_chopper_*):
// un lote cuenta de su primera asignación a su última entrega; un pedido suelto, de su asignación a su entrega.
// Lo usan el Resumen y la Reunión semanal (también la versión compartida).
export function PedidosEnLote({ general, choppers, nota }: { general: LotesGeneral | null | undefined; choppers: LotesChopper[]; nota?: string }) {
  const filas = choppers.filter((c) => (c.entregados ?? 0) > 0);
  return (
    <section className="min-w-0">
      <h2 className="mb-1 flex items-center gap-2 text-xl font-bold"><Layers className="size-5 text-primary" />Pedidos en cola del mismo cliente</h2>
      <p className="mb-4 text-sm text-muted-foreground">Pedidos por hora: un lote cuenta desde su primera asignación hasta su última entrega; un pedido suelto, desde su asignación hasta su entrega.{nota ? ` ${nota}` : ""}</p>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-card shadow-card p-4"><p className="text-sm text-muted-foreground">Pedidos que salieron en lote</p><p className="metric-value">{pct(general?.pct_lote)}</p><p className="text-xs text-muted-foreground">{general?.en_lote ?? 0} de {general?.entregados ?? 0} entregados · {general?.lotes ?? 0} {general?.lotes === 1 ? "lote" : "lotes"}</p></div>
        <div className="rounded-xl border bg-card shadow-card p-4"><p className="text-sm text-muted-foreground">Pedidos por hora con lote</p><p className="metric-value">{pph(general?.pph_lote)}</p></div>
        <div className="rounded-xl border bg-card shadow-card p-4"><p className="text-sm text-muted-foreground">Pedidos por hora sin lote</p><p className="metric-value">{pph(general?.pph_sin_lote)}</p></div>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-card">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-muted"><tr>{["Chopper", "Entregados", "En lote", "% en lote", "Pedidos/hora con lote", "Pedidos/hora sin lote"].map((c) => <th key={c} className="whitespace-nowrap p-3 font-semibold">{c}</th>)}</tr></thead>
          <tbody>
            {filas.map((c) => (
              <tr key={`${c.codigo}-${c.nombre}`} className="border-t">
                <th className="min-w-48 p-3 font-medium"><span className="block">{c.nombre}</span><span className="text-xs font-normal text-muted-foreground">{c.codigo}</span></th>
                <td className="p-3 tabular-nums">{c.entregados ?? 0}</td>
                <td className="p-3 tabular-nums">{c.en_lote ?? 0}{c.lotes ? <span className="block text-xs text-muted-foreground">{c.lotes} {c.lotes === 1 ? "lote" : "lotes"}</span> : null}</td>
                <td className="p-3 tabular-nums">{pct(c.pct_lote)}</td>
                <td className="p-3 tabular-nums">{pph(c.pph_lote)}</td>
                <td className="p-3 tabular-nums">{pph(c.pph_sin_lote)}</td>
              </tr>
            ))}
            {!filas.length && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Sin pedidos entregados en este periodo.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// Resumen: suma por chopper los días del periodo (por fecha de entrega) y calcula los porcentajes y pedidos por hora.
export function PedidosEnLoteResumen({ desde, hasta }: { desde: string; hasta: string }) {
  const { data: flota } = useChoppers();
  const { data, error } = useQuery({
    queryKey: ["orders", "lotes", desde, hasta],
    queryFn: async () => {
      const { data, error } = await supabase.from("lotes_chopper_diario").select("*").gte("dia", desde).lte("dia", hasta);
      if (error) throw error;
      return data;
    },
  });
  if (error) return <p role="alert" className="text-destructive">No se pudieron cargar los pedidos en lote.</p>;
  type Suma = { entregados: number; en_lote: number; lotes: number; pl: number; hl: number; ps: number; hs: number };
  const vacia = (): Suma => ({ entregados: 0, en_lote: 0, lotes: 0, pl: 0, hl: 0, ps: 0, hs: 0 });
  const sumar = (s: Suma, r: NonNullable<typeof data>[number]) => {
    s.entregados += r.entregados ?? 0; s.en_lote += r.en_lote ?? 0; s.lotes += r.lotes ?? 0;
    s.pl += r.pedidos_lote_validos ?? 0; s.hl += Number(r.horas_lote ?? 0); s.ps += r.pedidos_sin_lote_validos ?? 0; s.hs += Number(r.horas_sin_lote ?? 0);
    return s;
  };
  const aFila = (s: Suma): LotesGeneral => ({ entregados: s.entregados, en_lote: s.en_lote, lotes: s.lotes, pct_lote: s.entregados ? (s.en_lote / s.entregados) * 100 : null, pph_lote: pedidosPorHora(s.pl, s.hl), pph_sin_lote: pedidosPorHora(s.ps, s.hs) });
  const general = (data ?? []).reduce(sumar, vacia());
  const porChopper = new Map<string, Suma>();
  for (const r of data ?? []) { const k = r.chopper_id ?? ""; porChopper.set(k, sumar(porChopper.get(k) ?? vacia(), r)); }
  const choppers = [...porChopper].map(([id, s]) => {
    const c = flota?.find((x) => x.id === id);
    return { codigo: c?.codigo ?? "—", nombre: c?.nombre ?? "Sin chopper asociado", ...aFila(s) };
  }).sort((a, b) => (b.en_lote ?? 0) - (a.en_lote ?? 0) || (b.entregados ?? 0) - (a.entregados ?? 0));
  return <PedidosEnLote general={aFila(general)} choppers={choppers} nota="Por fecha de entrega." />;
}
