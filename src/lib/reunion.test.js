import { describe, expect, test } from "bun:test";
import { lunesReunion, sumarDiasReunion, semanaSchema, filaReunionSchema } from "./reunion";

describe("Semana de operaciones", () => {
  test("agrupa lunes a domingo en la misma semana", () => {
    expect(lunesReunion("2026-10-05")).toBe("2026-10-05");
    expect(lunesReunion("2026-10-11")).toBe("2026-10-05");
    expect(lunesReunion("2026-10-12")).toBe("2026-10-12");
    expect(sumarDiasReunion("2026-10-05", 6)).toBe("2026-10-11");
  });
  test("rechaza semanas que no comiencen el lunes", () => {
    expect(semanaSchema.safeParse({ semana: "2026-10-05" }).success).toBe(true);
    expect(semanaSchema.safeParse({ semana: "2026-10-06" }).success).toBe(false);
    expect(semanaSchema.safeParse({ semana: "2026-99-99" }).success).toBe(false);
  });
  test("el informe compartido elimina contactos, identificadores internos y deudas", () => {
    const fila = filaReunionSchema.parse({ codigo: "MC-001", nombre: "Ejemplo", flota: "MC", vehiculo: "Moto", pedidos: 1, entregados: 1, cancelados: 0, otros: 0, asap: 1, programados: 0, reasignados: 0, whatsapp: "dato privado", cedula: "dato privado", chopper_id: "interno", saldo: 25 });
    expect(Object.hasOwn(fila, "whatsapp")).toBe(false);
    expect(Object.hasOwn(fila, "cedula")).toBe(false);
    expect(Object.hasOwn(fila, "chopper_id")).toBe(false);
    expect(Object.hasOwn(fila, "saldo")).toBe(false);
    expect(fila.pedidos).toBe(1);
  });
});