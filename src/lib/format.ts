const TZ = "America/Caracas";

export function formatFecha(valor: string | Date | null | undefined): string {
  if (!valor) return "—";
  // Un día sin hora («2026-10-05») ya es un día de Caracas: pasarlo por Date lo leería como medianoche UTC y mostraría el día anterior.
  const dia = typeof valor === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor) : null;
  if (dia) return `${dia[3]}/${dia[2]}/${dia[1]}`;
  const d = typeof valor === "string" ? new Date(valor) : valor;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-VE", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function formatFechaHora(valor: string | Date | null | undefined): string {
  if (!valor) return "—";
  const d = typeof valor === "string" ? new Date(valor) : valor;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-VE", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

// Solo la hora, con segundos (p. ej. «3:21:07 p. m.»), en hora de Caracas.
export function formatHoraExacta(valor: string | null | undefined): string {
  if (!valor) return "—";
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-VE", { timeZone: TZ, hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }).format(d);
}

export function formatUSD(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—";
  return new Intl.NumberFormat("es-VE", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(valor);
}

export function formatHora12(hora: string | null | undefined): string {
  if (!hora) return "—";
  const [h, m] = hora.split(":");
  const hh = Number(h);
  const sufijo = hh >= 12 ? "pm" : "am";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return m && m !== "00" ? `${h12}:${m} ${sufijo}` : `${h12} ${sufijo}`;
}

export function saludo(): string {
  const hora = Number(
    new Intl.DateTimeFormat("es-VE", { timeZone: TZ, hour: "numeric", hour12: false }).format(new Date()),
  );
  if (hora < 12) return "Buenos días";
  if (hora < 19) return "Buenas tardes";
  return "Buenas noches";
}

export function fechaLarga(): string {
  return new Intl.DateTimeFormat("es-VE", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
}

// Caracas usa UTC-4 fijo (sin horario de verano). Convierte entre ISO y el valor de <input type="datetime-local">.
const OFFSET_CARACAS = "-04:00";

export function isoAInputLocal(valor: string | null | undefined): string {
  if (!valor) return "";
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - 4 * 3600_000).toISOString().slice(0, 16);
}

export function inputLocalAIso(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const d = new Date(`${valor}:00${OFFSET_CARACAS}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export const ahoraInputLocal = () => isoAInputLocal(new Date().toISOString());

// Día (AAAA-MM-DD) y mes (AAAA-MM) en hora de Caracas, para filtrar por fecha y agrupar por mes.
export const diaCaracas = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Caracas" });
export const mesCaracas = (iso: string) => diaCaracas(iso).slice(0, 7);
export function nombreMes(clave: string) {
  const [a, m] = clave.split("-").map(Number);
  const texto = new Intl.DateTimeFormat("es-VE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(a ?? 2000, (m ?? 1) - 1, 15)));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
