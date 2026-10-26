import type { ReactNode } from "react";
import { formatFechaHora } from "@/lib/format";
import { CRITERIOS, TOTAL_MAXIMO, leerRespuestas, type Decision, type EntrevistaDetalle } from "@/lib/entrevista";
import { COMUNICACION, DECISIONES, FILTROS, NO_APTO_AUTOMATICO, PREGUNTAS, PUNTUALIDAD, VERIFICACION } from "@/lib/entrevista-guion";
import { DecisionBadge } from "@/components/reclutamiento/EntrevistaGuiada";

// Resultado de una entrevista finalizada, solo lectura: total, decisión, motivo y todas las respuestas en un desplegable.
export function ResultadoEntrevista({ e }: { e: EntrevistaDetalle }) {
  const r = leerRespuestas(e.respuestas);
  const puntajes = (e.puntajes ?? {}) as Record<string, number | null>;
  const siNo = (v: boolean | undefined) => (v == null ? "—" : v ? "Sí" : "No");
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <h3 className="text-sm font-semibold">Resultado de entrevista</h3>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-2xl font-extrabold tabular-nums">{e.total}<span className="text-sm font-normal text-muted-foreground"> / {TOTAL_MAXIMO}</span></span>
        {e.decision_final && <DecisionBadge d={e.decision_final as Decision} />}
        {e.decision_sugerida && e.decision_sugerida !== e.decision_final && <span className="text-xs text-muted-foreground">Sugerida: {DECISIONES[e.decision_sugerida as Decision].texto}</span>}
      </div>
      <p className="text-sm">{e.motivo}</p>
      <p className="text-xs text-muted-foreground">{formatFechaHora(e.finalizada_en)} · {e.entrevistador_nombre ?? "—"}</p>
      {!!e.alertas?.length && <ul className="space-y-0.5 text-xs text-state-error">{e.alertas.map((a) => <li key={a}>{a}</li>)}</ul>}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-primary">Ver todas las respuestas</summary>
        <dl className="mt-2 grid gap-3">
          <Grupo titulo="Puntaje por criterio">
            {CRITERIOS.map((c) => <Fila key={c.id} k={c.titulo} v={String(puntajes[c.id] ?? "—")} />)}
          </Grupo>
          <Grupo titulo="Apertura">
            <Fila k="¿Llegó a la hora?" v={PUNTUALIDAD.find((p) => p.valor === r.puntualidad)?.texto ?? "—"} nota={r.nota_apertura} />
          </Grupo>
          <Grupo titulo="Filtros">
            {FILTROS.map((f) => <Fila key={f.id} k={f.titulo} v={siNo(r.filtros[f.id])} />)}
          </Grupo>
          <Grupo titulo="Preguntas">
            {PREGUNTAS.map((p) => <Fila key={p.id} k={p.titulo} v={String(r.preguntas[p.id]?.puntaje ?? "—")} nota={r.preguntas[p.id]?.nota} />)}
          </Grupo>
          <Grupo titulo="Verificación en sitio">
            {!r.verificacion_vista ? <p className="text-muted-foreground">No se llegó a la verificación.</p>
              : VERIFICACION.flatMap((g) => g.items.map((i) => <Fila key={i.id} k={`${g.titulo} · ${i.texto}`} v={r.verificacion[i.id] ? "Sí" : i.falla ? "No" : "Pendiente"} />))}
          </Grupo>
          <Grupo titulo="Cierre">
            <Fila k="Dudas del candidato" v={r.dudas || "—"} />
            <Fila k="Comunicación" v={COMUNICACION.find((x) => x.valor === r.comunicacion)?.texto ?? "—"} />
            {NO_APTO_AUTOMATICO.filter((n) => r.no_apto[n.id]).map((n) => <Fila key={n.id} k="No apto automático" v={n.texto} />)}
          </Grupo>
        </dl>
      </details>
    </section>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <div><dt className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{titulo}</dt><dd className="space-y-1">{children}</dd></div>;
}

function Fila({ k, v, nota }: { k: string; v: string; nota?: string | undefined }) {
  return (
    <div>
      <div className="flex justify-between gap-3"><span>{k}</span><b className="shrink-0 text-right">{v}</b></div>
      {nota && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{nota}</p>}
    </div>
  );
}
