import { describe, expect, test } from "bun:test";
import { postulacionSchema, postulacionVacia, candidatoVisible } from "./postulacion";

describe("Postulación básica", () => {
  test("permite registrar solo nombre y celular, sin documentos ni otros datos", () => {
    const data = postulacionSchema.parse({ ...postulacionVacia, nombre: "Candidato de prueba", telefono: "04121234567" });
    expect(data.correo).toBe("");
    expect(data.cedula).toBe("");
    expect(Object.hasOwn(data, "documentos")).toBe(false);
  });
  test("exige nombre y celular válido", () => {
    expect(postulacionSchema.safeParse(postulacionVacia).success).toBe(false);
    expect(postulacionSchema.safeParse({ ...postulacionVacia, nombre: "Prueba", telefono: "123" }).success).toBe(false);
  });
  test("acepta celulares 0422", () => {
    expect(postulacionSchema.safeParse({ ...postulacionVacia, nombre: "Prueba", telefono: "04221234567" }).success).toBe(true);
  });
  test("propuestas manuales y públicas aparecen sin activar el filtro de retirados del Excel", () => {
    expect(candidatoVisible({ origen: "manual", en_excel: false }, false)).toBe(true);
    expect(candidatoVisible({ origen: "excel", en_excel: false }, false)).toBe(false);
    expect(candidatoVisible({ origen: "excel", en_excel: true }, false)).toBe(true);
  });
});