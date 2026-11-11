import { describe, expect, test } from "bun:test";
import { mismoSecreto, validarConsulta } from "./bot-casos-api";

describe("API del bot de casos — registrar consulta", () => {
  test("tipo es obligatorio y solo acepta consulta, ver_caso, feedback_ok, feedback_no, incidencia", () => {
    expect(() => validarConsulta({})).toThrow("obligatorio");
    expect(() => validarConsulta({ tipo: "otro" })).toThrow("uno de");
    for (const tipo of ["consulta", "ver_caso", "feedback_ok", "feedback_no", "incidencia"]) expect(validarConsulta({ tipo }).tipo).toBe(tipo);
  });
  test("recorta textos, vacío = null e ignora otras claves", () => {
    const f = validarConsulta({ tipo: "consulta", mensaje: "  hola  ", canal: "   ", id: "x", created_at: "y" });
    expect(f.mensaje).toBe("hola");
    expect(f.canal).toBeNull();
    expect(Object.keys(f).sort()).toEqual(["canal", "caso_id", "confianza", "consulta_id", "mensaje", "score", "tipo", "usuario"]);
  });
  test("límites: mensaje 4000, usuario/canal/consulta_id 120, caso_id 40, confianza 20", () => {
    expect(validarConsulta({ tipo: "consulta", mensaje: "a".repeat(4000) }).mensaje.length).toBe(4000);
    expect(() => validarConsulta({ tipo: "consulta", mensaje: "a".repeat(4001) })).toThrow("4000");
    expect(() => validarConsulta({ tipo: "consulta", usuario: "a".repeat(121) })).toThrow("120");
    expect(() => validarConsulta({ tipo: "consulta", canal: "a".repeat(121) })).toThrow("120");
    expect(() => validarConsulta({ tipo: "consulta", consulta_id: "a".repeat(121) })).toThrow("120");
    expect(() => validarConsulta({ tipo: "consulta", caso_id: "a".repeat(41) })).toThrow("40");
    expect(() => validarConsulta({ tipo: "consulta", confianza: "a".repeat(21) })).toThrow("20");
  });
  test("score: número finito o null", () => {
    expect(validarConsulta({ tipo: "consulta", score: 0.82 }).score).toBe(0.82);
    expect(validarConsulta({ tipo: "consulta", score: null }).score).toBeNull();
    expect(() => validarConsulta({ tipo: "consulta", score: Infinity })).toThrow();
    expect(() => validarConsulta({ tipo: "consulta", score: "0.8" })).toThrow();
  });
  test("el secreto debe coincidir exactamente", () => {
    expect(mismoSecreto("abc", "abc")).toBe(true);
    expect(mismoSecreto("abc", "abd")).toBe(false);
    expect(mismoSecreto("", "abc")).toBe(false);
  });
});
