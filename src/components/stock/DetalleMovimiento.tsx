import type { StockHistorial } from "@/lib/stock";

// Texto de una línea del historial: de dónde a dónde, motivo, pedido, deuda y quién lo registró.
// desdeChopper oculta el nombre del propio chopper (ficha del chopper).
export function DetalleMovimiento({
  h,
  desdeChopper = false,
}: {
  h: StockHistorial;
  desdeChopper?: boolean;
}) {
  const lado = (nombre: string | null, tipo: string | null) =>
    desdeChopper && tipo === "Chopper" ? null : nombre;
  const origen = lado(h.origen_nombre, h.origen_tipo);
  const destino = lado(h.destino_nombre, h.destino_tipo);
  const ruta =
    h.tipo === "Consumo por pedido"
      ? null
      : origen && destino
        ? `${origen} → ${destino}`
        : origen
          ? `Desde ${origen}`
          : destino
            ? `Hacia ${destino}`
            : null;
  const partes = [
    ruta,
    h.codigo_pedido ? (
      <span key="p" className="font-mono">
        {h.codigo_pedido}
      </span>
    ) : null,
    h.motivo_merma,
    h.nota || null,
    h.deuda_codigo ? (
      <span key="d" className="font-medium text-foreground">
        Deuda {h.deuda_codigo}
      </span>
    ) : null,
    h.registrado_por_email,
  ].filter(Boolean);
  return (
    <>
      {partes.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {p}
        </span>
      ))}
    </>
  );
}
