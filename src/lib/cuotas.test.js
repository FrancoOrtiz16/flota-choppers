import { describe, expect, test } from "bun:test";
import { previsualizarCuotas, primeraCuotaSugerida } from "./cuotas";

describe("Calendario de cuotas", () => {
  test("semanal: una fecha cada 7 días y la última cuota absorbe el redondeo", () => {
    const c = previsualizarCuotas(25, 3, "2026-11-20", "semanal");
    expect(c.map((x) => x.fecha)).toEqual(["2026-11-20", "2026-11-27", "2026-12-04"]);
    expect(c.map((x) => x.monto)).toEqual([8.33, 8.33, 8.34]);
  });
  test("quincenal: cada 14 días", () => {
    expect(previsualizarCuotas(20, 2, "2026-12-25", "quincenal").map((x) => x.fecha)).toEqual(["2026-12-25", "2027-01-08"]);
  });
  test("mensual: el 31 cae en el último día de los meses cortos, como en la base", () => {
    expect(previsualizarCuotas(40, 4, "2027-01-31", "mensual").map((x) => x.fecha)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });
  test("sin cuotas o sin fecha no hay calendario", () => {
    expect(previsualizarCuotas(10, 0, "2026-11-20", "semanal")).toEqual([]);
    expect(previsualizarCuotas(10, 2, "", "semanal")).toEqual([]);
  });
  test("primera cuota sugerida: una semana después del inicio", () => {
    expect(primeraCuotaSugerida("2026-12-28")).toBe("2027-01-04");
  });
});
