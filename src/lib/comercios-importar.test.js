import { describe, expect, test } from "bun:test";
import { leerFichas } from "./comercios-importar";

describe("Importar fichas de comercios", () => {
  test("lee una lista y deja solo los campos conocidos", () => {
    const { fichas, ignorados } = leerFichas(JSON.stringify([
      { id_sistema: 17, nombre: "Plaza's Valle Arriba", marca: "Plaza's", zona: "Caracas", latitud: 10.48, extra: "x" },
    ]));
    expect(fichas).toEqual([{ id_sistema: 17, nombre: "Plaza's Valle Arriba", marca: "Plaza's", zona: "Caracas", latitud: 10.48 }]);
    expect(ignorados).toEqual(["extra"]);
  });
  test("acepta la lista dentro de «comercios» y nombres de campo con mayúsculas", () => {
    expect(leerFichas('{"comercios":[{"Nombre":"Excelsior Gama"}]}').fichas).toEqual([{ nombre: "Excelsior Gama" }]);
  });
  test("errores claros con un archivo que no sirve", () => {
    expect(() => leerFichas("no es json")).toThrow("no es un JSON válido");
    expect(() => leerFichas('{"x":1}')).toThrow("lista de comercios");
    expect(() => leerFichas("[]")).toThrow("vacía");
    expect(() => leerFichas("[1]")).toThrow("elemento 1");
  });
});
