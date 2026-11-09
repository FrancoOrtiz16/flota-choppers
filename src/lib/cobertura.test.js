import { describe, expect, mock, test } from "bun:test";
mock.module("@/integrations/supabase/client", () => ({ supabase: {} }));
const { choquesDeBreak, enTurno, necesarios } = await import("./cobertura");

const turnos = [
  { codigo: "F1", cuenta_cobertura: true, hora_inicio: "08:00:00", hora_fin: "17:00:00", break_inicio: "13:00:00", break_fin: "14:00:00", horas_efectivas: 8 },
  { codigo: "LIB", cuenta_cobertura: false, hora_inicio: null, hora_fin: null, break_inicio: null, break_fin: null, horas_efectivas: 0 },
];
const ana = { id: "a", nombre: "Ana", codigo: "MC-001", flota: "MC", tipo: "Fijo", estado: "Activo", lun: "F1", mar: "LIB", mie: null, jue: null, vie: null, sab: null, dom: null };

describe("Cobertura", () => {
  test("cuenta en turno sin el break y por zona", () => {
    expect(enTurno([ana], turnos, "Caracas", "lun", 10).conectados).toEqual(["Ana"]);
    expect(enTurno([ana], turnos, "Caracas", "lun", 13).enBreak).toEqual(["Ana"]);
    expect(enTurno([ana], turnos, "Guarenas-Guatire", "lun", 10).conectados).toEqual([]);
    expect(enTurno([ana], turnos, null, "mar", 10).conectados).toEqual([]);
  });
  test("choppers necesarios según la capacidad", () => {
    expect(necesarios(0.25, 1)).toBe(0);
    expect(necesarios(2.5, 1)).toBe(3);
    expect(necesarios(2.5, 2)).toBe(2);
  });
  test("detecta el break en una de las 3 horas pico del día", () => {
    const demanda = [12, 13, 18, 9].map((hora, i) => ({ zona: "Caracas", dia: 1, hora, promedio: [5, 4, 3, 1][i] }));
    const choques = choquesDeBreak([ana], turnos, demanda);
    expect(choques.length).toBe(1);
    expect(choques[0].choca).toEqual([13]);
    expect(choquesDeBreak([ana], turnos, demanda.filter((d) => d.hora !== 13))).toEqual([]);
  });
});
