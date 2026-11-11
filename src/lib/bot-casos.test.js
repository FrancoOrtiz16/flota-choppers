import { describe, expect, test } from "bun:test";
import { agregarFrase, casoVacio, prepararImportCasos, prepararImportPruebas } from "./bot-casos";

const guardado = { ...casoVacio("21"), titulo: "No llegó al turno", ejemplos: ["no se presentó"], updated_at: "2026-11-10T00:00:00Z" };

describe("Importar casos del bot", () => {
  test("upsert por id: las claves ausentes conservan lo guardado y los nuevos toman los valores por defecto", () => {
    const r = prepararImportCasos([{ id: 21, titulo: "Ausencia en turno" }, { id: "A", ejemplos: [" se cayó la app ", ""] }], [guardado]);
    expect(r.error).toBeUndefined();
    expect(r.nuevos).toBe(1);
    expect(r.actualizados).toBe(1);
    expect(r.filas[0]).toMatchObject({ id: "21", titulo: "Ausencia en turno", ejemplos: ["no se presentó"] });
    expect(r.filas[0].updated_at).toBeUndefined();
    expect(r.filas[1]).toMatchObject({ id: "A", ejemplos: ["se cayó la app"], activo: true, nivel: null });
  });
  test("rechaza claves que no son de la tabla, ids repetidos y niveles fuera de 1–3", () => {
    expect(prepararImportCasos([{ id: "1", otra: "x" }], []).error).toBeTruthy();
    expect(prepararImportCasos([{ id: "1" }, { id: 1 }], []).error).toContain("repetido");
    expect(prepararImportCasos([{ id: "1", nivel: 4 }], []).error).toBeTruthy();
    expect(prepararImportCasos({ id: "1" }, []).error).toBeTruthy();
  });
  test("acepta la exportación tal cual (con updated_at)", () => {
    expect(prepararImportCasos([guardado], [guardado]).error).toBeUndefined();
  });
});

describe("Importar pruebas y agregar ejemplos", () => {
  test("pruebas: frase obligatoria, sin claves extra, la última frase repetida gana", () => {
    expect(prepararImportPruebas([{ frase: "", caso_esperado: "1" }]).error).toBeTruthy();
    expect(prepararImportPruebas([{ frase: "x", caso_esperado: "1", id: "u" }]).error).toBeTruthy();
    expect(prepararImportPruebas([{ frase: "x", caso_esperado: 1 }, { frase: "x", caso_esperado: "2" }]).filas).toEqual([{ frase: "x", caso_esperado: "2" }]);
  });
  test("no duplica una frase que solo cambia en mayúsculas o espacios", () => {
    expect(agregarFrase(["No se presentó"], "no  se presentó ")).toBeNull();
    expect(agregarFrase(["a"], "  b ")).toEqual(["a", "b"]);
  });
});
