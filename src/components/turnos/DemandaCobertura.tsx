import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Coffee } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { DIAS, ZONAS, useTurnos } from "@/lib/flota";
import { useChoppers } from "@/lib/operaciones";
import { formatFecha, formatHora12 } from "@/lib/format";
import { semanaReunionActual, sumarDiasReunion } from "@/lib/reunion";
import {
  DEMANDA_MINIMA, HORAS, choquesDeBreak, demandaDe, enTurno, horasSemanales, necesarios, useAjustesOperacion, useDemanda,
} from "@/lib/cobertura";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const TODAS = "todas";
type Modo = "cobertura" | "sugerencia";
const num = (v: number) => v.toLocaleString("es-VE", { maximumFractionDigits: 1 });
const hora = (h: number) => formatHora12(`${String(h).padStart(2, "0")}:00`);

// Color de la franja: rojo = demanda sin cobertura; ámbar = menos choppers de los necesarios; gris = cobertura sin demanda.
function claseCelda(demanda: number, choppers: number, requeridos: number) {
  if (demanda >= DEMANDA_MINIMA && choppers === 0) return "bg-state-error text-white font-semibold";
  if (choppers < requeridos) return "bg-state-inactivo/30";
  if (demanda < DEMANDA_MINIMA && choppers > 0) return "bg-muted text-muted-foreground";
  if (demanda < DEMANDA_MINIMA) return "";
  return "bg-state-activo/20";
}

// Demanda (pedidos creados promedio de las últimas 4 semanas) frente a los choppers en turno según Flota y Turnos.
export function DemandaCobertura() {
  const semana = semanaReunionActual();
  const { data: demanda, isLoading } = useDemanda(semana);
  const { data: choppers } = useChoppers();
  const { data: turnos } = useTurnos();
  const { data: ajustes } = useAjustesOperacion();
  const capacidad = ajustes?.capacidad_pedidos_hora ?? 1;
  const [zona, setZona] = useState<string>(TODAS);
  const [modo, setModo] = useState<Modo>("cobertura");
  const [celda, setCelda] = useState<{ dia: number; hora: number } | null>(null);
  const activos = (choppers ?? []).filter((c) => c.estado === "Activo");
  const z = zona === TODAS ? null : zona;

  const franja = (dia: number, h: number) => {
    const d = demandaDe(demanda, z, dia, h);
    const turno = enTurno(activos, turnos, z, DIAS[dia - 1]!.campo, h);
    // Con todas las zonas, lo necesario se suma por zona (un chopper no cubre las dos).
    const req = z ? necesarios(d, capacidad) : ZONAS.reduce((a, x) => a + necesarios(demandaDe(demanda, x.nombre, dia, h), capacidad), 0);
    return { demanda: d, choppers: turno.conectados.length, requeridos: req, ...turno };
  };
  const franjas = DIAS.flatMap((_, i) => HORAS.map((h) => ({ dia: i + 1, hora: h, ...franja(i + 1, h) })));
  const sinCobertura = franjas.filter((f) => f.demanda >= DEMANDA_MINIMA && f.choppers === 0);
  const deficit = franjas.filter((f) => f.choppers < f.requeridos).sort((a, b) => b.requeridos - b.choppers - (a.requeridos - a.choppers));
  const sobra = franjas.filter((f) => f.demanda < DEMANDA_MINIMA && f.choppers > 0);
  const choques = choquesDeBreak(activos, turnos, demanda).filter((c) => !z || c.zona === z);
  const elegida = celda ? franjas.find((f) => f.dia === celda.dia && f.hora === celda.hora) : null;

  const { data: porZona } = useQuery({
    queryKey: ["demanda", "zonas", semana],
    queryFn: async () => {
      const { data, error } = await supabase.from("pedidos_por_zona_semanal").select("*").gte("semana", sumarDiasReunion(semana, -56)).lt("semana", semana).order("semana", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const semanas = [...new Set((porZona ?? []).map((r) => r.semana!))];
  const horasZona = Object.fromEntries(ZONAS.map((x) => [x.nombre, horasSemanales(activos, turnos, x.nombre)]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Demanda vs cobertura</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Pedidos creados por hora, promedio de las 4 semanas del {formatFecha(sumarDiasReunion(semana, -28))} al {formatFecha(sumarDiasReunion(semana, -1))},
            frente a los choppers activos en turno según su horario en Flota (sin contar breaks). Capacidad: {num(capacidad)} {capacidad === 1 ? "pedido" : "pedidos"} por chopper y hora (Configuración).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tabs value={modo} onValueChange={(v) => setModo(v as Modo)}><TabsList><TabsTrigger value="cobertura">Demanda / choppers</TabsTrigger><TabsTrigger value="sugerencia">Sugerencia próxima semana</TabsTrigger></TabsList></Tabs>
          <Select value={zona} onValueChange={(v) => { setZona(v); setCelda(null); }}>
            <SelectTrigger className="w-52" aria-label="Zona"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={TODAS}>Todas las zonas</SelectItem>{ZONAS.map((x) => <SelectItem key={x.codigo} value={x.nombre}>{x.nombre}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Cargando demanda…</p> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-center text-xs">
            <thead><tr className="border-b bg-muted"><th className="p-2 text-left">Hora</th>{DIAS.map((d) => <th key={d.campo} className="p-2">{d.corto}</th>)}</tr></thead>
            <tbody>
              {HORAS.map((h) => (
                <tr key={h} className="border-b last:border-0">
                  <th className="whitespace-nowrap p-2 text-left font-medium">{hora(h)}</th>
                  {DIAS.map((d, i) => {
                    const f = franja(i + 1, h);
                    const activa = celda?.dia === i + 1 && celda.hora === h;
                    return (
                      <td key={d.campo} className="p-0.5">
                        <button type="button" onClick={() => setCelda(activa ? null : { dia: i + 1, hora: h })}
                          title={`${d.largo} ${hora(h)}: ${num(f.demanda)} pedidos promedio · ${f.choppers} en turno · ${f.requeridos} necesarios`}
                          className={cn("w-full rounded px-1 py-1.5 tabular-nums", claseCelda(f.demanda, f.choppers, f.requeridos), activa && "ring-2 ring-primary")}>
                          {modo === "cobertura" ? `${num(f.demanda)} / ${f.choppers}` : `${f.requeridos} / ${f.choppers}`}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">
        {modo === "cobertura" ? "Cada celda: pedidos promedio / choppers en turno." : `Cada celda: choppers necesarios (pedidos promedio ÷ ${num(capacidad)}, hacia arriba) / choppers programados.`}{" "}
        <span className="rounded bg-state-error px-1 text-white">Rojo</span> demanda sin cobertura ·{" "}
        <span className="rounded bg-state-inactivo/30 px-1">ámbar</span> menos choppers de los necesarios ·{" "}
        <span className="rounded bg-muted px-1">gris</span> cobertura sin demanda (menos de {num(DEMANDA_MINIMA)} pedidos promedio) ·{" "}
        <span className="rounded bg-state-activo/20 px-1">verde</span> cubierto. Toca una celda para ver quién está en turno.
      </p>

      {elegida && (
        <Card className="space-y-1 p-4 text-sm">
          <p className="font-semibold">{DIAS[elegida.dia - 1]!.largo} {hora(elegida.hora)} · {num(elegida.demanda)} pedidos promedio · {elegida.requeridos} necesarios</p>
          <p><span className="text-muted-foreground">En turno ({elegida.conectados.length}):</span> {elegida.conectados.join(", ") || "nadie"}</p>
          {elegida.enBreak.length > 0 && <p><span className="text-muted-foreground">En break:</span> {elegida.enBreak.join(", ")}</p>}
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-sm text-muted-foreground">Franjas con demanda sin cobertura</p><p className={`metric-value ${sinCobertura.length ? "text-state-error" : ""}`}>{sinCobertura.length}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted-foreground">Franjas con menos choppers de los necesarios</p><p className={`metric-value ${deficit.length ? "text-state-inactivo" : ""}`}>{deficit.length}</p><p className="text-xs text-muted-foreground">Faltan {deficit.reduce((a, f) => a + f.requeridos - f.choppers, 0)} chopper-horas en la semana</p></Card>
        <Card className="p-4"><p className="text-sm text-muted-foreground">Franjas con cobertura sin demanda</p><p className="metric-value text-muted-foreground">{sobra.length}</p></Card>
      </div>

      {modo === "sugerencia" && deficit.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-lg font-bold">Dónde faltan choppers la próxima semana</h3>
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Franja</TableHead><TableHead className="text-right">Pedidos promedio</TableHead><TableHead className="text-right">Necesarios</TableHead><TableHead className="text-right">Programados</TableHead><TableHead className="text-right">Faltan</TableHead></TableRow></TableHeader>
              <TableBody>
                {deficit.slice(0, 20).map((f) => (
                  <TableRow key={`${f.dia}-${f.hora}`}>
                    <TableCell>{DIAS[f.dia - 1]!.largo} {hora(f.hora)}</TableCell>
                    <TableCell className="text-right tabular-nums">{num(f.demanda)}</TableCell>
                    <TableCell className="text-right tabular-nums">{f.requeridos}</TableCell>
                    <TableCell className="text-right tabular-nums">{f.choppers}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums text-state-error">{f.requeridos - f.choppers}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          {deficit.length > 20 && <p className="text-xs text-muted-foreground">Se muestran las 20 franjas con más faltante de {deficit.length}.</p>}
        </section>
      )}

      <section className="space-y-2">
        <h3 className="flex items-center gap-2 text-lg font-bold"><Coffee className="h-5 w-5" />Breaks en horas pico</h3>
        <p className="text-sm text-muted-foreground">Choppers fijos cuyo break cae en una de las 3 horas con más pedidos de ese día en su zona.</p>
        {!choques.length ? <p className="text-sm text-state-activo">Ningún break choca con las horas pico.</p> : (
          <Card className="divide-y">
            {choques.map((c) => (
              <div key={`${c.chopper.id}-${c.dia.campo}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-state-inactivo" /><span className="font-medium">{c.chopper.nombre}</span><span className="text-muted-foreground">{c.chopper.codigo} · {c.dia.largo} · {c.zona}</span></span>
                <span className="text-muted-foreground">Break {formatHora12(c.breakInicio)}–{formatHora12(c.breakFin)} · horas pico {c.horasPico.map(hora).join(", ")}</span>
              </div>
            ))}
          </Card>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-lg font-bold">Cobertura por zona</h3>
        <p className="text-sm text-muted-foreground">Pedidos de cada semana frente a las horas de turno del horario vigente (el horario no guarda historia: las horas son las de hoy).</p>
        <Card className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Semana</TableHead>{ZONAS.map((x) => <TableHead key={x.codigo} className="text-right">{x.nombre}: pedidos · horas · pedidos por hora</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {semanas.map((s) => (
                <TableRow key={s}>
                  <TableCell className="whitespace-nowrap">{formatFecha(s)}</TableCell>
                  {ZONAS.map((x) => {
                    const pedidos = (porZona ?? []).find((r) => r.semana === s && r.zona === x.nombre)?.pedidos ?? 0;
                    const horas = horasZona[x.nombre] ?? 0;
                    return <TableCell key={x.codigo} className="text-right tabular-nums">{pedidos} · {num(horas)} h · <span className="font-semibold">{horas ? num(pedidos / horas) : "—"}</span></TableCell>;
                  })}
                </TableRow>
              ))}
              {!semanas.length && <TableRow><TableCell colSpan={ZONAS.length + 1} className="text-center text-muted-foreground">Sin pedidos en las últimas 8 semanas.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Card>
        {(porZona ?? []).some((r) => r.zona === "Sin zona") && <p className="text-xs text-muted-foreground">Algunos pedidos no tienen zona (sin chopper y su comercio sin zona en la ficha): cuentan en «Todas las zonas» del mapa, pero no aquí.</p>}
      </section>
    </div>
  );
}
