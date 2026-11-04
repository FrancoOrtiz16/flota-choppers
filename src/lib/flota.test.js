import { describe, expect, test } from "bun:test";
import { FLOTAS, ZONAS, flotasDeZona, zonaDeFlota } from "./flota";

describe("Zonas de la flota", () => {
  test("Caracas agrupa carros y motos de Caracas", () => {
    expect(zonaDeFlota("CC").nombre).toBe("Caracas");
    expect(zonaDeFlota("MC").nombre).toBe("Caracas");
  });
  test("Guarenas-Guatire agrupa carros y motos de Guarenas-Guatire", () => {
    expect(zonaDeFlota("CG").nombre).toBe("Guarenas-Guatire");
    expect(zonaDeFlota("MG").nombre).toBe("Guarenas-Guatire");
  });
  test("toda flota pertenece a una zona, sin solaparse", () => {
    const cubiertas = ZONAS.flatMap((z) => flotasDeZona(z).map((f) => f.codigo));
    expect(cubiertas.sort()).toEqual(FLOTAS.map((f) => f.codigo).sort());
    expect(new Set(cubiertas).size).toBe(cubiertas.length);
  });
  test("una flota desconocida no deja el chopper fuera de toda zona", () => {
    expect(zonaDeFlota("XX").nombre).toBe("Caracas");
    expect(zonaDeFlota(null).nombre).toBe("Caracas");
  });
});
