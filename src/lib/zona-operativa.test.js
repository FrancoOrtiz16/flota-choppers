import { describe, expect, test } from "bun:test";
import { respuestaZonasSchema } from "./zona-operativa";

const base = { token: "a".repeat(64), cedula: "V-12.345.678", comentario: "", zonas: [{ ciudad: "Caracas", lat: 10.4766, lng: -66.8066, radio_m: 1000, motivo: "Inseguridad", detalle: "" }] };

describe("Encuesta de zona operativa", () => {
  test("acepta una zona válida y cédula con formato", () => {
    expect(respuestaZonasSchema.safeParse(base).success).toBe(true);
  });
  test("rechaza zonas fuera de la ciudad, sin motivo o sin zonas", () => {
    expect(respuestaZonasSchema.safeParse({ ...base, zonas: [{ ...base.zonas[0], ciudad: "Guarenas-Guatire" }] }).success).toBe(false);
    expect(respuestaZonasSchema.safeParse({ ...base, zonas: [{ ...base.zonas[0], motivo: "" }] }).success).toBe(false);
    expect(respuestaZonasSchema.safeParse({ ...base, zonas: [] }).success).toBe(false);
    expect(respuestaZonasSchema.safeParse({ ...base, zonas: [{ ...base.zonas[0], radio_m: 750 }] }).success).toBe(false);
  });
  test("rechaza enlaces y cédulas mal formados", () => {
    expect(respuestaZonasSchema.safeParse({ ...base, token: "x" }).success).toBe(false);
    expect(respuestaZonasSchema.safeParse({ ...base, cedula: "abc" }).success).toBe(false);
  });
});
