// Zona operativa: encuesta con mapa para que los choppers marquen zonas que no se deberían trabajar.
// La página pública y el servidor validan con el mismo esquema; la base vuelve a validar (responder_encuesta_zonas).
import { z } from "zod";

// Área que se puede marcar (la base aplica los mismos límites) y margen extra que el mapa deja ver alrededor.
// Guarenas-Guatire: solo Guarenas y Guatire, sin pasar al este de Guatire.
export const CIUDADES = [
  { nombre: "Caracas", centro: [10.4900, -66.8700] as [number, number], zoom: 12, lat: [10.30, 10.62], lng: [-67.15, -66.68], margen: 0.05 },
  { nombre: "Guarenas-Guatire", centro: [10.4750, -66.5750] as [number, number], zoom: 13, lat: [10.43, 10.52], lng: [-66.66, -66.49], margen: 0.02 },
] as const;
export type Ciudad = (typeof CIUDADES)[number]["nombre"];
export const ciudadInfo = (c: string) => CIUDADES.find((x) => x.nombre === c) ?? CIUDADES[0];
export const dentroDe = (c: string, lat: number, lng: number) => {
  const x = ciudadInfo(c);
  return lat >= x.lat[0] && lat <= x.lat[1] && lng >= x.lng[0] && lng <= x.lng[1];
};

// Motivos en orden fijo, cada uno con su color (paleta categórica validada para daltonismo; el texto siempre acompaña).
export const MOTIVOS_ZONA = [
  { motivo: "Inseguridad", color: "#2a78d6" },
  { motivo: "Calles en mal estado", color: "#eb6834" },
  { motivo: "Acceso difícil", color: "#1baf7a" },
  { motivo: "Muy lejos", color: "#eda100" },
  { motivo: "Sin señal o GPS", color: "#e87ba4" },
  { motivo: "Inundaciones", color: "#008300" },
  { motivo: "Tráfico constante", color: "#6250d6" },
  { motivo: "Otro", color: "#e34948" },
] as const;
export type MotivoZona = (typeof MOTIVOS_ZONA)[number]["motivo"];
export const colorMotivo = (m: string) => MOTIVOS_ZONA.find((x) => x.motivo === m)?.color ?? "#52514e";
export const RADIOS = [300, 500, 1000, 2000] as const;
export const textoRadio = (m: number) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);

export const PREGUNTA_BASE = "¿Qué zonas no se deberían trabajar y por qué? Toca el mapa donde está la zona, elige qué tan grande es y el motivo.";

export const zonaSchema = z.object({
  ciudad: z.enum(["Caracas", "Guarenas-Guatire"]),
  lat: z.number(), lng: z.number(),
  radio_m: z.union([z.literal(300), z.literal(500), z.literal(1000), z.literal(2000)]),
  motivo: z.enum(MOTIVOS_ZONA.map((m) => m.motivo) as [MotivoZona, ...MotivoZona[]], { message: "Elige el motivo de cada zona" }),
  detalle: z.string().trim().max(500),
}).refine((z) => dentroDe(z.ciudad, z.lat, z.lng), "Una zona quedó fuera de la ciudad elegida");
export type ZonaMarcada = z.infer<typeof zonaSchema>;

export const respuestaZonasSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/, "Enlace no válido"),
  cedula: z.string().trim().regex(/^[VvEe]?[-. ]?[0-9][0-9.]{4,11}$/, "Escribe tu cédula"),
  comentario: z.string().trim().max(1000),
  zonas: z.array(zonaSchema).min(1, "Marca al menos una zona en el mapa").max(30, "Máximo 30 zonas"),
});
export type RespuestaZonas = z.infer<typeof respuestaZonasSchema>;
