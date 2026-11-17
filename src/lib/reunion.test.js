import { describe, expect, test } from "bun:test";
import { lunesReunion, sumarDiasReunion, semanaSchema, filaReunionSchema, informeReunionSchema, tardanzaReunionSchema } from "./reunion";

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
  test("las tardanzas compartidas no llevan el detalle escrito ni el adjunto", () => {
    const t = tardanzaReunionSchema.parse({ codigo_pedido: "P-1", nombre: "Ejemplo", codigo: "MC-001", etapa: "caja", minutos: 35, maximo: 15, exceso: 20, estimado: false, estado: "justificado", motivo: "Cola en caja del comercio", detalle: "texto libre", adjunto_path: "x/caja.jpg" });
    expect(Object.hasOwn(t, "detalle")).toBe(false);
    expect(Object.hasOwn(t, "adjunto_path")).toBe(false);
    expect(informeReunionSchema.parse({ semana: "2026-10-05", fin: "2026-10-11", general: {}, entregas: [], etapas: {}, choppers: [], dias: [] }).tardanzas).toEqual([]);
  });
  test("los pedidos en lote del informe compartido no llevan identificadores internos y son opcionales en informes viejos", () => {
    const base = { semana: "2026-11-16", fin: "2026-11-22", general: {}, entregas: [], etapas: {}, choppers: [], dias: [] };
    expect(informeReunionSchema.parse(base).lotes).toBeUndefined();
    const r = informeReunionSchema.parse({ ...base, lotes: { entregados: 3, en_lote: 3, lotes: 1, pct_lote: 100, pph_lote: 2.65, pph_sin_lote: null, choppers: [{ codigo: "MC-001", nombre: "Ejemplo", chopper_id: "interno", entregados: 3, en_lote: 3, lotes: 1, pct_lote: 100, pph_lote: 2.65, pph_sin_lote: null }] } });
    expect(r.lotes?.pct_lote).toBe(100);
    expect(Object.hasOwn(r.lotes?.choppers[0] ?? {}, "chopper_id")).toBe(false);
  });
});
